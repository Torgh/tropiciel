"use client";

import Link from "next/link";
import { companyResearch } from "@/lib/jobs";
import { monthlyOnHand } from "@/lib/offers";
import { b2bEquivalent, paySettings } from "@/lib/pay";
import { formatSalary } from "@/lib/salary";
import { WORK_MODE_LABEL, type Job } from "@/lib/types";
import { useBoard } from "./api";
import { DecideBy } from "./DecideBy";
import { TopNav } from "./Nav";

const zl = (v: number) => `${Math.round(v).toLocaleString("pl-PL")} zł`;

/** The offers the user got, side by side: money in hand, terms, what is known about the company, the day to answer. */
export function OffersPage() {
  const { data, error, update } = useBoard();
  const offers = (data?.jobs ?? []).filter((j) => j.status === "offer").sort((a, b) => (a.decideBy ?? "9").localeCompare(b.decideBy ?? "9"));
  const pay = paySettings(data?.profile.pay);
  const net = new Map(offers.map((j) => [j.id, monthlyOnHand(j, pay)]));
  const best = Math.max(0, ...[...net.values()].map((v) => v ?? 0));
  const company = (j: Job) => companyResearch(data?.companies ?? {}, j.company);
  const list = (items: string[] | undefined) =>
    items?.length ? (
      <ul>
        {items.slice(0, 5).map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    ) : (
      "–"
    );

  const rows: { label: string; cell: (j: Job) => React.ReactNode }[] = [
    { label: "Odpowiedz do", cell: (j) => <DecideBy job={j} onUpdate={(patch) => update([j.id], patch)} /> },
    { label: "Propozycja (mies.)", cell: (j) => (j.offered ? `${zl(j.offered.monthly)} ${j.offered.contract === "b2b" ? "B2B netto" : "UoP brutto"}` : "nie wpisana, wpisz ją na karcie oferty") },
    {
      label: "Na rękę (mies.)",
      cell: (j) => {
        const v = net.get(j.id);
        if (v == null) return "–";
        return (
          <>
            <b>{zl(v)}</b>
            {offers.length > 1 && best > v && <span className="muted small"> ({zl(v - best)})</span>}
          </>
        );
      },
    },
    { label: "Równowartość na B2B", cell: (j) => (j.offered?.contract === "uop" ? `${zl(b2bEquivalent(j.offered.monthly, pay))} netto` : "–") },
    { label: "Widełki z ogłoszenia", cell: (j) => j.salaries.map(formatSalary).join(", ") || "–" },
    { label: "Miejsce", cell: (j) => [j.workMode && WORK_MODE_LABEL[j.workMode], j.location].filter(Boolean).join(", ") || "–" },
    { label: "Dopasowanie", cell: (j) => (j.fit ? `${j.fit.score}/100. ${j.fit.summary}` : "bez oceny") },
    { label: "Technologie", cell: (j) => j.skills.slice(0, 8).join(", ") || "–" },
    { label: "Opinie o firmie", cell: (j) => company(j)?.ratings.map((r) => `${r.site} ${r.score.toLocaleString("pl-PL")}/${r.outOf}`).join(", ") || "–" },
    { label: "Plusy firmy", cell: (j) => list(company(j)?.pros) },
    { label: "Minusy i ryzyka", cell: (j) => list([...(company(j)?.cons ?? []), ...(company(j)?.flags ?? [])]) },
    { label: "Notatki", cell: (j) => j.notes || "–" },
  ];

  return (
    <div className="app">
      <TopNav active="pipeline" />
      <div className="page wide">
        <h1>Porównanie ofert</h1>
        {error && <p className="error">{error}</p>}
        {!data ? (
          <p className="muted">Wczytuję…</p>
        ) : !offers.length ? (
          <p>Nie masz jeszcze oferty do porównania. Pojawi się tu, gdy przeniesiesz kartę do etapu Oferta.</p>
        ) : (
          <>
            <p className="muted small">„Na rękę” liczone według Twoich ustawień B2B i skali podatkowej na UoP, średnio w roku. Urlop, premie i benefity dopisz w notatkach.</p>
            <div className="panel table-wrap">
              <table className="offers-table">
                <thead>
                  <tr>
                    <td />
                    {offers.map((j) => (
                      <th key={j.id} scope="col">
                        <Link href={`/?job=${j.id}`}>{j.title}</Link>
                        <div className="muted small">{j.company}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      {offers.map((j) => (
                        <td key={j.id}>{r.cell(j)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
