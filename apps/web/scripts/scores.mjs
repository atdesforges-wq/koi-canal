// Looks after the score list by hand. Run it in the app's container:
//   node scores.mjs list          every score, the reported and hidden ones first
//   node scores.mjs remove 12     erases score 12 for good
//   node scores.mjs keep 12       puts score 12 back, and later reports don't hide it
import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const [command, rawId] = process.argv.slice(2);
const id = Number(rawId);
const file = path.join(process.env.DATA_DIR ?? "data", "koi-canal.db");

if (!["list", "remove", "keep"].includes(command) || (command !== "list" && !(Number.isSafeInteger(id) && id > 0))) {
  console.error("Use: node scores.mjs list | remove <id> | keep <id>");
  process.exit(1);
}
if (!existsSync(file)) {
  console.error(`There is no score file at ${file}.`);
  process.exit(1);
}

const db = new DatabaseSync(file);
db.exec("PRAGMA busy_timeout = 3000");

if (command === "list") {
  const rows = db
    .prepare(
      `SELECT id, name, score, status, created_at,
              (SELECT COUNT(*) FROM reports WHERE score_id = scores.id) AS reports
       FROM scores WHERE status != 3 ORDER BY status = 1 DESC, reports DESC, score DESC, id LIMIT 200`,
    )
    .all();
  console.table(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      score: r.score,
      reports: r.reports,
      state: ["shown", "hidden", "kept"][r.status],
      saved: new Date(r.created_at).toISOString().slice(0, 16).replace("T", " "),
    })),
  );
} else {
  const { changes } =
    command === "remove"
      ? // Keeps the empty row, so that a new score never gets this id. Phones remember the ids they reported.
        db.prepare("UPDATE scores SET name = '', score = 0, level = 0, created_at = 0, status = 3 WHERE id = ? AND status != 3").run(id)
      : db.prepare("UPDATE scores SET status = 2 WHERE id = ? AND status != 3").run(id);
  if (!changes) {
    console.error(`There is no score ${id}.`);
    process.exit(1);
  }
  db.prepare("DELETE FROM reports WHERE score_id = ?").run(id);
  console.log(command === "remove" ? `Score ${id} is erased.` : `Score ${id} is on the list and stays there.`);
}
