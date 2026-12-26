const WINDOW = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

/** Fixed one-minute window per caller, held in memory: enough for a single container. */
export function tooMany(request: Request, bucket: string, limit: number): boolean {
  // The proxy in front of the app adds the caller's address at the end.
  const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
  const key = `${bucket}:${ip}`;
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW });
    return false;
  }
  return ++entry.count > limit;
}
