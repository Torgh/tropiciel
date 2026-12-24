import type { NextRequest } from "next/server";
import { nextStepIcs } from "@/lib/ics";
import { readDb } from "@/lib/server/store";

/** ?id= – the offer's next step as a calendar file. */
export async function GET(req: NextRequest) {
  const job = readDb().jobs[req.nextUrl.searchParams.get("id") ?? ""];
  const ics = job && nextStepIcs(job);
  if (!ics) return Response.json({ error: "Ta oferta nie ma następnego kroku z datą." }, { status: 404 });
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="tropiciel.ics"' } });
}
