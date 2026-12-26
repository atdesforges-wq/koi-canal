import { callerOf } from "@/lib/caller";
import { reportScore } from "@/lib/db";
import { tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Reports the name on a score. The answer is the same whether or not the score still exists. */
export async function POST(request: Request) {
  if (tooMany(request, "reports", 10)) {
    return Response.json({ error: "Too many reports sent. Wait a minute." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = body?.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) {
    return Response.json({ error: "The report is not valid." }, { status: 400 });
  }
  reportScore(id, callerOf(request.headers), Date.now());
  return Response.json({ ok: true });
}
