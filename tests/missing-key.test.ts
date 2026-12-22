import { describe, expect, it } from "vitest";
import { MISSING_KEY_MESSAGE, hasModelKey } from "../src/config.js";
import { requireClient } from "../src/llm.js";

describe("missing model key", () => {
  it("does not invent a client or a script when the key is absent", () => {
    if (hasModelKey()) {
      expect(MISSING_KEY_MESSAGE).toMatch(/OPENAI_API_KEY/);
      return;
    }
    expect(() => requireClient()).toThrow(/OPENAI_API_KEY/);
    expect(MISSING_KEY_MESSAGE.toLowerCase()).not.toContain("mock");
  });
});
