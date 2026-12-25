"use client";

import Link from "next/link";
import { ago } from "@/lib/format";
import { sameCompany } from "@/lib/jobs";
import { STATUS_LABEL, type Job } from "@/lib/types";

/** Another application to this company: two at once look random, so better ask the recruiter who has the first one. */
export function SameCompany({ job, jobs }: { job: Job; jobs: Job[] }) {
  const others = sameCompany(jobs, job);
  if (!others.length) return null;
  const active = others[0].status !== "closed";
  return (
    <div className="stale-box ghost">
      <b>{active ? "Masz już aplikację w tej firmie:" : "Ta firma niedawno odmówiła:"}</b>{" "}
      {others.slice(0, 3).map((j, i) => (
        <span key={j.id}>
          {i > 0 && ", "}
          <Link href={`/?job=${j.id}`} target="_blank">
            {j.title}
          </Link> ({j.status === "closed" ? `odmowa ${ago(j.statusChangedAt)}` : STATUS_LABEL[j.status]})
        </span>
      ))}
      . {active ? "Zamiast drugiego formularza napisz do tej samej osoby i zapytaj o tę rolę." : "Aplikuj, jeśli to inna rola albo coś się zmieniło w Twoim CV."}
    </div>
  );
}
