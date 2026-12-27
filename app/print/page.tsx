import type { Metadata } from "next";
import { Markdown } from "@/components/Markdown";
import { isCompact } from "@/lib/cvCheck";
import { docTitle } from "@/lib/docName";
import { jobIn, readDb } from "@/lib/server/store";
import { DOC_KINDS, type DocKind } from "@/lib/types";
import { PrintBar } from "./PrintBar";

type Search = Promise<{ id?: string; doc?: string; sent?: string }>;

function load(id?: string, doc?: string, sent?: string) {
  const kind = DOC_KINDS.includes(doc as DocKind) ? (doc as DocKind) : "cv";
  const job = id ? jobIn(readDb(), id) : undefined;
  return { job, kind, md: (sent ? job?.sent?.documents : job?.documents)?.[kind]?.markdown };
}

// The title becomes the PDF's default file name in the print dialog.
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { id, doc } = await searchParams;
  const { job, kind } = load(id, doc);
  return { title: job ? docTitle(job, kind) : "Dokument" };
}

/** A4 view of a tailored CV / cover letter / interview preparation: print it or save it as PDF from the browser. */
export default async function PrintPage({ searchParams }: { searchParams: Search }) {
  const { id, doc, sent } = await searchParams;
  const { job, kind, md } = load(id, doc, sent);
  return (
    <div className="print-page">
      <PrintBar back={job ? `/?job=${job.id}` : "/"} />
      {md ? <Markdown source={md} className={`sheet doc-${kind === "cv" ? "cv" : "letter"}${kind === "cv" && isCompact(md) ? " compact" : ""}`} /> : <p className="sheet">Ta oferta nie ma jeszcze takiego dokumentu.</p>}
    </div>
  );
}
