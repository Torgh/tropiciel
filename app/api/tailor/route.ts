import { fromBoard, handle } from "@/lib/server/route";
import { startTailoring, tailorStates } from "@/lib/server/tailor";

/** How the packages being prepared are doing, by offer id. */
export async function GET() {
  return handle(async () => ({ states: tailorStates() }));
}

/** { ids } – Claude prepares the packages in the background. It uses the user's Claude limit, so only the board may ask. */
export async function POST(req: Request) {
  if (!fromBoard(req)) return Response.json({ error: "Tylko z tablicy Tropiciela." }, { status: 403 });
  return handle(async () => {
    const { ids } = (await req.json()) as { ids?: unknown };
    if (!Array.isArray(ids) || !ids.every((x) => typeof x === "string")) throw new SyntaxError("Podaj ids.");
    return { states: startTailoring(ids) };
  });
}
