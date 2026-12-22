import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config.js";
import type { HistoryFingerprint, SessionRecord } from "./types.js";

let db: Database.Database | null = null;

function init(): Database.Database {
  mkdirSync(dirname(config.dbPath), { recursive: true });
  const d = new Database(config.dbPath);
  d.pragma("journal_mode = WAL");
  d.pragma("synchronous = NORMAL");
  d.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, updated_at);
    CREATE TABLE IF NOT EXISTS history (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      fingerprint_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_history_user ON history(user_id, created_at);
  `);
  return d;
}

export function getDb(): Database.Database {
  if (!db) db = init();
  return db;
}

export function saveSession(session: SessionRecord): void {
  const now = new Date().toISOString();
  session.updated_at = now;
  getDb()
    .prepare(
      `INSERT INTO sessions (id, user_id, stage, json, created_at, updated_at)
       VALUES (@id, @user_id, @stage, @json, @created_at, @updated_at)
       ON CONFLICT(id) DO UPDATE SET stage=@stage, json=@json, updated_at=@updated_at`,
    )
    .run({
      id: session.id,
      user_id: session.user_id,
      stage: session.stage,
      json: JSON.stringify(session),
      created_at: session.created_at,
      updated_at: now,
    });
}

export function getSession(id: string): SessionRecord | null {
  const row = getDb().prepare(`SELECT json FROM sessions WHERE id = ?`).get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as SessionRecord) : null;
}

export function saveHistory(userId: string, fingerprint: HistoryFingerprint): void {
  getDb()
    .prepare(
      `INSERT INTO history (session_id, user_id, fingerprint_json, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET fingerprint_json=excluded.fingerprint_json`,
    )
    .run(fingerprint.session_id, userId, JSON.stringify(fingerprint), new Date().toISOString());
}

export function listHistory(userId: string, excludeSessionId?: string): HistoryFingerprint[] {
  const rows = getDb()
    .prepare(`SELECT session_id, fingerprint_json FROM history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`)
    .all(userId) as Array<{ session_id: string; fingerprint_json: string }>;
  return rows
    .filter((r) => r.session_id !== excludeSessionId)
    .map((r) => JSON.parse(r.fingerprint_json) as HistoryFingerprint);
}
