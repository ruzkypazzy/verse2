import type { Critique, Direction, Scene, Script, Shot, SongReading } from "./types.js";

export function normalizeReading(raw: Partial<SongReading> | null | undefined): SongReading {
  return {
    meaning: String(raw?.meaning ?? ""),
    story: String(raw?.story ?? ""),
    emotion: String(raw?.emotion ?? ""),
    narrator: String(raw?.narrator ?? ""),
    key_lines: Array.isArray(raw?.key_lines)
      ? raw!.key_lines.map((k) => ({ time: Number(k.time) || 0, line: String(k.line ?? ""), why: String(k.why ?? "") }))
      : [],
    subtext: String(raw?.subtext ?? ""),
    sound_over_time: Array.isArray(raw?.sound_over_time)
      ? raw!.sound_over_time.map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, what: String(s.what ?? "") }))
      : [],
    language_notes: String(raw?.language_notes ?? ""),
    is_instrumental: Boolean(raw?.is_instrumental),
    uncertainties: Array.isArray(raw?.uncertainties) ? raw!.uncertainties.map(String) : [],
    user_corrections: raw?.user_corrections,
  };
}

export function normalizeDirections(raw: unknown): Direction[] {
  const obj = raw as { directions?: Partial<Direction>[] };
  const list = Array.isArray(obj?.directions) ? obj.directions : Array.isArray(raw) ? (raw as Partial<Direction>[]) : [];
  return list.slice(0, 3).map((d, i) => ({
    id: String(d.id ?? ["a", "b", "c"][i]),
    title: String(d.title ?? `Direction ${i + 1}`),
    logline: String(d.logline ?? ""),
    why_this_song: String(d.why_this_song ?? ""),
    story: String(d.story ?? ""),
    visual_world: String(d.visual_world ?? ""),
    opening: String(d.opening ?? ""),
    ending: String(d.ending ?? ""),
  }));
}

function normalizeShot(raw: Partial<Shot>, index: number): Shot {
  return {
    index,
    start: Number(raw.start) || 0,
    end: Number(raw.end) || 0,
    description: String(raw.description ?? ""),
    camera: String(raw.camera ?? ""),
    lyric_ref: String(raw.lyric_ref ?? ""),
    beat_note: String(raw.beat_note ?? ""),
    visual_prompt: String(raw.visual_prompt ?? ""),
    characters: Array.isArray(raw.characters) ? raw.characters.map(String) : [],
  };
}

function normalizeScene(raw: Partial<Scene>, index: number): Scene {
  const shots = Array.isArray(raw.shots) ? raw.shots.map((s, i) => normalizeShot(s, i)) : [];
  return {
    index,
    start: Number(raw.start) || shots[0]?.start || 0,
    end: Number(raw.end) || shots[shots.length - 1]?.end || 0,
    title: String(raw.title ?? `Scene ${index + 1}`),
    summary: String(raw.summary ?? ""),
    lyric_refs: Array.isArray(raw.lyric_refs) ? raw.lyric_refs.map(String) : [],
    shots,
  };
}

export function normalizeScript(raw: Partial<Script> | null | undefined, duration: number): Script {
  const scenes = Array.isArray(raw?.scenes) ? raw!.scenes.map((s, i) => normalizeScene(s, i)) : [];
  if (scenes.length > 0) {
    scenes[0].start = 0;
    scenes[scenes.length - 1].end = duration;
  }
  return {
    title: String(raw?.title ?? "Untitled script"),
    logline: String(raw?.logline ?? ""),
    characters: Array.isArray(raw?.characters)
      ? raw!.characters.map((c, i) => ({
          id: String(c.id ?? `c${i + 1}`),
          name: String(c.name ?? `Character ${i + 1}`),
          description: String(c.description ?? ""),
        }))
      : [],
    want: String(raw?.want ?? ""),
    obstacle: String(raw?.obstacle ?? ""),
    turning_point: String(raw?.turning_point ?? ""),
    ending: String(raw?.ending ?? ""),
    visual_motif: String(raw?.visual_motif ?? ""),
    scenes,
    trace: Array.isArray(raw?.trace)
      ? raw!.trace.map((t) => ({ choice: String(t.choice ?? ""), because: String(t.because ?? "") }))
      : [],
  };
}

export function normalizeCritique(raw: Partial<Critique> | null | undefined): Critique {
  const cliches = Array.isArray(raw?.cliches) ? raw!.cliches.map(String).filter(Boolean) : [];
  const untraceable = Array.isArray(raw?.untraceable_choices) ? raw!.untraceable_choices.map(String).filter(Boolean) : [];
  const repeated = Array.isArray(raw?.repeated_from_history) ? raw!.repeated_from_history.map(String).filter(Boolean) : [];
  const songSpecific = raw?.song_specific !== false;
  const passed = Boolean(raw?.passed) && songSpecific && cliches.length === 0 && untraceable.length === 0;
  return {
    song_specific: songSpecific,
    cliches,
    untraceable_choices: untraceable,
    repeated_from_history: repeated,
    rewrite_notes: String(raw?.rewrite_notes ?? ""),
    passed,
  };
}

export function scriptLooksComplete(script: Script): boolean {
  return Boolean(
    script.want &&
      script.obstacle &&
      script.turning_point &&
      script.ending &&
      script.visual_motif &&
      script.characters.length > 0 &&
      script.scenes.length > 0 &&
      script.scenes.every((s) => s.shots.length > 0),
  );
}
