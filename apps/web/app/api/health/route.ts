import { ping } from "@/lib/db";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    ping();
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Health check failed", error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
