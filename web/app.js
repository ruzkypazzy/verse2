const screens = ["home", "progress", "lyrics", "reading", "directions", "script"];
let sessionId = null;
let pollTimer = null;
let chosenDirection = null;

const $ = (id) => document.getElementById(id);

function show(name) {
  for (const s of screens) $("screen-" + s).classList.toggle("hidden", s !== name);
}

function setError(id, message) {
  const el = $(id);
  if (!message) {
    el.classList.add("hidden");
    el.textContent = "";
    return;
  }
  el.textContent = message;
  el.classList.remove("hidden");
  el.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function api(path, options) {
  const res = await fetch(path, { credentials: "include", ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function stopPoll() {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
}

async function poll() {
  if (!sessionId) return;
  try {
    const session = await api("/api/sessions/" + sessionId);
    render(session);
    if (!["lyrics_review", "reading_review", "direction_review", "complete", "error"].includes(session.stage)) {
      pollTimer = setTimeout(poll, 1200);
    }
  } catch (err) {
    show("progress");
    setError("progress-error", err.message);
  }
}

function render(session) {
  if (session.stage === "error") {
    show("progress");
    $("progress-title").textContent = "Could not finish";
    $("progress-label").textContent = "";
    $("progress-bar").style.width = "100%";
    setError("progress-error", session.error || "Something went wrong.");
    return;
  }
  if (["queued", "listening", "understanding", "directing", "writing"].includes(session.stage)) {
    show("progress");
    $("progress-title").textContent = session.progress_label || "Working";
    $("progress-label").textContent = "Keep this page open. This can take a few minutes.";
    $("progress-bar").style.width = `${session.progress || 5}%`;
    setError("progress-error", "");
    return;
  }
  if (session.stage === "lyrics_review") {
    show("lyrics");
    $("lyric-notes").textContent = (session.lyrics?.notes || []).join(" ");
    $("lyrics-text").value = session.lyrics?.full_text || "";
    const lines = session.lyrics?.lines || [];
    $("lyric-timings").innerHTML = lines.length
      ? lines.map((l) => `<div>${Number(l.start).toFixed(1)}–${Number(l.end).toFixed(1)}s · ${esc(l.text)}</div>`).join("")
      : "No timed lines yet. Paste lyrics below if you have them.";
    return;
  }
  if (session.stage === "reading_review") {
    show("reading");
    const r = session.reading || {};
    $("reading-body").innerHTML = `
      <h2>Meaning</h2><p>${esc(r.meaning)}</p>
      <h2>Story</h2><p>${esc(r.story)}</p>
      <h2>Emotion</h2><p>${esc(r.emotion)}</p>
      <h2>Narrator</h2><p>${esc(r.narrator)}</p>
      <h2>Subtext</h2><p>${esc(r.subtext)}</p>
      <h2>Key lines</h2>${(r.key_lines || []).map((k) => `<p><strong>${esc(k.line)}</strong> — ${esc(k.why)}</p>`).join("")}
      <h2>Sound over time</h2>${(r.sound_over_time || []).map((s) => `<p>${Number(s.start).toFixed(1)}–${Number(s.end).toFixed(1)}s: ${esc(s.what)}</p>`).join("")}
      <h2>Language</h2><p>${esc(r.language_notes)}</p>
      ${(r.uncertainties || []).length ? `<h2>Uncertainties</h2><p>${esc((r.uncertainties || []).join(" "))}</p>` : ""}
    `;
    return;
  }
  if (session.stage === "direction_review") {
    show("directions");
    chosenDirection = chosenDirection || session.directions?.[0]?.id || null;
    $("direction-list").innerHTML = (session.directions || []).map((d) => `
      <article class="direction ${d.id === chosenDirection ? "selected" : ""}" data-id="${esc(d.id)}">
        <h2>${esc(d.title)}</h2>
        <p>${esc(d.logline)}</p>
        <p class="meta">${esc(d.why_this_song)}</p>
        <p>${esc(d.story)}</p>
        <p class="meta">Opens: ${esc(d.opening)}</p>
      </article>
    `).join("");
    for (const el of document.querySelectorAll(".direction")) {
      el.addEventListener("click", () => {
        chosenDirection = el.getAttribute("data-id");
        render(session);
      });
    }
    return;
  }
  if (session.stage === "complete") {
    show("script");
    const s = session.script;
    $("script-title").textContent = s.title;
    $("script-logline").textContent = s.logline;
    $("script-body").innerHTML = `
      <div class="script-block card">
        <h2>Want</h2><p>${esc(s.want)}</p>
        <h2>Obstacle</h2><p>${esc(s.obstacle)}</p>
        <h2>Turning point</h2><p>${esc(s.turning_point)}</p>
        <h2>Ending</h2><p>${esc(s.ending)}</p>
        <h2>Visual motif</h2><p>${esc(s.visual_motif)}</p>
      </div>
      <div class="script-block card">
        <h2>Characters</h2>
        ${(s.characters || []).map((c) => `<p><strong>${esc(c.name)}</strong> — ${esc(c.description)}</p>`).join("")}
      </div>
      ${(s.scenes || []).map((scene) => `
        <div class="script-block card">
          <h2>${esc(scene.title)}</h2>
          <p>${esc(scene.summary)}</p>
          ${(scene.shots || []).map((shot) => `
            <div class="shot">
              <strong>${Number(shot.start).toFixed(1)}–${Number(shot.end).toFixed(1)}s</strong>
              <p>${esc(shot.description)}</p>
              <p class="meta">${esc(shot.camera)} · ${esc(shot.lyric_ref || "")}</p>
            </div>
          `).join("")}
        </div>
      `).join("")}
    `;
    $("export-html").href = `/api/sessions/${sessionId}/export.html`;
    $("export-json").href = `/api/sessions/${sessionId}/export.json`;
  }
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

$("audio-file").addEventListener("change", () => {
  const file = $("audio-file").files[0];
  $("file-label").textContent = file ? file.name : "Tap to choose an audio file";
  setError("home-error", "");
});

$("start-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setError("home-error", "");
  const file = $("audio-file").files[0];
  const url = $("audio-url").value.trim();
  if (!file && !url) {
    setError("home-error", "Choose an audio file or paste an audio URL.");
    return;
  }
  const body = new FormData();
  if (file) body.append("audio", file);
  if (url) body.append("audio_url", url);
  body.append("title", $("title").value.trim());
  body.append("artist", $("artist").value.trim());
  body.append("notes", $("notes").value.trim());
  try {
    show("progress");
    $("progress-title").textContent = "Uploading";
    $("progress-label").textContent = "Sending the song…";
    const session = await api("/api/sessions", { method: "POST", body });
    sessionId = session.id;
    stopPoll();
    poll();
  } catch (err) {
    show("home");
    const warning = $("key-warning");
    if (!warning.classList.contains("hidden") && err.message === warning.textContent) {
      warning.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setError("home-error", err.message);
  }
});

$("lyrics-continue").addEventListener("click", async () => {
  setError("lyrics-error", "");
  try {
    await api(`/api/sessions/${sessionId}/lyrics`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ full_text: $("lyrics-text").value }),
    });
    show("progress");
    stopPoll();
    poll();
  } catch (err) {
    setError("lyrics-error", err.message);
  }
});

$("lyrics-instrumental").addEventListener("click", async () => {
  setError("lyrics-error", "");
  try {
    await api(`/api/sessions/${sessionId}/lyrics`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instrumental: true, full_text: "" }),
    });
    show("progress");
    stopPoll();
    poll();
  } catch (err) {
    setError("lyrics-error", err.message);
  }
});

$("reading-continue").addEventListener("click", async () => {
  setError("reading-error", "");
  try {
    await api(`/api/sessions/${sessionId}/reading`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ corrections: $("reading-corrections").value }),
    });
    show("progress");
    stopPoll();
    poll();
  } catch (err) {
    setError("reading-error", err.message);
  }
});

$("direction-choose").addEventListener("click", async () => {
  setError("direction-error", "");
  if (!chosenDirection) {
    setError("direction-error", "Pick one direction first.");
    return;
  }
  try {
    await api(`/api/sessions/${sessionId}/directions/choose`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ direction_id: chosenDirection, edits: $("direction-edits").value }),
    });
    show("progress");
    stopPoll();
    poll();
  } catch (err) {
    setError("direction-error", err.message);
  }
});

$("direction-refresh").addEventListener("click", async () => {
  setError("direction-error", "");
  try {
    chosenDirection = null;
    await api(`/api/sessions/${sessionId}/directions/refresh`, { method: "POST" });
    show("progress");
    stopPoll();
    poll();
  } catch (err) {
    setError("direction-error", err.message);
  }
});

$("start-over").addEventListener("click", () => {
  sessionId = null;
  chosenDirection = null;
  stopPoll();
  $("start-form").reset();
  $("file-label").textContent = "Tap to choose an audio file";
  show("home");
});

api("/api/meta").then((meta) => {
  if (!meta.model_key) {
    $("key-warning").textContent = meta.missing_key_message;
    $("key-warning").classList.remove("hidden");
  }
}).catch(() => {});
