import { describe, expect, it, beforeEach } from "vitest";
import { assertSafeAudioUrl, checkRateLimit, resetRateLimits } from "../src/security.js";

describe("SSRF protection", () => {
  it("rejects localhost and private URLs", async () => {
    await expect(assertSafeAudioUrl("http://127.0.0.1/song.mp3")).rejects.toThrow(/private/);
    await expect(assertSafeAudioUrl("http://localhost/song.mp3")).rejects.toThrow(/private/);
    await expect(assertSafeAudioUrl("file:///etc/passwd")).rejects.toThrow(/http/);
  });
});

describe("rate limits", () => {
  beforeEach(() => resetRateLimits());

  it("blocks after the hourly cap", () => {
    for (let i = 0; i < 6; i++) {
      expect(checkRateLimit("user-a").ok).toBe(true);
    }
    const blocked = checkRateLimit("user-a");
    expect(blocked.ok).toBe(false);
  });
});
