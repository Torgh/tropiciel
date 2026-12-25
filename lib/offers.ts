import { b2bNet, uopNet, type B2bSettings } from "./pay";
import type { Job } from "./types";

/** What the company's proposal means in the pocket, per month. */
export function monthlyOnHand(job: Pick<Job, "offered">, pay: B2bSettings): number | undefined {
  if (!job.offered) return undefined;
  return job.offered.contract === "b2b" ? b2bNet(job.offered.monthly, pay).net : uopNet(job.offered.monthly).net;
}
