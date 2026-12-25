import { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { isConsent, parseMarkdown, type Inline } from "../markdown";

const FONT = "Calibri";

function runs(content: Inline[], size?: number) {
  return content.map((i) =>
    i.href
      ? new ExternalHyperlink({ link: i.href, children: [new TextRun({ text: i.text, style: "Hyperlink", font: FONT })] })
      : new TextRun({ text: i.text, bold: i.bold, italics: i.italic, font: FONT, size }),
  );
}

const HEADING = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 } as const;

/** A Word document from the Markdown subset in lib/markdown.ts, laid out like the PDF view (`compact`: tighter, for a long CV). */
export async function markdownToDocx(md: string, title: string, compact = false): Promise<Uint8Array> {
  const gap = compact ? { section: 140, heading: 40, paragraph: 50, item: 10 } : { section: 240, heading: 80, paragraph: 120, item: 40 };
  const children: Paragraph[] = [];
  for (const b of parseMarkdown(md)) {
    if (b.type === "heading") {
      children.push(
        new Paragraph({
          heading: HEADING[b.level],
          alignment: b.level === 1 ? AlignmentType.LEFT : undefined,
          spacing: { before: b.level === 1 ? 0 : gap.section, after: gap.heading },
          border: b.level === 2 ? { bottom: { style: BorderStyle.SINGLE, size: 4, color: "BBBBBB", space: 2 } } : undefined,
          children: runs(b.content),
        }),
      );
    } else if (b.type === "paragraph") {
      children.push(new Paragraph({ spacing: { after: gap.paragraph }, children: runs(b.content, isConsent(b.content) ? 15 : undefined) }));
    } else if (b.type === "list") {
      for (const item of b.items) children.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: gap.item }, children: runs(item) }));
    } else {
      children.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "BBBBBB", space: 4 } } }));
    }
  }
  const doc = new Document({
    title,
    creator: "Tropiciel",
    styles: { default: { document: { run: { font: FONT, size: compact ? 19 : 21 } } } },
    sections: [{ properties: { page: { margin: compact ? { top: 680, bottom: 680, left: 850, right: 850 } : { top: 900, bottom: 900, left: 1000, right: 1000 } } }, children }],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}
