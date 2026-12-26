import { callerOf } from "./caller";

const WINDOW = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();
let sweepAt = 0;

/** Fixed one-minute window per caller, held in memory: enough for a single container. */
export function tooMany(request: Request, bucket: string, limit: number): boolean {
  const now = Date.now();
  // Forgets every caller soon after their minute is over.
  if (now >= sweepAt) {
    for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
    sweepAt = now + WINDOW;
  }
  const key = `${bucket}:${callerOf(request.headers)}`;
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW });
    return false;
  }
  return ++entry.count > limit;
}
