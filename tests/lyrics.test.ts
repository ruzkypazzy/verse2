import { describe, expect, it } from "vitest";
import { looksInstrumental, lyricsFromUserEdit, redistributeTimings } from "../src/lyrics.js";

describe("lyrics helpers", () => {
  it("treats empty or tiny transcripts as instrumental", () => {
    expect(looksInstrumental("", 120)).toBe(true);
    expect(looksInstrumental("oh oh", 90)).toBe(true);
    expect(looksInstrumental("I dey find my way back home tonight", 90)).toBe(false);
  });

  it("keeps timestamps when the user corrects the same number of lines", () => {
    const previous = {
      status: "ok" as const,
      full_text: "one\ntwo",
      lines: [
        { start: 1, end: 2, text: "one" },
        { start: 2, end: 3, text: "two" },
      ],
      notes: [],
    };
    const next = lyricsFromUserEdit("wan\ntwo", previous, 10);
    expect(next.lines[0]).toEqual({ start: 1, end: 2, text: "wan" });
    expect(next.status).toBe("corrected");
  });

  it("redistributes a more accurate transcript across timed segments", () => {
    const timed = [
      { start: 0, end: 2, text: "hello word" },
      { start: 2, end: 4, text: "second line" },
    ];
    const out = redistributeTimings("hello world\nsecond line", timed, 4);
    expect(out[0].text).toBe("hello world");
    expect(out[0].start).toBe(0);
  });
});
