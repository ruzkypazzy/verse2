import cors from "cors";
import express, { type Request, type Response } from "express";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { v4 as uuidv4 } from "uuid";
import { downloadAudioUrl, saveUploadedAudio, sidecarHealth } from "./audio.js";
import { config, hasModelKey, MISSING_KEY_MESSAGE } from "./config.js";
import { typicalScriptCostUsd } from "./cost.js";
import { getDb, getSession } from "./db.js";
import { exportHtml, exportJson } from "./export.js";
import {
  chooseDirection,
  createSession,
  publicSession,
  refreshDirections,
  runListen,
  submitLyrics,
  submitReading,
} from "./pipeline.js";
import { checkRateLimit } from "./security.js";
import type { SongReading } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webDir = join(__dirname, "..", "web");

mkdirSync(config.dataDir, { recursive: true });
getDb();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxAudioBytes },
});

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "2mb" }));

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function userIdFrom(req: Request, res: Response): string {
  const cookies = parseCookies(req.headers.cookie);
  let id = cookies.verse2_uid;
  if (!id || id.length < 8) {
    id = uuidv4();
    res.setHeader("Set-Cookie", `verse2_uid=${id}; Path=/; Max-Age=31536000; SameSite=Lax`);
  }
  return id;
}

function clientKey(req: Request, userId: string): string {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  return `${ip}:${userId}`;
}

function sendError(res: Response, status: number, message: string) {
  res.status(status).json({ error: message });
}

app.get("/health", async (_req, res) => {
  const sidecar = await sidecarHealth();
  res.json({
    ok: sidecar,
    service: "verse2",
    model_key: hasModelKey(),
    sidecar,
    estimated_cost_usd_3min: typicalScriptCostUsd(180).usd,
  });
});

app.get("/api/meta", (_req, res) => {
  res.json({
    model_key: hasModelKey(),
    missing_key_message: hasModelKey() ? null : MISSING_KEY_MESSAGE,
    max_audio_seconds: config.maxAudioSeconds,
    estimated_cost: typicalScriptCostUsd(180),
    models: {
      transcribe: config.transcribeModel,
      timestamps: config.timestampModel,
      listen: config.listenModel,
      write: config.writeModel,
    },
  });
});

app.post("/api/sessions", upload.single("audio"), async (req, res) => {
  try {
    const userId = userIdFrom(req, res);
    const limit = checkRateLimit(clientKey(req, userId));
    if (!limit.ok) {
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      return sendError(res, 429, limit.message);
    }
    if (!hasModelKey()) return sendError(res, 503, MISSING_KEY_MESSAGE);

    const title = String(req.body?.title ?? "").trim();
    const artist = String(req.body?.artist ?? "").trim();
    const notes = String(req.body?.notes ?? "").trim();
    const audioUrl = String(req.body?.audio_url ?? "").trim();

    let saved: { path: string; mime: string };
    const uploaded = (req as typeof req & { file?: { buffer: Buffer; originalname: string; mimetype: string } }).file;
    if (uploaded) {
      saved = await saveUploadedAudio(uploaded.buffer, uploaded.originalname, uploaded.mimetype);
    } else if (audioUrl) {
      saved = await downloadAudioUrl(audioUrl);
    } else {
      return sendError(res, 400, "Upload an audio file, or paste an audio URL.");
    }

    const session = createSession({
      userId,
      title,
      artist,
      notes,
      audioPath: saved.path,
      audioMime: saved.mime,
    });
    void runListen(session.id);
    res.status(202).json(publicSession(session));
  } catch (err) {
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

function loadOwned(req: Request, res: Response) {
  const userId = userIdFrom(req, res);
  const session = getSession(req.params.id);
  if (!session) {
    sendError(res, 404, "That session was not found.");
    return null;
  }
  if (session.user_id !== userId) {
    sendError(res, 404, "That session was not found.");
    return null;
  }
  return session;
}

app.get("/api/sessions/:id", (req, res) => {
  const session = loadOwned(req, res);
  if (!session) return;
  res.json(publicSession(session));
});

app.post("/api/sessions/:id/lyrics", async (req, res) => {
  try {
    const session = loadOwned(req, res);
    if (!session) return;
    if (session.stage !== "lyrics_review" && session.stage !== "error") {
      return sendError(res, 409, "Lyrics can be confirmed after transcription finishes.");
    }
    const fullText = typeof req.body?.full_text === "string" ? req.body.full_text : undefined;
    const instrumental = Boolean(req.body?.instrumental);
    const next = await submitLyrics(session.id, fullText, instrumental);
    res.json(publicSession(next));
  } catch (err) {
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

app.post("/api/sessions/:id/reading", async (req, res) => {
  try {
    const session = loadOwned(req, res);
    if (!session) return;
    const patch = (req.body?.reading ?? undefined) as Partial<SongReading> | undefined;
    const corrections = String(req.body?.corrections ?? "");
    const next = await submitReading(session.id, patch, corrections);
    res.json(publicSession(next));
  } catch (err) {
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

app.post("/api/sessions/:id/directions/refresh", async (req, res) => {
  try {
    const session = loadOwned(req, res);
    if (!session) return;
    const next = await refreshDirections(session.id);
    res.json(publicSession(next));
  } catch (err) {
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

app.post("/api/sessions/:id/directions/choose", async (req, res) => {
  try {
    const session = loadOwned(req, res);
    if (!session) return;
    const directionId = String(req.body?.direction_id ?? "");
    const edits = String(req.body?.edits ?? "");
    const next = await chooseDirection(session.id, directionId, edits);
    res.json(publicSession(next));
  } catch (err) {
    sendError(res, 400, err instanceof Error ? err.message : String(err));
  }
});

app.get("/api/sessions/:id/export.json", (req, res) => {
  const session = loadOwned(req, res);
  if (!session) return;
  try {
    res.json(exportJson(session));
  } catch (err) {
    sendError(res, 409, err instanceof Error ? err.message : String(err));
  }
});

app.get("/api/sessions/:id/export.html", (req, res) => {
  const session = loadOwned(req, res);
  if (!session) return;
  try {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="verse2-${session.id.slice(0, 8)}.html"`);
    res.send(exportHtml(session));
  } catch (err) {
    sendError(res, 409, err instanceof Error ? err.message : String(err));
  }
});

if (existsSync(webDir)) {
  app.use("/web", express.static(webDir, { index: false }));
}

app.get(["/", "/app", "/app/"], (_req, res) => {
  const path = join(webDir, "index.html");
  if (!existsSync(path)) return res.status(503).send("UI missing");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(readFileSync(path));
});

app.get("/favicon.svg", (_req, res) => {
  const path = join(webDir, "favicon.svg");
  if (!existsSync(path)) return res.status(404).end();
  res.type("image/svg+xml").send(readFileSync(path));
});

app.use((_req, res) => sendError(res, 404, "Not found"));

app.listen(config.port, config.host, () => {
  console.log(`[verse2] http://${config.host}:${config.port}  sidecar=${config.sidecarUrl}  model=${hasModelKey() ? "ready" : "missing key"}`);
});
