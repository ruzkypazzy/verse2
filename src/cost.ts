import type { CostEstimate } from "./types.js";

/** Standard OpenAI list prices used for estimates, USD per 1M tokens unless noted. */
const PRICES: Record<string, { input: number; output: number; perMinute?: number }> = {
  "gpt-6.3-astra": { input: 8, output: 40 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-transcribe": { input: 0, output: 0, perMinute: 0.0045 },
  "whisper-1": { input: 0, output: 0, perMinute: 0.006 },
  "gpt-4o-transcribe": { input: 0, output: 0, perMinute: 0.006 },
};

export function priceFor(model: string) {
  return PRICES[model] ?? { input: 8, output: 40 };
}

export function estimateTokensUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = priceFor(model);
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

export function estimateAudioListenUsd(model: string, durationSec: number): number {
  // Docs: 1,200 input tokens per minute of audio, already including the 2x multiplier.
  const tokens = (durationSec / 60) * 1200;
  return estimateTokensUsd(model, tokens, 0);
}

export function estimateTranscribeUsd(model: string, durationSec: number): number {
  const p = priceFor(model);
  if (p.perMinute) return (durationSec / 60) * p.perMinute;
  return 0;
}

export function emptyCost(): CostEstimate {
  return { usd: 0, breakdown: [] };
}

export function addCost(cost: CostEstimate, step: string, usd: number, detail: string): CostEstimate {
  const next = {
    usd: Number((cost.usd + usd).toFixed(4)),
    breakdown: [...cost.breakdown, { step, usd: Number(usd.toFixed(4)), detail }],
  };
  return next;
}

export function typicalScriptCostUsd(durationSec = 180): CostEstimate {
  let cost = emptyCost();
  cost = addCost(cost, "transcription", estimateTranscribeUsd("gpt-transcribe", durationSec), "gpt-transcribe");
  cost = addCost(cost, "timestamps", estimateTranscribeUsd("whisper-1", durationSec), "whisper-1 timings");
  cost = addCost(cost, "listen", estimateAudioListenUsd("gpt-6.3-astra", durationSec) + estimateTokensUsd("gpt-6.3-astra", 2500, 1200), "audio understanding");
  cost = addCost(cost, "directions", estimateTokensUsd("gpt-6.3-astra", 6000, 2500), "three directions");
  cost = addCost(cost, "script", estimateTokensUsd("gpt-6.3-astra", 8000, 4500), "full script");
  cost = addCost(cost, "critique", estimateTokensUsd("gpt-6.3-astra", 7000, 1200), "self-critique");
  cost = addCost(cost, "rewrite", estimateTokensUsd("gpt-6.3-astra", 9000, 4500), "rewrite after critique");
  return cost;
}
