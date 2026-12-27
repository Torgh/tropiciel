import type { NextRequest } from "next/server";
import { nextStepIcs } from "@/lib/ics";
import { jobIn, readDb } from "@/lib/server/store";

/** ?id=&step= – one of the offer's planned steps (0 = the next one) as a calendar file. */
export async function GET(req: NextRequest) {
  const job = jobIn(readDb(), req.nextUrl.searchParams.get("id") ?? "");
  const ics = job && nextStepIcs(job, Date.now(), Number(req.nextUrl.searchParams.get("step")) || 0);
  if (!ics) return Response.json({ error: "Ta oferta nie ma następnego kroku z datą." }, { status: 404 });
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="tropiciel.ics"' } });
}
