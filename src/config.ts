import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envFilePath = resolve(__dirname, "../.env");
if (existsSync(envFilePath)) {
  loadDotenv({ path: envFilePath });
}

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (Number.isNaN(n)) throw new Error(`Env ${name} must be a number, got ${raw}`);
  return n;
}

export const config = {
  port: num("PORT", 3000),
  host: process.env.HOST ?? "0.0.0.0",
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? "http://localhost:3000",

  openaiApiKey: (process.env.OPENAI_API_KEY ?? "").trim(),
  openaiBaseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
  transcribeModel: process.env.TRANSCRIBE_MODEL ?? "gpt-transcribe",
  timestampModel: process.env.TIMESTAMP_MODEL ?? "whisper-1",
  listenModel: process.env.LISTEN_MODEL ?? "gpt-6.3-astra",
  writeModel: process.env.WRITE_MODEL ?? "gpt-6.3-astra",

  sidecarUrl: process.env.SIDECAR_URL ?? "http://127.0.0.1:8077",
  sidecarTimeoutMs: num("SIDECAR_TIMEOUT_MS", 180_000),

  dataDir: process.env.DATA_DIR ?? "./data",
  dbPath: process.env.DB_PATH ?? "./data/verse2.db",

  rateLimitPerHour: num("RATE_LIMIT_PER_HOUR", 6),
  rateLimitPerDay: num("RATE_LIMIT_PER_DAY", 16),
  maxAudioSeconds: num("MAX_AUDIO_SECONDS", 480),
  maxAudioBytes: num("MAX_AUDIO_BYTES", 40 * 1024 * 1024),
};

export function hasModelKey(): boolean {
  return config.openaiApiKey.length > 0;
}

export const MISSING_KEY_MESSAGE =
  "Verse2 needs an OpenAI API key before it can listen to a song or write a script. Set OPENAI_API_KEY in the environment and restart. No placeholder script will be shown.";
