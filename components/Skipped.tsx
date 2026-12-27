"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ago } from "@/lib/format";
import { NEARBY, reasonGroup as group, TITLE_MISMATCH } from "@/lib/jobs";
import { formatSalary } from "@/lib/salary";
import { SOURCE_LABEL, WORK_MODE_LABEL, type SkippedOffer } from "@/lib/types";
import { api } from "./api";
import { TopNav } from "./Nav";

/** What the scan found but the filters turned away, by reason: to check the filters and rescue single offers. */
export function Skipped() {
  const [list, setList] = useState<SkippedOffer[]>();
  const [reason, setReason] = useState<string>();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string>();
  const [added, setAdded] = useState(0);

  useEffect(() => {
    api<{ skipped: SkippedOffer[] }>("/api/skipped")
      .then((r) => setList(r.skipped))
      .catch((e) => setError((e as Error).message));
  }, []);

  const groups = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of list ?? []) m.set(group(s.reason), (m.get(group(s.reason)) ?? 0) + 1);
    return [...m].sort((a, b) => Number(b[0] === NEARBY) - Number(a[0] === NEARBY) || Number(a[0] === TITLE_MISMATCH) - Number(b[0] === TITLE_MISMATCH) || b[1] - a[1]);
  }, [list]);
  const active = reason ?? groups[0]?.[0];
  const q = query.trim().toLowerCase();
  const shown = (list ?? []).filter((s) => (q ? `${s.offer.title} ${s.offer.company}`.toLowerCase().includes(q) : group(s.reason) === active));

  const restore = async (key: string) => {
    try {
      await api("/api/skipped", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: [key] }) });
      setList((l) => l?.filter((s) => s.key !== key));
      setAdded((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <TopNav active="inbox" />
      <div className="page wide">
        <div className="panel">
          <h1>Odfiltrowane przez skan</h1>
          <p className="hint">
            Oferty z ostatnich 30 dni, których nie przepuściły Twoje filtry. Jeśli w którejś grupie jest dużo dobrych ofert, zmień filtr w{" "}
            <Link href="/settings">Ustawieniach</Link>: następny skan sam doda te, które zaczną pasować.
          </p>
          {error && <p className="error">{error}</p>}
          {added > 0 && (
            <p className="ok">
              Dodano do Skrzynki: {added}. <Link href="/?tab=inbox">Otwórz Skrzynkę</Link>
            </p>
          )}
          {!list ? (
            !error && <p className="muted">Wczytuję…</p>
          ) : !list.length ? (
            <p className="muted">Pusto. Lista pojawi się po najbliższym skanie.</p>
          ) : (
            <>
              <div className="chips skipped-groups">
                {groups.map(([r, n]) => (
                  <button key={r} className={`btn small${!q && r === active ? " primary" : ""}`} aria-pressed={!q && r === active} onClick={() => (setReason(r), setQuery(""))}>
                    {r} ({n})
                  </button>
                ))}
                <input type="search" aria-label="Szukaj w odfiltrowanych" placeholder="Szukaj we wszystkich…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              {shown.map((s) => (
                <div key={s.key} className="task">
                  <div className="task-text">
                    <div className="task-title">
                      <a href={s.offer.url} target="_blank" rel="noreferrer">
                        {s.offer.title}
                      </a>
                    </div>
                    <div className="task-sub">
                      {[s.offer.company, s.offer.workMode && WORK_MODE_LABEL[s.offer.workMode], s.offer.location, s.offer.salaries?.[0] && formatSalary(s.offer.salaries[0]), SOURCE_LABEL[s.offer.source], ago(s.at)]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {s.reason !== TITLE_MISMATCH && <div className="task-sub">Powód: {s.reason}</div>}
                  </div>
                  <button className="btn" onClick={() => restore(s.key)}>
                    Dodaj mimo to
                  </button>
                </div>
              ))}
              {!shown.length && <p className="muted">Nic nie pasuje.</p>}
            </>
          )}
        </div>
      </div>
    </>
  );
}
