import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import OpenAI, { toFile } from "openai";
import { config, hasModelKey, MISSING_KEY_MESSAGE } from "./config.js";
import { estimateAudioListenUsd, estimateTokensUsd, estimateTranscribeUsd } from "./cost.js";
import { TRANSCRIBE_PROMPT } from "./prompts.js";
import type { LyricLine } from "./types.js";

let client: OpenAI | null = null;

export function requireClient(): OpenAI {
  if (!hasModelKey()) throw new Error(MISSING_KEY_MESSAGE);
  if (!client) {
    client = new OpenAI({ apiKey: config.openaiApiKey, baseURL: config.openaiBaseUrl });
  }
  return client;
}

export function extractJsonObject(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    /* fall through */
  }
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    try {
      return JSON.parse(text.slice(first, last + 1));
    } catch {
      /* fall through */
    }
  }
  throw new Error("The model did not return valid JSON.");
}

function mimeFor(path: string, fallback: string): string {
  const ext = extname(path).toLowerCase();
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a" || ext === ".mp4") return "audio/mp4";
  if (ext === ".ogg" || ext === ".opus") return "audio/ogg";
  if (ext === ".webm") return "audio/webm";
  if (ext === ".flac") return "audio/flac";
  return fallback || "audio/mpeg";
}

export interface TranscribeResult {
  text: string;
  language?: string;
  lines: LyricLine[];
  usd: number;
  notes: string[];
}

export async function transcribeSong(audioPath: string, mime: string, durationSec: number): Promise<TranscribeResult> {
  const openai = requireClient();
  const buf = await readFile(audioPath);
  const filename = `song${extname(audioPath) || ".mp3"}`;
  const type = mimeFor(audioPath, mime);
  const notes: string[] = [];
  let usd = 0;

  let accurateText = "";
  let language: string | undefined;
  try {
    const accurate = await openai.audio.transcriptions.create({
      file: await toFile(buf, filename, { type }),
      model: config.transcribeModel,
      prompt: TRANSCRIBE_PROMPT,
      response_format: "json",
    });
    accurateText = (accurate.text ?? "").trim();
    language = (accurate as { language?: string }).language;
    usd += estimateTranscribeUsd(config.transcribeModel, durationSec);
  } catch (err) {
    notes.push(`Primary transcription failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  let timed: LyricLine[] = [];
  try {
    const stamped = await openai.audio.transcriptions.create({
      file: await toFile(buf, filename, { type }),
      model: config.timestampModel,
      prompt: TRANSCRIBE_PROMPT,
      response_format: "verbose_json",
      timestamp_granularities: ["segment"],
    });
    usd += estimateTranscribeUsd(config.timestampModel, durationSec);
    const segments = (stamped as { segments?: Array<{ start: number; end: number; text: string }> }).segments ?? [];
    timed = segments
      .map((s) => ({ start: Number(s.start) || 0, end: Number(s.end) || 0, text: (s.text ?? "").trim() }))
      .filter((s) => s.text);
    if (!accurateText) accurateText = (stamped.text ?? "").trim();
    if (!language) language = (stamped as { language?: string }).language;
  } catch (err) {
    notes.push(`Timed transcription failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!accurateText && timed.length === 0) {
    throw new Error(notes.join(" ") || "Transcription returned no text.");
  }

  return { text: accurateText, language, lines: timed, usd, notes };
}

export interface JsonCallResult<T> {
  value: T;
  usd: number;
  raw: string;
}

export async function writeJson<T>(system: string, user: string, model = config.writeModel): Promise<JsonCallResult<T>> {
  const openai = requireClient();
  const res = await openai.responses.create({
    model,
    input: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    text: { format: { type: "json_object" } },
  });
  const raw = res.output_text ?? "";
  if (!raw) throw new Error("The writing model returned an empty response.");
  const usage = res.usage;
  const usd = estimateTokensUsd(model, usage?.input_tokens ?? 0, usage?.output_tokens ?? 0);
  return { value: extractJsonObject(raw) as T, usd, raw };
}

export async function listenJson<T>(system: string, user: string, audioPath: string, mime: string, durationSec: number): Promise<JsonCallResult<T>> {
  const openai = requireClient();
  const buf = await readFile(audioPath);
  const type = mimeFor(audioPath, mime);
  const uploaded = await openai.files.create({
    file: await toFile(buf, `listen${extname(audioPath) || ".mp3"}`, { type }),
    purpose: "user_data",
  });
  try {
    const res = await openai.responses.create({
      model: config.listenModel,
      input: [
        { role: "system", content: system },
        {
          role: "user",
          content: [
            { type: "input_audio", file_id: uploaded.id },
            { type: "input_text", text: user },
          ],
        },
      ],
      text: { format: { type: "json_object" } },
    });
    const raw = res.output_text ?? "";
    if (!raw) throw new Error("The listening model returned an empty response.");
    const usage = res.usage;
    const usd =
      estimateTokensUsd(config.listenModel, usage?.input_tokens ?? 0, usage?.output_tokens ?? 0) ||
      estimateAudioListenUsd(config.listenModel, durationSec);
    return { value: extractJsonObject(raw) as T, usd, raw };
  } finally {
    try {
      await openai.files.delete(uploaded.id);
    } catch {
      /* ignore cleanup errors */
    }
  }
}
