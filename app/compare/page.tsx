import type { Metadata } from "next";
import Link from "next/link";
import { figuresOf, linesOf, newWording } from "@/lib/cvCheck";
import { isConsent, parseMarkdown, type Inline } from "@/lib/markdown";
import { jobIn, readDb, readProfile } from "@/lib/server/store";

export const metadata: Metadata = { title: "Porównanie CV" };

const text = (c: Inline[]) => c.map((i) => i.text).join("");

/** The tailored CV beside the user's own, with the figures and wording that the own one does not have marked. */
export default async function ComparePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const job = id ? jobIn(readDb(), id) : undefined;
  const md = job?.documents?.cv?.markdown;
  const own = readProfile().cv?.text;
  if (!job || !md || !own) {
    return (
      <div className="page">
        <p>{own ? "Ta oferta nie ma jeszcze dopasowanego CV." : "Nie ma z czym porównać: wgraj swoje CV w Ustawieniach."}</p>
        <Link href={job ? `/?job=${job.id}` : "/"}>Wróć</Link>
      </div>
    );
  }
  const blocks = parseMarkdown(md);
  const known = new Set(figuresOf(own));
  const fresh = newWording(md, own);
  const unknown = (line: string) => figuresOf(line).some((f) => !known.has(f));
  const line = (content: Inline[]) => {
    const t = text(content);
    if (isConsent(content)) return <span className="muted small">{t}</span>;
    return (
      <>
        <span className={unknown(t) ? "mark-figure" : fresh?.has(t) ? "mark-wording" : undefined}>{t}</span>
        {unknown(t) && <small className="mark-note"> liczba spoza Twojego CV</small>}
      </>
    );
  };
  const figures = linesOf(blocks).filter(unknown).length;
  return (
    <div className="compare">
      <header>
        <div>
          <h1>Porównanie CV</h1>
          <p className="muted">
            {job.title} · {job.company}
          </p>
        </div>
        <Link className="btn" href={`/?job=${job.id}`}>
          Wróć do oferty
        </Link>
      </header>
      <p>
        {figures ? `Wiersze z liczbą, której nie ma w Twoim CV: ${figures}. ` : "Każda liczba jest też w Twoim CV. "}
        {fresh ? (fresh.size ? `Wiersze sformułowane inaczej niż w Twoim CV: ${fresh.size}. Sprawdź, czy są prawdziwe.` : "Sformułowania są bliskie Twojemu CV.") : "CV są w różnych językach, więc porównane są tylko liczby."}
      </p>
      <div className="compare-cols">
        <section className="panel">
          <h2>Dopasowane do oferty</h2>
          {blocks.map((b, k) =>
            b.type === "rule" ? (
              <hr key={k} />
            ) : b.type === "list" ? (
              <ul key={k}>
                {b.items.map((i, n) => (
                  <li key={n}>{line(i)}</li>
                ))}
              </ul>
            ) : b.type === "heading" ? (
              <h3 key={k}>{text(b.content)}</h3>
            ) : (
              <p key={k}>{line(b.content)}</p>
            ),
          )}
        </section>
        <section className="panel">
          <h2>Twoje CV</h2>
          <div className="compare-own">{own}</div>
        </section>
      </div>
    </div>
  );
}
