import { randomInt, randomUUID } from "node:crypto";
import { RULES_VERSION } from "@koi/engine";
import { createRun } from "@/lib/db";
import { tooMany } from "@/lib/rate-limit";

/** Starts a ranked game: the server picks the seed, so nobody can practise one. */
export function POST(request: Request) {
  if (tooMany(request, "runs", 30)) {
    return Response.json({ error: "Too many games started. Wait a minute." }, { status: 429 });
  }
  const runId = randomUUID();
  const seed = randomInt(2 ** 32);
  createRun(runId, seed, Date.now());
  return Response.json({ runId, seed, rules: RULES_VERSION }, { status: 201 });
}
