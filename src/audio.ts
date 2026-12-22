import { createWriteStream } from "node:fs";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import { allowedAudioExt, assertAudioSize, assertSafeAudioUrl } from "./security.js";
import type { AudioAnalysis } from "./types.js";

export async function ensureUploadDir(): Promise<string> {
  const dir = join(config.dataDir, "uploads");
  await mkdir(dir, { recursive: true });
  return dir;
}

function extFromName(name: string, mime: string): string {
  const ext = extname(name).toLowerCase();
  if (allowedAudioExt(ext)) return ext;
  if (mime.includes("mpeg")) return ".mp3";
  if (mime.includes("wav")) return ".wav";
  if (mime.includes("mp4") || mime.includes("aac") || mime.includes("m4a")) return ".m4a";
  if (mime.includes("ogg")) return ".ogg";
  if (mime.includes("flac")) return ".flac";
  if (mime.includes("webm")) return ".webm";
  return ".mp3";
}

export async function saveUploadedAudio(buf: Buffer, originalName: string, mime: string): Promise<{ path: string; mime: string }> {
  assertAudioSize(buf.byteLength);
  const dir = await ensureUploadDir();
  const ext = extFromName(originalName, mime);
  if (!allowedAudioExt(ext)) throw new Error("Please upload an mp3, wav, m4a, flac, ogg, aac, opus, or webm file.");
  const path = join(dir, `${randomUUID()}${ext}`);
  await writeFile(path, buf);
  return { path, mime: mime || "audio/mpeg" };
}

export async function downloadAudioUrl(rawUrl: string): Promise<{ path: string; mime: string }> {
  const url = await assertSafeAudioUrl(rawUrl);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Could not download that audio URL (HTTP ${res.status}).`);
  const mime = res.headers.get("content-type") ?? "";
  const len = Number(res.headers.get("content-length") ?? "0");
  if (len) assertAudioSize(len);
  if (!res.body) throw new Error("The audio URL returned an empty body.");

  const dir = await ensureUploadDir();
  const ext = extFromName(url.pathname, mime);
  const path = join(dir, `${randomUUID()}${ext}`);
  const file = createWriteStream(path);
  let bytes = 0;
  const nodeStream = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  nodeStream.on("data", (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > config.maxAudioBytes) {
      nodeStream.destroy(new Error("That audio file is too large."));
    }
  });
  try {
    await pipeline(nodeStream, file);
    assertAudioSize(bytes);
  } catch (err) {
    try { await unlink(path); } catch { /* ignore */ }
    throw err;
  }
  return { path, mime: mime || "audio/mpeg" };
}

export async function analyzeAudio(filePath: string): Promise<AudioAnalysis> {
  const fs = await import("node:fs/promises");
  const fileBuf = await fs.readFile(filePath);
  const form = new FormData();
  form.append("file", new Blob([fileBuf]), `audio${extname(filePath) || ".mp3"}`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.sidecarTimeoutMs);
  try {
    const res = await fetch(`${config.sidecarUrl}/analyze`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Audio analysis failed: HTTP ${res.status} — ${text.slice(0, 400)}`);
    }
    return (await res.json()) as AudioAnalysis;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sidecarHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${config.sidecarUrl}/health`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return false;
    const j = (await res.json()) as { ok?: boolean };
    return j.ok === true;
  } catch {
    return false;
  }
}

export function analysisBlock(analysis: AudioAnalysis): string {
  const segs = analysis.segments
    .map((s) => `- ${s.name}: ${s.start.toFixed(2)}s–${s.end.toFixed(2)}s, energy=${s.energy.toFixed(3)}`)
    .join("\n");
  const beats = analysis.beat_times.slice(0, 80).map((b) => b.toFixed(2)).join(", ");
  return `Duration: ${analysis.duration.toFixed(2)}s
Tempo: ${analysis.tempo} BPM
Method: ${analysis.method}
Sections:
${segs}
Beat times (first 80): ${beats}`;
}
