import { handle } from "@/lib/server/route";
import { updateProfile } from "@/lib/server/store";

/** { names } – the user has just looked at these companies' career pages. */
export async function POST(req: Request) {
  return handle(async () => {
    const { names } = (await req.json()) as { names: string[] };
    const now = new Date().toISOString();
    const p = await updateProfile((p) => {
      p.targetCompanies = (p.targetCompanies ?? []).map((t) => (names.includes(t.name) ? { ...t, checkedAt: now } : t));
    });
    return { targetCompanies: p.targetCompanies };
  });
}
