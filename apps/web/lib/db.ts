import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface ScoreRow {
  id: number;
  name: string;
  score: number;
  level: number;
}

const DAY = 24 * 60 * 60 * 1000;
let db: DatabaseSync | undefined;

function open(): DatabaseSync {
  if (db) return db;
  const dir = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  const opened = new DatabaseSync(path.join(dir, "koi-canal.db"));
  opened.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      seed INTEGER NOT NULL,
      started_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scores (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      score INTEGER NOT NULL,
      level INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS scores_by_score ON scores (score DESC, id);
  `);
  return (db = opened);
}

export function ping(): void {
  open().prepare("SELECT 1").get();
}

export function createRun(id: string, seed: number, now: number): void {
  open().prepare("DELETE FROM runs WHERE started_at < ?").run(now - DAY);
  open().prepare("INSERT INTO runs (id, seed, started_at) VALUES (?, ?, ?)").run(id, seed, now);
}

export function findRun(id: string): { seed: number; startedAt: number } | undefined {
  return open()
    .prepare("SELECT seed, started_at AS startedAt FROM runs WHERE id = ?")
    .get(id) as { seed: number; startedAt: number } | undefined;
}

/** Saves the score and uses up the run. Returns the new row's id, or null if the run was already used. */
export function saveScore(runId: string, name: string, score: number, level: number, now: number): number | null {
  if (open().prepare("DELETE FROM runs WHERE id = ?").run(runId).changes === 0) return null;
  const { lastInsertRowid } = open()
    .prepare("INSERT INTO scores (name, score, level, created_at) VALUES (?, ?, ?, ?)")
    .run(name, score, level, now);
  return Number(lastInsertRowid);
}

export function topScores(limit = 10): ScoreRow[] {
  return open()
    .prepare("SELECT id, name, score, level FROM scores ORDER BY score DESC, id LIMIT ?")
    .all(limit)
    .map((row) => ({ ...row })) as unknown as ScoreRow[];
}

export function rankOf(id: number): number {
  const row = open()
    .prepare(
      `SELECT COUNT(*) + 1 AS rank FROM scores s, (SELECT score, id FROM scores WHERE id = ?) mine
       WHERE s.score > mine.score OR (s.score = mine.score AND s.id < mine.id)`,
    )
    .get(id) as { rank: number };
  return row.rank;
}
