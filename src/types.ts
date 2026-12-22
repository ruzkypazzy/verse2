export type SessionStage =
  | "queued"
  | "listening"
  | "lyrics_review"
  | "understanding"
  | "reading_review"
  | "directing"
  | "direction_review"
  | "writing"
  | "complete"
  | "error";

export interface LyricLine {
  start: number;
  end: number;
  text: string;
}

export interface LyricsState {
  status: "ok" | "instrumental" | "failed" | "pasted" | "corrected";
  language?: string;
  full_text: string;
  lines: LyricLine[];
  notes: string[];
}

export interface AudioSegment {
  label: string;
  label_index: number;
  name: string;
  start: number;
  end: number;
  duration: number;
  energy: number;
  cluster: number;
}

export interface AudioAnalysis {
  duration: number;
  tempo: number;
  beat_times: number[];
  method: string;
  energy_curve: { t: number; rms: number }[];
  segments: AudioSegment[];
}

export interface SoundMoment {
  start: number;
  end: number;
  what: string;
}

export interface KeyLine {
  time: number;
  line: string;
  why: string;
}

export interface SongReading {
  meaning: string;
  story: string;
  emotion: string;
  narrator: string;
  key_lines: KeyLine[];
  subtext: string;
  sound_over_time: SoundMoment[];
  language_notes: string;
  is_instrumental: boolean;
  uncertainties: string[];
  user_corrections?: string;
}

export interface Direction {
  id: string;
  title: string;
  logline: string;
  why_this_song: string;
  story: string;
  visual_world: string;
  opening: string;
  ending: string;
  discarded_because?: string;
}

export interface Character {
  id: string;
  name: string;
  description: string;
}

export interface Shot {
  index: number;
  start: number;
  end: number;
  description: string;
  camera: string;
  lyric_ref: string;
  beat_note: string;
  visual_prompt: string;
  characters: string[];
}

export interface Scene {
  index: number;
  start: number;
  end: number;
  title: string;
  summary: string;
  lyric_refs: string[];
  shots: Shot[];
}

export interface TraceItem {
  choice: string;
  because: string;
}

export interface Script {
  title: string;
  logline: string;
  characters: Character[];
  want: string;
  obstacle: string;
  turning_point: string;
  ending: string;
  visual_motif: string;
  scenes: Scene[];
  trace: TraceItem[];
}

export interface Critique {
  song_specific: boolean;
  cliches: string[];
  untraceable_choices: string[];
  repeated_from_history: string[];
  rewrite_notes: string;
  passed: boolean;
}

export interface CostEstimate {
  usd: number;
  breakdown: { step: string; usd: number; detail: string }[];
}

export interface SessionRecord {
  id: string;
  user_id: string;
  stage: SessionStage;
  progress: number;
  progress_label: string;
  error: string | null;
  title: string;
  artist: string;
  notes: string;
  audio_path: string;
  audio_mime: string;
  analysis: AudioAnalysis | null;
  lyrics: LyricsState | null;
  reading: SongReading | null;
  directions: Direction[] | null;
  chosen_direction_id: string | null;
  direction_edits: string;
  script: Script | null;
  critique: Critique | null;
  cost: CostEstimate | null;
  created_at: string;
  updated_at: string;
}

export interface HistoryFingerprint {
  session_id: string;
  title: string;
  opening: string;
  logline: string;
  visual_world: string;
  characters: string[];
  plot: string;
}
