import type { Direction, HistoryFingerprint, Script } from "./types.js";

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s']/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

export function jaccard(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

export function fingerprintFromScript(sessionId: string, script: Script): HistoryFingerprint {
  const firstScene = script.scenes[0];
  const openingShot = firstScene?.shots[0]?.description ?? firstScene?.summary ?? "";
  return {
    session_id: sessionId,
    title: script.title,
    opening: `${firstScene?.title ?? ""} ${openingShot}`.trim(),
    logline: script.logline,
    visual_world: script.visual_motif,
    characters: script.characters.map((c) => c.name),
    plot: `${script.want} ${script.obstacle} ${script.turning_point} ${script.ending}`,
  };
}

export function fingerprintFromDirection(sessionId: string, direction: Direction): HistoryFingerprint {
  return {
    session_id: sessionId,
    title: direction.title,
    opening: direction.opening,
    logline: direction.logline,
    visual_world: direction.visual_world,
    characters: [],
    plot: direction.story,
  };
}

export interface RepeatHit {
  field: string;
  score: number;
  previous_title: string;
}

export function findRepeats(candidate: HistoryFingerprint, history: HistoryFingerprint[]): RepeatHit[] {
  const hits: RepeatHit[] = [];
  for (const prev of history) {
    const checks: Array<[string, string, string, number]> = [
      ["opening", candidate.opening, prev.opening, 0.45],
      ["logline", candidate.logline, prev.logline, 0.5],
      ["visual_world", candidate.visual_world, prev.visual_world, 0.5],
      ["plot", candidate.plot, prev.plot, 0.48],
    ];
    for (const [field, a, b, threshold] of checks) {
      const score = jaccard(a, b);
      if (score >= threshold) hits.push({ field, score, previous_title: prev.title });
    }
    const sharedNames = candidate.characters.filter((n) =>
      prev.characters.some((p) => p.toLowerCase() === n.toLowerCase()),
    );
    if (sharedNames.length > 0) {
      hits.push({ field: "characters", score: 1, previous_title: prev.title });
    }
  }
  return hits;
}

export function historyBrief(history: HistoryFingerprint[]): string {
  if (history.length === 0) return "This user has no earlier Verse2 scripts.";
  return history
    .slice(0, 12)
    .map(
      (h, i) =>
        `${i + 1}. "${h.title}" — opening: ${h.opening}; world: ${h.visual_world}; plot: ${h.plot}; characters: ${h.characters.join(", ") || "n/a"}`,
    )
    .join("\n");
}

const CLICHE_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /\bslow[- ]motion\b/i, label: "slow-motion as a default flourish" },
  { re: /\brain[- ]slick\b/i, label: "rain-slick streets as a generic mood" },
  { re: /\bneon[- ]noir\b/i, label: "neon-noir as a stock look" },
  { re: /\bgolden hour\b/i, label: "golden hour as a default opening" },
  { re: /\bdancers? in (the )?chorus\b/i, label: "dancers appearing only because it is a chorus" },
  { re: /\bestablishing (wide|aerial|drone)\b/i, label: "generic establishing drone/wide" },
];

export function findCliches(text: string): string[] {
  return CLICHE_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.label);
}

export function directionsAreDistinct(directions: Direction[]): boolean {
  if (directions.length < 3) return false;
  for (let i = 0; i < directions.length; i++) {
    for (let j = i + 1; j < directions.length; j++) {
      const a = `${directions[i].logline} ${directions[i].story} ${directions[i].opening} ${directions[i].visual_world}`;
      const b = `${directions[j].logline} ${directions[j].story} ${directions[j].opening} ${directions[j].visual_world}`;
      if (jaccard(a, b) > 0.42) return false;
    }
  }
  return true;
}
