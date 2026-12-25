import { todos } from "@/lib/jobs";
import { addOffer } from "@/lib/server/addOffer";
import { patchJobs, type JobPatch } from "@/lib/server/jobOps";
import { fromBoard, handle } from "@/lib/server/route";
import { readDb, readProfile } from "@/lib/server/store";
import type { BoardData } from "@/lib/view";

export async function GET() {
  return handle(async (): Promise<BoardData> => {
    const db = readDb();
    const profile = readProfile();
    const jobs = Object.values(db.jobs).map(({ description: _d, ...j }) => j);
    return {
      version: db.version,
      now: new Date().toISOString(),
      jobs,
      lastScan: db.scans.at(-1),
      morning: db.morning,
      todos: todos(jobs, profile.cv?.hash, Date.now(), db.companies),
      companies: db.companies ?? {},
      mailCheckedAt: db.mailCheckedAt,
      learningPlan: db.learningPlan,
      profile: {
        skills: profile.skills,
        keywords: profile.keywords,
        onboarding: profile.onboarding,
        pay: profile.pay,
        targetCompanies: profile.targetCompanies,
        weeklyGoal: profile.weeklyGoal,
        cvFileName: profile.cv?.fileName,
        cvHash: profile.cv?.hash,
        // Lets the cards highlight the skills found in the CV.
        cvText: profile.cv?.text,
      },
    };
  });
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
