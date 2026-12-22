import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as prompts from "../src/prompts.js";

describe("prompt hygiene", () => {
  it("does not ship location lists, genre maps, or example settings", () => {
    const blob = JSON.stringify(prompts).toLowerCase();
    const banned = [
      "lagos beach",
      "afrobeats / amapiano",
      "brooklyn rooftop",
      "shibuya",
      "genre:",
      "west african urban",
    ];
    for (const phrase of banned) {
      expect(blob).not.toContain(phrase);
    }
  });

  it("source prompts file has no hardcoded city examples", () => {
    const src = readFileSync(new URL("../src/prompts.ts", import.meta.url), "utf8").toLowerCase();
    expect(src).not.toMatch(/lagos|brooklyn|tokyo|miami|ibiza/);
  });
});
