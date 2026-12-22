import type { LyricLine, LyricsState } from "./types.js";

const WORDISH = /[\p{L}\p{N}']/u;

export function countLyricWords(text: string): number {
  return text
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => WORDISH.test(w)).length;
}

export function looksInstrumental(text: string, duration: number): boolean {
  const words = countLyricWords(text);
  if (words === 0) return true;
  // A few ad-libs over a long track is still essentially instrumental.
  if (duration >= 45 && words < 8) return true;
  return false;
}

export function linesFromPlainText(text: string, duration: number): LyricLine[] {
  const raw = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (raw.length === 0) return [];
  const slice = duration / raw.length;
  return raw.map((line, i) => ({
    start: Number((i * slice).toFixed(2)),
    end: Number((Math.min(duration, (i + 1) * slice)).toFixed(2)),
    text: line,
  }));
}

export function redistributeTimings(accurateText: string, timed: LyricLine[], duration: number): LyricLine[] {
  const accurateLines = accurateText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (accurateLines.length === 0) return timed;
  if (timed.length === 0) return linesFromPlainText(accurateText, duration);

  // If line counts are close, keep timestamps and swap in the more accurate wording.
  if (Math.abs(accurateLines.length - timed.length) <= Math.max(2, Math.round(timed.length * 0.25))) {
    const out: LyricLine[] = [];
    const n = Math.max(accurateLines.length, timed.length);
    for (let i = 0; i < n; i++) {
      const src = timed[Math.min(i, timed.length - 1)];
      const text = accurateLines[Math.min(i, accurateLines.length - 1)] ?? src.text;
      out.push({ start: src.start, end: src.end, text });
    }
    return dedupeAdjacent(out);
  }

  // Otherwise, lay the accurate lines across the timed span.
  const start = timed[0]?.start ?? 0;
  const end = timed[timed.length - 1]?.end ?? duration;
  const span = Math.max(0.5, end - start);
  const slice = span / accurateLines.length;
  return accurateLines.map((line, i) => ({
    start: Number((start + i * slice).toFixed(2)),
    end: Number((start + (i + 1) * slice).toFixed(2)),
    text: line,
  }));
}

function dedupeAdjacent(lines: LyricLine[]): LyricLine[] {
  const out: LyricLine[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (prev && prev.text === line.text && Math.abs(prev.start - line.start) < 0.05) continue;
    out.push(line);
  }
  return out;
}

export function lyricsFromUserEdit(fullText: string, previous: LyricsState | null, duration: number): LyricsState {
  const text = fullText.trim();
  if (!text) {
    return {
      status: "instrumental",
      full_text: "",
      lines: [],
      notes: ["No lyrics were provided. Verse2 will treat this as an instrumental and write from the sound."],
    };
  }
  const previousLines = previous?.lines ?? [];
  const editedLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let lines: LyricLine[];
  if (previousLines.length > 0 && editedLines.length === previousLines.length) {
    lines = previousLines.map((line, i) => ({ ...line, text: editedLines[i] }));
  } else {
    lines = linesFromPlainText(text, duration);
  }
  return {
    status: previous?.status === "failed" || previous?.status === "pasted" ? "pasted" : "corrected",
    language: previous?.language,
    full_text: text,
    lines,
    notes: previous?.notes ?? [],
  };
}

export function formatTimedLyrics(lyrics: LyricsState | null): string {
  if (!lyrics || lyrics.lines.length === 0) {
    return lyrics?.full_text?.trim() || "(no lyrics — instrumental or transcription unavailable)";
  }
  return lyrics.lines
    .map((l) => `[${l.start.toFixed(2)}–${l.end.toFixed(2)}] ${l.text}`)
    .join("\n");
}
