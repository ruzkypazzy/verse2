import type { SessionRecord } from "./types.js";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function ts(n: number): string {
  const m = Math.floor(n / 60);
  const s = (n % 60).toFixed(2).padStart(5, "0");
  return `${m}:${s}`;
}

export function exportJson(session: SessionRecord) {
  if (!session.script || !session.analysis) throw new Error("No finished script to export.");
  return {
    schema: "verse2.script.v1",
    song: {
      title: session.title,
      artist: session.artist,
      notes: session.notes,
      duration: session.analysis.duration,
      tempo: session.analysis.tempo,
    },
    lyrics: session.lyrics,
    reading: session.reading,
    direction: session.directions?.find((d) => d.id === session.chosen_direction_id) ?? null,
    script: session.script,
    critique: session.critique,
    cost: session.cost,
    generated_at: session.updated_at,
  };
}

export function exportHtml(session: SessionRecord): string {
  const data = exportJson(session);
  const script = data.script;
  const characters = script.characters
    .map((c) => `<article class="card"><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p></article>`)
    .join("");
  const scenes = script.scenes
    .map((scene) => {
      const shots = scene.shots
        .map(
          (shot) => `<li>
            <strong>${ts(shot.start)}–${ts(shot.end)}</strong>
            <p>${esc(shot.description)}</p>
            <p class="meta">Camera: ${esc(shot.camera)} · Lyric: ${esc(shot.lyric_ref || "—")} · ${esc(shot.beat_note || "")}</p>
            <p class="prompt">${esc(shot.visual_prompt)}</p>
          </li>`,
        )
        .join("");
      return `<section class="scene">
        <h3>${esc(scene.title)} <span>${ts(scene.start)}–${ts(scene.end)}</span></h3>
        <p>${esc(scene.summary)}</p>
        <ol>${shots}</ol>
      </section>`;
    })
    .join("");
  const trace = script.trace.map((t) => `<li><strong>${esc(t.choice)}</strong> — ${esc(t.because)}</li>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(script.title)} — Verse2 script</title>
  <style>
    body { font: 16px/1.5 Georgia, serif; max-width: 760px; margin: 0 auto; padding: 24px; color: #1b1b1b; }
    h1,h2,h3 { font-family: ui-sans-serif, system-ui, sans-serif; }
    .meta, .prompt { color: #444; font-size: 14px; }
    .card, .scene { border-top: 1px solid #ddd; padding: 12px 0; }
    ol { padding-left: 18px; }
  </style>
</head>
<body>
  <p>Verse2 music video script</p>
  <h1>${esc(script.title)}</h1>
  <p><em>${esc(script.logline)}</em></p>
  <p>${esc(data.song.title || "Untitled song")} ${data.song.artist ? "· " + esc(data.song.artist) : ""}</p>
  <h2>Story</h2>
  <p><strong>Want.</strong> ${esc(script.want)}</p>
  <p><strong>Obstacle.</strong> ${esc(script.obstacle)}</p>
  <p><strong>Turning point.</strong> ${esc(script.turning_point)}</p>
  <p><strong>Ending.</strong> ${esc(script.ending)}</p>
  <p><strong>Visual motif.</strong> ${esc(script.visual_motif)}</p>
  <h2>Characters</h2>
  ${characters}
  <h2>Scenes</h2>
  ${scenes}
  <h2>Why these choices</h2>
  <ul>${trace}</ul>
</body>
</html>`;
}
