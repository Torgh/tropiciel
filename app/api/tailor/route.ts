import { fromBoard, handle } from "@/lib/server/route";
import { restorePreviousCv, startRevision, startTailoring, tailorStates } from "@/lib/server/tailor";

/** How the packages being prepared are doing, by offer id. */
export async function GET() {
  return handle(async () => ({ states: tailorStates() }));
}

/** { ids } – Claude prepares the packages in the background; { id, instruction } – it changes a CV; { id, restore } – the version before. It uses the user's Claude limit, so only the board may ask. */
export async function POST(req: Request) {
  if (!fromBoard(req)) return Response.json({ error: "Tylko z tablicy Tropiciela." }, { status: 403 });
  return handle(async () => {
    const { ids, id, instruction, restore } = (await req.json()) as { ids?: unknown; id?: unknown; instruction?: unknown; restore?: unknown };
    if (typeof id === "string" && restore === true) {
      await restorePreviousCv(id);
      return { states: tailorStates() };
    }
    if (typeof id === "string" && typeof instruction === "string") return { states: startRevision(id, instruction) };
    if (!Array.isArray(ids) || !ids.every((x) => typeof x === "string")) throw new SyntaxError("Podaj ids.");
    return { states: startTailoring(ids) };
  });
}
