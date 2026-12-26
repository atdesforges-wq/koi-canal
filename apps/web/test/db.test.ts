import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "koi-"));
const file = path.join(dir, "koi-canal.db");
const DAY = 24 * 60 * 60 * 1000;
let db: typeof import("../lib/db");
const ids = () => db.topScores().map((s) => s.id);
const script = (...args: string[]) =>
  execFileSync(process.execPath, [path.join(import.meta.dirname, "../scripts/scores.mjs"), ...args], { env: { ...process.env, DATA_DIR: dir }, encoding: "utf8" });
const add = (name: string, score: number) => {
  db.createRun(name, 1, Date.now());
  return db.saveScore(name, name, score, 1, Date.now())!;
};

beforeAll(async () => {
  // A database as the first release made it, with a score in it.
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE scores (id INTEGER PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, level INTEGER NOT NULL, created_at INTEGER NOT NULL);
    INSERT INTO scores VALUES (1, 'Old', 500, 1, 0);`);
  old.close();
  process.env.DATA_DIR = dir;
  db = await import("../lib/db");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("keeps the scores of an older database", () => expect(ids()).toEqual([1]));

it("hides a score after three different callers report it", () => {
  const bad = add("Bad", 900);
  const next = add("Next", 100);
  for (const caller of ["a", "a", "a", "b"]) db.reportScore(bad, caller, Date.now());
  expect(ids()).toEqual([bad, 1, next]);
  expect(db.rankOf(next)).toBe(3);
  db.reportScore(bad, "c", Date.now());
  expect(ids()).toEqual([1, next]);
  expect(db.rankOf(next)).toBe(2);

  expect(script("list")).toMatch(/Bad.*900.*3.*hidden/);
  script("keep", String(bad));
  for (const caller of ["a", "b", "c", "d"]) db.reportScore(bad, caller, Date.now());
  expect(ids()).toEqual([bad, 1, next]);
  script("remove", String(bad));
  expect(ids()).toEqual([1, next]);
  expect(script("list")).not.toContain("Bad");
  expect(() => script("remove", String(bad))).toThrow();
  expect(() => script("keep", String(bad))).toThrow();
});

it("never gives a removed score's id to a new one", () => {
  const last = add("Last", 50);
  script("remove", String(last));
  expect(add("Newest", 60)).toBeGreaterThan(last);
});

it("forgets reports after 30 days and never stores the caller", () => {
  const now = Date.now();
  db.reportScore(1, "203.0.113.9", now - 31 * DAY);
  db.reportScore(1, "b", now);
  db.reportScore(1, "c", now);
  expect(ids()).toContain(1);
  const rows = new DatabaseSync(file, { readOnly: true }).prepare("SELECT reporter FROM reports").all();
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toContain("203.0.113.9");
});

it("ignores a report about a score that isn't there", () => expect(() => db.reportScore(999, "a", Date.now())).not.toThrow());
