import Link from "next/link";
import { checkCv, isOutdated, MAX_PAGES } from "@/lib/cvCheck";
import type { Job } from "@/lib/types";

/** The check of a tailored CV before it is sent: length, blanks, figures and the offer's keywords. */
export function CvCheckBox({ job, cvText, cvHash, skills }: { job: Job; cvText?: string; cvHash?: string; skills: string[] }) {
  const c = checkCv(job, { cvText, skills });
  if (!c) return null;
  const { present, addable, missing } = c.keywords;
  const total = present.length + addable.length + missing.length;
  const rows: { ok: boolean; text: React.ReactNode }[] = [
    { ok: c.pages <= MAX_PAGES, text: c.pages <= MAX_PAGES ? `Długość w porządku (około ${c.pages.toLocaleString("pl-PL")} str.)` : `Około ${c.pages.toLocaleString("pl-PL")} strony, skróć do ${MAX_PAGES}` },
    { ok: !c.blanks, text: c.blanks ? `Pola „[do uzupełnienia]” w dokumentach: ${c.blanks}` : "Nic nie zostało do uzupełnienia" },
  ];
  if (isOutdated(job.documents?.cv, cvHash)) rows.unshift({ ok: false, text: "Powstało z Twojej starej wersji CV: odśwież je przed wysłaniem" });
  if (cvText) {
    rows.push(
      { ok: !c.lostContact.length, text: c.lostContact.length ? `Brakuje: ${c.lostContact.join(", ")}` : "Dane kontaktowe są" },
      {
        ok: !c.newFigures.length,
        text: c.newFigures.length ? (
          <>
            Liczby, których nie ma w Twoim CV:{" "}
            {c.newFigures.map((f, i) => (
              <span key={f.figure} title={f.line}>
                {i > 0 && ", "}
                <b>{f.figure}</b>
              </span>
            ))}
          </>
        ) : (
          "Każda liczba jest też w Twoim CV"
        ),
      },
    );
  }
  return (
    <div className="cv-check">
      <div className="cv-check-head">
        <h4>Kontrola przed wysłaniem</h4>
        {cvText && (
          <Link className="small" href={`/compare?id=${job.id}`}>
            Porównaj z Twoim CV
          </Link>
        )}
      </div>
      <ul className="pc">
        {rows.map((r, i) => (
          <li key={i} className={r.ok ? "pro" : "flag"}>
            {r.text}
          </li>
        ))}
      </ul>
      {total > 0 && (
        <>
          <p className="small">
            Słowa z ogłoszenia: <b>{present.length}</b> z {total} jest w tym CV.
          </p>
          <div className="chips">
            {present.map((k) => (
              <span key={k} className="chip hit">
                ✓ {k}
              </span>
            ))}
            {addable.map((k) => (
              <span key={k} className="chip add" title="Jest w Twoim CV albo umiejętnościach, więc można dodać">
                + {k}
              </span>
            ))}
            {missing.map((k) => (
              <span key={k} className="chip" title="Nie widać w Twoim CV: nie dopisuj, przygotuj odpowiedź na rozmowę">
                {k}
              </span>
            ))}
          </div>
          {addable.length > 0 && <p className="muted small">Oznaczone + masz w swoim CV, więc możesz je dodać. Pozostałych nie dopisuj, jeśli to prawdziwy brak.</p>}
        </>
      )}
    </div>
  );
}
