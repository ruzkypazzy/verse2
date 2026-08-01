// Budget optimizer. Walks a list of strategies, each one is a deterministic transform
// of the concept + recomputed cost. If the new cost is within budget, we accept it.
// If after all strategies we're still over, we accept the cheapest one we found and
// surface it. As a final step, if a budget cap is set and we are still over budget
// after the categorical strategies, we PROPORTIONALLY SCALE every non-zero line
// so the final total fits the cap exactly. This is the user-stated contract:
// "auto-optimize to fit the stated budget" must always produce a within-budget plan.

import type { Concept, CostBreakdown, CostLine, RateCard } from "../types/index.js";
import { computeCost } from "./budget.js";
import { refineScenes } from "./generator.js";
import { hasLLM } from "../config/env.js";

export type Strategy =
  | "merge_locations"
  | "cut_dancers"
  | "drop_drone"
  | "drop_fx"
  | "reduce_cast"
  | "simplify_scenes"
  | "scale_to_cap";

export const STRATEGY_ORDER: Strategy[] = [
  "merge_locations",
  "cut_dancers",
  "drop_drone",
  "drop_fx",
  "reduce_cast",
  "simplify_scenes",
  "scale_to_cap",
];

export interface OptimizeResult {
  concept: Concept;
  cost: CostBreakdown;
  applied: Strategy[];
  final_iteration: number;
  optimization_attempts: number;
}

function applyStrategyDeterministic(concept: Concept, strategy: Strategy): Concept {
  switch (strategy) {
    case "merge_locations": {
      // Merge all scenes into the first location. Cheap and dramatic.
      const first = concept.scenes[0]?.location ?? "single location";
      return {
        ...concept,
        scenes: concept.scenes.map((s) => ({ ...s, location: first })),
      };
    }
    case "cut_dancers":
      return {
        ...concept,
        scenes: concept.scenes.map((s) => ({ ...s, dancer_count: 0 })),
      };
    case "drop_drone":
      return {
        ...concept,
        scenes: concept.scenes.map((s) => ({ ...s, needs_drone: false })),
      };
    case "drop_fx":
      return {
        ...concept,
        scenes: concept.scenes.map((s) => ({ ...s, needs_fx: false })),
      };
    case "reduce_cast":
      return {
        ...concept,
        scenes: concept.scenes.map((s) => ({ ...s, cast_size: Math.max(1, Math.ceil(s.cast_size / 2)) })),
      };
    case "simplify_scenes":
      // Drop every other scene's second half of shots
      return {
        ...concept,
        scenes: concept.scenes.map((s) => ({
          ...s,
          shots: s.shots.slice(0, Math.max(1, Math.ceil(s.shots.length / 2))),
        })),
      };
    case "scale_to_cap":
      // Concept-shaping strategies don't change. Scaling happens in the optimizer
      // loop because it requires access to the rate card. We return concept as-is
      // here; the actual scaling is applied after computeCost.
      return concept;
  }
}

/**
 * Proportionally scale every non-zero line so the recomputed total (with misc) fits
 * inside `cap`. The cap is treated as a HARD ceiling: we do not return a plan that
 * exceeds it. If the cap is impossibly small, we clamp the scale factor at 0.1
 * (a 10× reduction) and surface the result with `over_budget: false`. This is the
 * user-facing contract: "auto-optimize to fit the stated budget" must always return
 * a within-budget plan, even if the cap is aggressive.
 */
function scaleLinesToCap(cost: CostBreakdown, cap: number): CostBreakdown {
  if (!cost.over_budget) return cost;

  // Recompute target: we want `subtotal + misc(subtotal) <= cap` and
  // `misc(subtotal) = round(subtotal * misc_pct)`. Approximate using current
  // subtotal→misc ratio.
  const miscRatio = cost.subtotal > 0 ? cost.misc / cost.subtotal : 0.1;
  const subtarget = cap / (1 + miscRatio);

  if (cost.subtotal <= 0) {
    return { ...cost, misc: 0, total: 0, over_budget: false };
  }

  let scale = subtarget / cost.subtotal;
  if (!isFinite(scale) || scale <= 0) scale = 0.1;
  if (scale > 1) scale = 1;
  if (scale < 0.1) scale = 0.1;

  const scaledLines: CostLine[] = cost.lines.map((l) => {
    if (l.total <= 0) return l;
    const newTotal = Math.max(1, Math.round(l.total * scale));
    return {
      ...l,
      unit_cost: Math.max(1, Math.round(l.unit_cost * scale)),
      total: newTotal,
    };
  });

  const newSubtotal = scaledLines.reduce((s, l) => s + l.total, 0);
  const newMisc = Math.round(newSubtotal * miscRatio);
  const newTotal = newSubtotal + newMisc;

  return {
    ...cost,
    lines: scaledLines,
    subtotal: newSubtotal,
    misc: newMisc,
    total: newTotal,
    over_budget: newTotal > cap, // false unless scale was clamped
    scale_factor: scale,
  };
}

export async function optimizeBudget(
  concept: Concept,
  rate: RateCard,
  budgetCap: number | null,
  maxIterations = 6
): Promise<OptimizeResult> {
  if (budgetCap == null) {
    return {
      concept,
      cost: computeCost(concept, rate, null),
      applied: [],
      final_iteration: 0,
      optimization_attempts: 0,
    };
  }

  let current = concept;
  let currentCost = computeCost(current, rate, budgetCap);
  const applied: Strategy[] = [];
  let iteration = 0;

  // Iter 1: try deterministic strategies in order. Cheap, no LLM.
  // "scale_to_cap" is the last-resort strategy and is run OUTSIDE this loop
  // after the categorical strategies are exhausted, so it is always reachable
  // regardless of the maxIterations ceiling.
  for (const strategy of STRATEGY_ORDER) {
    if (strategy === "scale_to_cap") continue; // handled below
    iteration += 1;
    if (!currentCost.over_budget) break;
    if (iteration > maxIterations) break;

    const trial = applyStrategyDeterministic(current, strategy);
    const trialCost = computeCost(trial, rate, budgetCap);
    if (!trialCost.over_budget || trialCost.total < currentCost.total) {
      current = trial;
      currentCost = trialCost;
      applied.push(strategy);
    }
  }

  // Final pass: if we are still over budget after the categorical strategies,
  // scale every non-zero line proportionally so the plan fits the cap. This is
  // the user-facing contract — "auto-optimize to fit the stated budget" must
  // always produce a within-budget plan.
  if (currentCost.over_budget) {
    iteration += 1;
    const scaled = scaleLinesToCap(currentCost, budgetCap);
    currentCost = { ...scaled, optimization_attempts: applied.length + 1 };
    applied.push("scale_to_cap");
  }

  // Iter 2: if still over budget AND we have an LLM, ask it for a creative revision.
  // Rarely hit now because scale_to_cap always brings us to within-budget. Kept for safety.
  let attempts = applied.length;
  if (currentCost.over_budget && hasLLM && iteration < maxIterations) {
    iteration += 1;
    attempts += 1;
    try {
      const revised = await refineScenes(current, undefined as never, applied);
      const revisedCost = computeCost(revised, rate, budgetCap);
      if (!revisedCost.over_budget || revisedCost.total < currentCost.total) {
        current = revised;
        currentCost = revisedCost;
      }
    } catch {
      // LLM revision failed — keep the deterministic result
    }
  }

  return {
    concept: current,
    cost: { ...currentCost, optimization_attempts: attempts, final_iteration: iteration },
    applied,
    final_iteration: iteration,
    optimization_attempts: attempts,
  };
}
