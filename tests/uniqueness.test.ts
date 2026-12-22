import { describe, expect, it } from "vitest";
import { directionsAreDistinct, findRepeats, jaccard } from "../src/uniqueness.js";

describe("uniqueness", () => {
  it("scores overlapping openings as repeats", () => {
    const hits = findRepeats(
      {
        session_id: "2",
        title: "B",
        opening: "A woman waits beside a closed shop counting coins",
        logline: "She waits",
        visual_world: "night market",
        characters: ["Ada"],
        plot: "wait leave return",
      },
      [
        {
          session_id: "1",
          title: "A",
          opening: "A woman waits beside a closed shop counting coins",
          logline: "Different",
          visual_world: "elsewhere",
          characters: ["Bola"],
          plot: "other",
        },
      ],
    );
    expect(hits.some((h) => h.field === "opening")).toBe(true);
  });

  it("requires three directions to be distinct", () => {
    const same = {
      id: "a",
      title: "Same",
      logline: "A person walks and remembers",
      why_this_song: "x",
      story: "walk remember leave",
      visual_world: "memory",
      opening: "walking",
      ending: "leave",
    };
    expect(directionsAreDistinct([same, { ...same, id: "b" }, { ...same, id: "c" }])).toBe(false);
    expect(
      directionsAreDistinct([
        { ...same, id: "a", logline: "A tailor stitches a name into a shirt", story: "stitch hide reveal", opening: "needle", visual_world: "cloth" },
        { ...same, id: "b", logline: "Two brothers share one motorcycle at dawn", story: "ride argue return", opening: "engine", visual_world: "road dust" },
        { ...same, id: "c", logline: "A choir rehearses after the power cuts", story: "dark sing stop", opening: "candles", visual_world: "voices" },
      ]),
    ).toBe(true);
  });

  it("jaccard is 1 for identical text", () => {
    expect(jaccard("red clay road", "red clay road")).toBe(1);
  });
});
