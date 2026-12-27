import { addOffer } from "@/lib/server/addOffer";
import { boardData } from "@/lib/server/board";
import { patchJobs, type JobPatch } from "@/lib/server/jobOps";
import { fromBoard, handle } from "@/lib/server/route";

/** ?known=<tag> – the snapshot the board already has. */
export async function GET(req: Request) {
  return handle(async () => boardData(new URL(req.url).searchParams.get("known")));
}

/** { url } or { url?, offer } – adds an offer the user found. It may fetch the link, so only the board may ask. */
export async function POST(req: Request) {
  if (!fromBoard(req)) return Response.json({ error: "Tylko z tablicy Tropiciela." }, { status: 403 });
  return handle(async () => addOffer((await req.json()) as Parameters<typeof addOffer>[0]));
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const { ids, patch } = (await req.json()) as { ids: string[]; patch: JobPatch };
    return { jobs: await patchJobs(ids, patch) };
  });
}
