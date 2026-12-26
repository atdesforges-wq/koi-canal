import { TICKS_PER_SECOND, parseInputLog, replay } from "@koi/engine";
import { findRun, rankOf, saveScore, topScores } from "@/lib/db";
import { tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MAX_BODY = 1_000_000;
const CLOCK_SLACK_MS = 3000;

export function GET() {
  return Response.json({ scores: topScores() });
}

/**
 * Takes the steering from a finished game, never a score. The server plays the
 * game again from its own seed and records the score that comes out.
 */
export async function POST(request: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  if (tooMany(request, "scores", 10)) return fail(429, "Too many scores sent. Wait a minute.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return fail(413, "That game is too long.");

  let body: { runId?: unknown; name?: unknown; inputs?: unknown } | null;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return fail(413, "That game is too long.");
    body = JSON.parse(text);
  } catch {
    return fail(400, "The request was not valid JSON.");
  }

  const name = typeof body?.name === "string" ? cleanName(body.name) : "";
  if (!name) return fail(400, "Enter a name.");
  const inputs = parseInputLog(body?.inputs);
  if (!inputs || typeof body?.runId !== "string") return fail(400, "The game record is not valid.");

  const run = findRun(body.runId);
  if (!run) return fail(409, "This game was already saved, or it is more than a day old.");

  // A game can't have lasted longer than the time since it was started.
  const now = Date.now();
  const maxTicks = Math.ceil(((now - run.startedAt + CLOCK_SLACK_MS) / 1000) * TICKS_PER_SECOND);
  const result = replay(run.seed, inputs, maxTicks);
  if (!result) return fail(422, "The game record does not match a finished game.");

  const id = saveScore(body.runId, name, result.score, result.level, now);
  if (id === null) return fail(409, "This game was already saved.");
  return Response.json({ id, rank: rankOf(id), score: result.score, scores: topScores() }, { status: 201 });
}

function cleanName(raw: string): string {
  const visible = raw.normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim();
  return [...visible].slice(0, 12).join("").trim();
}
