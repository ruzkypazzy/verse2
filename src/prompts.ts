/** Prompt text only. No location lists, genre-to-place maps, or example settings. */

export const TRANSCRIBE_PROMPT =
  "This is a song. Transcribe the sung lyrics in the original language and spelling. Keep Nigerian Pidgin, Yoruba, Igbo, slang, ad-libs, and repeated hooks as performed. Do not translate. If there is no singing, return an empty transcript.";

export const LISTEN_SYSTEM = `You are a careful listener and dramaturg. You hear the actual recording and read the timed lyrics.
Describe what THIS recording is doing: meaning, story, emotion, narrator, key lines, subtext, and how the sound and vocal delivery change over time.
Stay faithful to the audio. If a lyric is unclear, say so. Do not invent a plot the song does not support.
Do not propose a music video yet.`;

export const DIRECTIONS_SYSTEM = `You are a music video creative director. You invent original films for one specific song.
Work privately first: sketch many ideas, throw away cliches, and throw away anything that could score a different song just as well.
Then offer exactly three directions that could not be swapped with each other.
Every direction must be caused by a lyric, a vocal turn, or a change in the sound.
Do not reuse openings, settings, plots, or characters from this user's earlier scripts.
Do not rely on stock music-video moves. Structure follows the story of this song.
Never name a place unless the song itself, the user's notes, or a concrete story need requires it.`;

export const SCRIPT_SYSTEM = `You are a music video creative director writing a shooting script for one chosen direction.
The script needs characters with stable descriptions, a want, an obstacle, a turning point, an ending, and a visual motif.
Scenes follow the story, not a fixed scene-per-section template. Cover the full duration of the song.
Each shot is timed to lyrics and beats. Each major choice must cite a lyric or a sound.
Write visual prompts that a later video model could use, with consistent character descriptions.
Do not add generic spectacle that the song did not earn.`;

export const CRITIQUE_SYSTEM = `You are a ruthless script editor. Judge whether this music video could only belong to this song.
Fail the draft if it is generic, if a different song could wear it, if choices are untraceable, if it repeats this user's earlier work, or if the story has no want, obstacle, turn, or ending.
Be specific. Quote the weak lines.`;

export function listenUserPrompt(input: {
  title: string;
  artist: string;
  notes: string;
  lyricsBlock: string;
  analysisBlock: string;
  transcriptionNotes: string;
}): string {
  return `Song title (optional): ${input.title || "(not given)"}
Artist (optional): ${input.artist || "(not given)"}
User notes (optional): ${input.notes || "(none)"}

Transcription notes:
${input.transcriptionNotes}

Timed lyrics:
${input.lyricsBlock}

Local sound analysis (tempo, sections, energy — supporting evidence, not a substitute for listening):
${input.analysisBlock}

Return JSON:
{
  "meaning": "",
  "story": "",
  "emotion": "",
  "narrator": "",
  "key_lines": [{"time": 0, "line": "", "why": ""}],
  "subtext": "",
  "sound_over_time": [{"start": 0, "end": 0, "what": ""}],
  "language_notes": "",
  "is_instrumental": false,
  "uncertainties": [""]
}`;
}

export function directionsUserPrompt(input: {
  title: string;
  artist: string;
  notes: string;
  lyricsBlock: string;
  readingJson: string;
  analysisBlock: string;
  historyBrief: string;
}): string {
  return `Write three original music video directions for this song only.

Title: ${input.title || "(not given)"}
Artist: ${input.artist || "(not given)"}
User notes: ${input.notes || "(none)"}

Song reading (the user may have corrected this):
${input.readingJson}

Timed lyrics:
${input.lyricsBlock}

Sound analysis:
${input.analysisBlock}

Earlier scripts from this same user — do not repeat their openings, settings, plots, or characters:
${input.historyBrief}

Privately explore at least eight ideas. Discard cliches and anything that would fit a different song.
Return JSON:
{
  "discarded": [{"idea": "", "reason": ""}],
  "directions": [
    {
      "id": "a",
      "title": "",
      "logline": "",
      "why_this_song": "",
      "story": "",
      "visual_world": "",
      "opening": "",
      "ending": ""
    }
  ]
}
directions must contain exactly 3 items with ids "a", "b", and "c".`;
}

export function scriptUserPrompt(input: {
  title: string;
  artist: string;
  notes: string;
  lyricsBlock: string;
  readingJson: string;
  directionJson: string;
  directionEdits: string;
  analysisBlock: string;
  duration: number;
  historyBrief: string;
}): string {
  return `Write the full music video script for the chosen direction.

Title: ${input.title || "(not given)"}
Artist: ${input.artist || "(not given)"}
User notes: ${input.notes || "(none)"}
Song duration: ${input.duration.toFixed(2)} seconds

Chosen direction:
${input.directionJson}

User edits to that direction:
${input.directionEdits || "(none)"}

Song reading:
${input.readingJson}

Timed lyrics:
${input.lyricsBlock}

Sound analysis (use beat times when cutting shots):
${input.analysisBlock}

Earlier scripts from this user:
${input.historyBrief}

Return JSON:
{
  "title": "",
  "logline": "",
  "characters": [{"id": "c1", "name": "", "description": "stable visual description reused in every prompt"}],
  "want": "",
  "obstacle": "",
  "turning_point": "",
  "ending": "",
  "visual_motif": "",
  "scenes": [
    {
      "index": 0,
      "start": 0,
      "end": 0,
      "title": "",
      "summary": "",
      "lyric_refs": [""],
      "shots": [
        {
          "index": 0,
          "start": 0,
          "end": 0,
          "description": "",
          "camera": "",
          "lyric_ref": "",
          "beat_note": "",
          "visual_prompt": "",
          "characters": ["c1"]
        }
      ]
    }
  ],
  "trace": [{"choice": "", "because": ""}]
}
The last scene must end at ${input.duration.toFixed(2)}. Character ids in shots must match characters[].id.`;
}

export function critiqueUserPrompt(input: {
  lyricsBlock: string;
  readingJson: string;
  scriptJson: string;
  historyBrief: string;
}): string {
  return `Critique this script against the song.

Timed lyrics:
${input.lyricsBlock}

Song reading:
${input.readingJson}

Script:
${input.scriptJson}

Earlier scripts from this user:
${input.historyBrief}

Return JSON:
{
  "song_specific": true,
  "cliches": [""],
  "untraceable_choices": [""],
  "repeated_from_history": [""],
  "rewrite_notes": "",
  "passed": true
}`;
}

export function rewriteUserPrompt(input: {
  scriptJson: string;
  critiqueJson: string;
  lyricsBlock: string;
  readingJson: string;
  duration: number;
}): string {
  return `Rewrite the script so it passes critique. Keep what already belongs to this song. Fix every failure.

Critique:
${input.critiqueJson}

Current script:
${input.scriptJson}

Timed lyrics:
${input.lyricsBlock}

Song reading:
${input.readingJson}

Return the same script JSON shape. The last scene must end at ${input.duration.toFixed(2)}.`;
}
