import { v4 as uuidv4 } from "uuid";
import { hasModelKey, MISSING_KEY_MESSAGE, config } from "./config.js";
import { addCost, emptyCost } from "./cost.js";
import { analysisBlock, analyzeAudio } from "./audio.js";
import { getSession, listHistory, saveHistory, saveSession } from "./db.js";
import { listenJson, transcribeSong, writeJson } from "./llm.js";
import { formatTimedLyrics, looksInstrumental, lyricsFromUserEdit, redistributeTimings } from "./lyrics.js";
import { normalizeCritique, normalizeDirections, normalizeReading, normalizeScript, scriptLooksComplete } from "./normalize.js";
import {
  CRITIQUE_SYSTEM,
  DIRECTIONS_SYSTEM,
  LISTEN_SYSTEM,
  SCRIPT_SYSTEM,
  critiqueUserPrompt,
  directionsUserPrompt,
  listenUserPrompt,
  rewriteUserPrompt,
  scriptUserPrompt,
} from "./prompts.js";
import type { Critique, Direction, LyricsState, Script, SessionRecord, SongReading } from "./types.js";
import { directionsAreDistinct, findCliches, findRepeats, fingerprintFromDirection, fingerprintFromScript, historyBrief } from "./uniqueness.js";

function nowIso() {
  return new Date().toISOString();
}

export function createSession(input: {
  userId: string;
  title: string;
  artist: string;
  notes: string;
  audioPath: string;
  audioMime: string;
}): SessionRecord {
  const session: SessionRecord = {
    id: uuidv4(),
    user_id: input.userId,
    stage: "queued",
    progress: 2,
    progress_label: "Song received",
    error: null,
    title: input.title,
    artist: input.artist,
    notes: input.notes,
    audio_path: input.audioPath,
    audio_mime: input.audioMime,
    analysis: null,
    lyrics: null,
    reading: null,
    directions: null,
    chosen_direction_id: null,
    direction_edits: "",
    script: null,
    critique: null,
    cost: emptyCost(),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  saveSession(session);
  return session;
}

function update(session: SessionRecord, patch: Partial<SessionRecord>): SessionRecord {
  Object.assign(session, patch);
  saveSession(session);
  return session;
}

function fail(session: SessionRecord, err: unknown): SessionRecord {
  const message = err instanceof Error ? err.message : String(err);
  return update(session, { stage: "error", error: message, progress_label: "Stopped" });
}

export async function runListen(sessionId: string): Promise<void> {
  const session = getSession(sessionId);
  if (!session) return;
  try {
    if (!hasModelKey()) throw new Error(MISSING_KEY_MESSAGE);
    update(session, { stage: "listening", progress: 8, progress_label: "Listening to the recording", error: null });
    const analysis = await analyzeAudio(session.audio_path);
    if (analysis.duration > config.maxAudioSeconds) {
      throw new Error(`This song is ${Math.round(analysis.duration)} seconds. Verse2 currently accepts up to ${config.maxAudioSeconds} seconds.`);
    }
    update(session, { analysis, progress: 28, progress_label: "Mapped tempo, beats, and sections" });

    let lyrics: LyricsState;
    try {
      update(session, { progress: 40, progress_label: "Transcribing lyrics" });
      const tx = await transcribeSong(session.audio_path, session.audio_mime, analysis.duration);
      const aligned = tx.lines.length > 0 ? redistributeTimings(tx.text, tx.lines, analysis.duration) : [];
      const instrumental = looksInstrumental(tx.text, analysis.duration);
      lyrics = {
        status: instrumental ? "instrumental" : "ok",
        language: tx.language,
        full_text: instrumental ? "" : tx.text,
        lines: instrumental ? [] : aligned.length > 0 ? aligned : [],
        notes: [
          ...tx.notes,
          instrumental
            ? "Little or no singing was detected. You can paste lyrics if this is wrong, or continue as an instrumental."
            : "Review the lyrics and timings. Correct anything the transcription missed, including Pidgin, Yoruba, and slang.",
        ],
      };
      session.cost = addCost(session.cost ?? emptyCost(), "transcription", tx.usd, "lyrics + timings");
    } catch (err) {
      lyrics = {
        status: "failed",
        full_text: "",
        lines: [],
        notes: [
          `Transcription failed: ${err instanceof Error ? err.message : String(err)}`,
          "Paste the lyrics if you have them, or continue and Verse2 will write from the sound only.",
        ],
      };
    }
    update(session, {
      lyrics,
      cost: session.cost,
      stage: "lyrics_review",
      progress: 55,
      progress_label: "Lyrics ready for review",
    });
  } catch (err) {
    fail(session, err);
  }
}

export async function submitLyrics(sessionId: string, fullText: string | undefined, continueAsInstrumental: boolean): Promise<SessionRecord> {
  const session = getSession(sessionId);
  if (!session) throw new Error("Session not found.");
  if (!session.analysis) throw new Error("This song has not been analyzed yet.");
  if (!hasModelKey()) throw new Error(MISSING_KEY_MESSAGE);

  if (typeof fullText === "string") {
    session.lyrics = lyricsFromUserEdit(fullText, session.lyrics, session.analysis.duration);
  } else if (continueAsInstrumental) {
    session.lyrics = {
      status: "instrumental",
      full_text: "",
      lines: [],
      notes: ["Continuing as an instrumental. The script will follow the sound."],
    };
  }
  update(session, { stage: "understanding", progress: 60, progress_label: "Reading the song", error: null });
  void runUnderstand(session.id);
  return session;
}

async function runUnderstand(sessionId: string): Promise<void> {
  const session = getSession(sessionId);
  if (!session || !session.analysis || !session.lyrics) return;
  try {
    const prompt = listenUserPrompt({
      title: session.title,
      artist: session.artist,
      notes: session.notes,
      lyricsBlock: formatTimedLyrics(session.lyrics),
      analysisBlock: analysisBlock(session.analysis),
      transcriptionNotes: session.lyrics.notes.join(" "),
    });
    const result = await listenJson<SongReading>(
      LISTEN_SYSTEM,
      prompt,
      session.audio_path,
      session.audio_mime,
      session.analysis.duration,
    );
    const reading = normalizeReading(result.value);
    if (session.lyrics.status === "instrumental") reading.is_instrumental = true;
    session.cost = addCost(session.cost ?? emptyCost(), "listen", result.usd, "audio understanding");
    update(session, {
      reading,
      cost: session.cost,
      stage: "reading_review",
      progress: 72,
      progress_label: "Song reading ready for review",
    });
  } catch (err) {
    fail(session, err);
  }
}

export async function submitReading(sessionId: string, readingPatch: Partial<SongReading> | undefined, corrections: string): Promise<SessionRecord> {
  const session = getSession(sessionId);
  if (!session) throw new Error("Session not found.");
  if (!session.reading) throw new Error("There is no song reading to confirm yet.");
  if (!hasModelKey()) throw new Error(MISSING_KEY_MESSAGE);
  const reading = normalizeReading({ ...session.reading, ...(readingPatch ?? {}) });
  if (corrections.trim()) reading.user_corrections = corrections.trim();
  update(session, { reading, stage: "directing", progress: 76, progress_label: "Exploring directions", error: null });
  void runDirections(session.id);
  return session;
}

async function runDirections(sessionId: string): Promise<void> {
  const session = getSession(sessionId);
  if (!session || !session.analysis || !session.lyrics || !session.reading) return;
  try {
    const history = listHistory(session.user_id, session.id);
    const prompt = directionsUserPrompt({
      title: session.title,
      artist: session.artist,
      notes: session.notes,
      lyricsBlock: formatTimedLyrics(session.lyrics),
      readingJson: JSON.stringify(session.reading, null, 2),
      analysisBlock: analysisBlock(session.analysis),
      historyBrief: historyBrief(history),
    });
    let directions: Direction[] = [];
    let usd = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await writeJson<{ directions: Direction[] }>(DIRECTIONS_SYSTEM, prompt);
      usd += result.usd;
      directions = normalizeDirections(result.value);
      const distinct = directionsAreDistinct(directions);
      const repeats = directions.flatMap((d) => findRepeats(fingerprintFromDirection(session.id, d), history));
      if (directions.length === 3 && distinct && repeats.length === 0) break;
    }
    if (directions.length < 3) throw new Error("The director could not produce three distinct directions. Try again.");
    session.cost = addCost(session.cost ?? emptyCost(), "directions", usd, "three directions");
    update(session, {
      directions,
      cost: session.cost,
      stage: "direction_review",
      progress: 84,
      progress_label: "Choose a direction",
    });
  } catch (err) {
    fail(session, err);
  }
}

export async function refreshDirections(sessionId: string): Promise<SessionRecord> {
  const session = getSession(sessionId);
  if (!session) throw new Error("Session not found.");
  if (!session.reading) throw new Error("Confirm the song reading first.");
  if (!hasModelKey()) throw new Error(MISSING_KEY_MESSAGE);
  update(session, { stage: "directing", progress: 76, progress_label: "Finding new directions", error: null, directions: null });
  void runDirections(session.id);
  return session;
}

export async function chooseDirection(sessionId: string, directionId: string, edits: string): Promise<SessionRecord> {
  const session = getSession(sessionId);
  if (!session) throw new Error("Session not found.");
  if (!session.directions?.some((d) => d.id === directionId)) throw new Error("Pick one of the three directions.");
  if (!hasModelKey()) throw new Error(MISSING_KEY_MESSAGE);
  update(session, {
    chosen_direction_id: directionId,
    direction_edits: edits ?? "",
    stage: "writing",
    progress: 88,
    progress_label: "Writing and critiquing the script",
    error: null,
  });
  void runWrite(session.id);
  return session;
}

async function runWrite(sessionId: string): Promise<void> {
  const session = getSession(sessionId);
  if (!session || !session.analysis || !session.lyrics || !session.reading || !session.directions || !session.chosen_direction_id) return;
  try {
    const direction = session.directions.find((d) => d.id === session.chosen_direction_id);
    if (!direction) throw new Error("Chosen direction is missing.");
    const history = listHistory(session.user_id, session.id);
    const duration = session.analysis.duration;
    const draft = await writeJson<Script>(
      SCRIPT_SYSTEM,
      scriptUserPrompt({
        title: session.title,
        artist: session.artist,
        notes: session.notes,
        lyricsBlock: formatTimedLyrics(session.lyrics),
        readingJson: JSON.stringify(session.reading, null, 2),
        directionJson: JSON.stringify(direction, null, 2),
        directionEdits: session.direction_edits,
        analysisBlock: analysisBlock(session.analysis),
        duration,
        historyBrief: historyBrief(history),
      }),
    );
    let script = normalizeScript(draft.value, duration);
    session.cost = addCost(session.cost ?? emptyCost(), "script", draft.usd, "first full script");

    const critiqueOnce = async (current: Script): Promise<Critique> => {
      const result = await writeJson<Critique>(
        CRITIQUE_SYSTEM,
        critiqueUserPrompt({
          lyricsBlock: formatTimedLyrics(session.lyrics!),
          readingJson: JSON.stringify(session.reading, null, 2),
          scriptJson: JSON.stringify(current, null, 2),
          historyBrief: historyBrief(history),
        }),
      );
      session.cost = addCost(session.cost ?? emptyCost(), "critique", result.usd, "self-critique");
      const critique = normalizeCritique(result.value);
      const localCliches = findCliches(JSON.stringify(current));
      const repeats = findRepeats(fingerprintFromScript(session.id, current), history);
      if (localCliches.length) critique.cliches = [...new Set([...critique.cliches, ...localCliches])];
      if (repeats.length) {
        critique.repeated_from_history = [
          ...critique.repeated_from_history,
          ...repeats.map((r) => `${r.field} overlaps "${r.previous_title}"`),
        ];
      }
      if (!scriptLooksComplete(current)) {
        critique.passed = false;
        critique.rewrite_notes += " The script is missing a required story element or timed shots.";
      }
      if (critique.cliches.length || critique.untraceable_choices.length || critique.repeated_from_history.length || !critique.song_specific) {
        critique.passed = false;
      }
      return critique;
    };

    let critique = await critiqueOnce(script);
    if (!critique.passed) {
      update(session, { progress: 93, progress_label: "Rewriting after critique" });
      const rewritten = await writeJson<Script>(
        SCRIPT_SYSTEM,
        rewriteUserPrompt({
          scriptJson: JSON.stringify(script, null, 2),
          critiqueJson: JSON.stringify(critique, null, 2),
          lyricsBlock: formatTimedLyrics(session.lyrics),
          readingJson: JSON.stringify(session.reading, null, 2),
          duration,
        }),
      );
      script = normalizeScript(rewritten.value, duration);
      session.cost = addCost(session.cost ?? emptyCost(), "rewrite", rewritten.usd, "rewrite after critique");
      critique = await critiqueOnce(script);
    }

    if (!scriptLooksComplete(script)) {
      throw new Error("The rewritten script was incomplete, so Verse2 will not show it as finished. Try another direction.");
    }

    saveHistory(session.user_id, fingerprintFromScript(session.id, script));
    update(session, {
      script,
      critique,
      cost: session.cost,
      stage: "complete",
      progress: 100,
      progress_label: "Script ready",
    });
  } catch (err) {
    fail(session, err);
  }
}

export function publicSession(session: SessionRecord) {
  const { audio_path: _audio, user_id: _user, ...rest } = session;
  return rest;
}
