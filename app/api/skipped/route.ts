import { restoreSkipped } from "@/lib/server/ingest";
import { handle } from "@/lib/server/route";
import { readSkipped } from "@/lib/server/store";

/** Offers the last scans found but the profile's filters turned away. */
export async function GET() {
  return handle(async () => ({ skipped: readSkipped() }));
}

/** { keys } – puts them on the board after all. */
export async function POST(req: Request) {
  return handle(async () => {
    const { keys } = (await req.json()) as { keys: string[] };
    const added = await restoreSkipped(keys);
    return { added: added.length };
  });
}
