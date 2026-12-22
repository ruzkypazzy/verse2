import { describe, expect, it } from "vitest";
import { exportHtml, exportJson } from "../src/export.js";
import type { SessionRecord } from "../src/types.js";

const session = {
  id: "abc",
  user_id: "u",
  stage: "complete",
  progress: 100,
  progress_label: "done",
  error: null,
  title: "Test",
  artist: "Artist",
  notes: "",
  audio_path: "/tmp/x.mp3",
  audio_mime: "audio/mpeg",
  analysis: { duration: 10, tempo: 100, beat_times: [0, 1], method: "t", energy_curve: [], segments: [] },
  lyrics: { status: "ok", full_text: "hello", lines: [{ start: 0, end: 2, text: "hello" }], notes: [] },
  reading: null,
  directions: [{ id: "a", title: "D", logline: "L", why_this_song: "w", story: "s", visual_world: "v", opening: "o", ending: "e" }],
  chosen_direction_id: "a",
  direction_edits: "",
  script: {
    title: "Film",
    logline: "A logline",
    characters: [{ id: "c1", name: "Ada", description: "Red scarf, close-cropped hair" }],
    want: "to leave",
    obstacle: "the door is locked",
    turning_point: "she finds the key",
    ending: "she walks out",
    visual_motif: "the key",
    scenes: [
      {
        index: 0,
        start: 0,
        end: 10,
        title: "The locked door",
        summary: "Ada tries the handle",
        lyric_refs: ["hello"],
        shots: [
          {
            index: 0,
            start: 0,
            end: 10,
            description: "Ada at the door",
            camera: "static",
            lyric_ref: "hello",
            beat_note: "on the first downbeat",
            visual_prompt: "Ada, red scarf, close-cropped hair, at a locked door",
            characters: ["c1"],
          },
        ],
      },
    ],
    trace: [{ choice: "the locked door", because: "the lyric says hello from inside" }],
  },
  critique: { song_specific: true, cliches: [], untraceable_choices: [], repeated_from_history: [], rewrite_notes: "", passed: true },
  cost: { usd: 0.4, breakdown: [] },
  created_at: "",
  updated_at: "",
} as SessionRecord;

describe("export", () => {
  it("emits structured JSON for the future video project", () => {
    const json = exportJson(session);
    expect(json.schema).toBe("verse2.script.v1");
    expect(json.script.characters[0].description).toContain("Red scarf");
    expect(json.script.scenes[0].shots[0].visual_prompt).toBeTruthy();
  });

  it("emits a readable HTML document", () => {
    const html = exportHtml(session);
    expect(html).toContain("Ada");
    expect(html).toContain("the locked door");
  });
});
