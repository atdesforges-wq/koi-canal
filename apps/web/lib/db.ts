import { createHmac, randomBytes } from "node:crypto";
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
const REPORT_LIFE = 30 * DAY;

/** How many different callers it takes to hide a score. */
export const REPORTS_TO_HIDE = 3;

// scores.status. scripts/scores.mjs uses the same numbers.
const SHOWN = 0; // new, and hidden once enough callers report it
const HIDDEN = 1;
const KEPT = 2; // checked by hand
// 3 is a score that was removed by hand: an empty row that holds its id
const LISTED = `(${SHOWN}, ${KEPT})`;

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
    CREATE TABLE IF NOT EXISTS reports (
      score_id INTEGER NOT NULL,
      reporter TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (score_id, reporter)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  // Databases from before reports existed have no status yet.
  if (!opened.prepare("SELECT 1 FROM pragma_table_info('scores') WHERE name = 'status'").get()) {
    opened.exec(`ALTER TABLE scores ADD COLUMN status INTEGER NOT NULL DEFAULT ${SHOWN}`);
  }
  opened.prepare("INSERT OR IGNORE INTO secrets VALUES ('reporter', ?)").run(randomBytes(32).toString("hex"));
  return (db = opened);
}

export function ping(): void {
  open().prepare("SELECT 1").get();
}

export function createRun(id: string, seed: number, now: number): void {
  open().prepare("DELETE FROM runs WHERE started_at < ?").run(now - DAY);
  forgetOldReports(now);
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
    .prepare(`SELECT id, name, score, level FROM scores WHERE status IN ${LISTED} ORDER BY score DESC, id LIMIT ?`)
    .all(limit)
    .map((row) => ({ ...row })) as unknown as ScoreRow[];
}

export function rankOf(id: number): number {
  const row = open()
    .prepare(
      `SELECT COUNT(*) + 1 AS rank FROM scores s, (SELECT score, id FROM scores WHERE id = ?) mine
       WHERE s.status IN ${LISTED} AND (s.score > mine.score OR (s.score = mine.score AND s.id < mine.id))`,
    )
    .get(id) as { rank: number };
  return row.rank;
}

/**
 * Notes that this caller reported a score, and hides it once enough different
 * callers have. A score that was checked by hand and kept stays on the list.
 */
export function reportScore(id: number, caller: string, now: number): void {
  const db = open();
  forgetOldReports(now);
  if (!db.prepare("SELECT 1 FROM scores WHERE id = ? AND status = ?").get(id, SHOWN)) return;
  const { value } = db.prepare("SELECT value FROM secrets WHERE name = 'reporter'").get() as { value: string };
  const reporter = createHmac("sha256", value).update(`${id} ${caller}`).digest("hex");
  db.prepare("INSERT OR IGNORE INTO reports VALUES (?, ?, ?)").run(id, reporter, now);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM reports WHERE score_id = ?").get(id) as { n: number };
  if (n >= REPORTS_TO_HIDE) db.prepare("UPDATE scores SET status = ? WHERE id = ?").run(HIDDEN, id);
}

function forgetOldReports(now: number): void {
  open().prepare("DELETE FROM reports WHERE created_at < ?").run(now - REPORT_LIFE);
}
