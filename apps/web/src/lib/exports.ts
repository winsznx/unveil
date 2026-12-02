import type { DisclosureDetail, VersionView } from "@unveil/client";
import type { OpenedPackage } from "@unveil/crypto";
import { zipPackage } from "@unveil/crypto";
import { canonicalBytes, type Receipt } from "@unveil/shared";
import { zipSync } from "fflate";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;

/** WinAnsi cannot encode every character; replace the rest so the PDF never fails to render. */
const safe = (s: string) => s.normalize("NFKC").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");

class Writer {
  page: PDFPage;
  y: number;
  pages: PDFPage[] = [];
  constructor(
    private doc: PDFDocument,
    private font: PDFFont,
    private bold: PDFFont,
    private mono: PDFFont,
  ) {
    this.page = this.newPage();
    this.y = A4[1] - MARGIN;
  }
  newPage() {
    const p = this.doc.addPage(A4);
    this.pages.push(p);
    this.page = p;
    this.y = A4[1] - MARGIN;
    return p;
  }
  text(s: string, opts: { size?: number; bold?: boolean; mono?: boolean; gap?: number; color?: [number, number, number] } = {}) {
    const size = opts.size ?? 10.5;
    const font = opts.mono ? this.mono : opts.bold ? this.bold : this.font;
    const width = A4[0] - MARGIN * 2;
    for (const para of safe(s).split("\n")) {
      const words = para.split(/(\s+)/);
      let line = "";
      const flush = () => {
        if (this.y < MARGIN + size) this.newPage();
        this.page.drawText(line, { x: MARGIN, y: this.y, size, font, color: rgb(...(opts.color ?? [0.08, 0.14, 0.18])) });
        this.y -= size * 1.45;
        line = "";
      };
      for (const w of words) {
        let candidate = line + w;
        if (font.widthOfTextAtSize(candidate, size) > width && line.trim()) {
          flush();
          candidate = w.trimStart();
        }
        while (font.widthOfTextAtSize(candidate, size) > width) {
          let cut = candidate.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(candidate.slice(0, cut), size) > width) cut--;
          line = candidate.slice(0, cut);
          flush();
          candidate = candidate.slice(cut);
        }
        line = candidate;
      }
      if (line.trim() || para === "") flush();
    }
    this.y -= opts.gap ?? 4;
  }
  heading(s: string) {
    this.y -= 6;
    this.text(s, { size: 13, bold: true, gap: 2 });
  }
}

export async function disclosurePdf(d: DisclosureDetail, v: VersionView, opened: OpenedPackage): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Confidential invention disclosure ${d.opaqueReference} version ${v.versionNo}`);
  doc.setProducer("Unveil");
  const w = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), await doc.embedFont(StandardFonts.Courier));
  const f = opened.manifest.form;
  const ack = v.acknowledgements.find((a) => a.state === "confirmed_current") ?? v.acknowledgements.find((a) => a.state === "confirmed_historic");
  w.text("Confidential invention disclosure", { size: 18, bold: true, gap: 6 });
  w.text("Derived human-readable copy; verify against the canonical disclosure package.", { size: 9, color: [0.58, 0.35, 0.06] });
  w.text(`Office: ${d.officeName} (test office, self-attested)\nReference: ${d.opaqueReference}    Version: ${v.versionNo}`, { size: 10 });
  w.heading(f.title);
  w.text(`Research stage: ${f.stage}`);
  w.heading("Summary");
  w.text(f.summary);
  w.heading("Technical description");
  w.text(f.details);
  if (f.applications) (w.heading("Applications"), w.text(f.applications));
  if (f.priorArt) (w.heading("Known prior art"), w.text(f.priorArt));
  if (f.references.length) (w.heading("References"), w.text(f.references.join("\n")));
  w.heading("Contributors");
  w.text("Listing a contributor is not a legal determination of inventorship.", { size: 9 });
  for (const c of f.contributors) w.text(`${c.name}${c.affiliation ? `, ${c.affiliation}` : ""}${c.email ? ` <${c.email}>` : ""}${c.contribution ? `\n  ${c.contribution}` : ""}`);
  w.heading("Funding");
  w.text(f.fundingStatus === "present" ? f.funding.map((x) => `${x.organisation}${x.grantId ? ` (${x.grantId})` : ""}${x.obligations ? `: ${x.obligations}` : ""}`).join("\n") : f.fundingStatus);
  w.heading("Public disclosure");
  w.text(f.publicDisclosures.length ? f.publicDisclosures.map((p) => `${p.date} ${p.kind}: ${p.venue}${p.notes ? `. ${p.notes}` : ""}`).join("\n") : f.publicDisclosureStatus);
  for (const [k, val] of Object.entries(f.otherFields)) w.text(`${k}: ${String(val)}`);
  w.heading("Attachments");
  for (const file of opened.manifest.files) w.text(`${file.name} (${file.mime}, ${file.size} bytes)\nSHA3 file digest ${file.sha3}`, { size: 9 });
  w.heading("Evidence");
  w.text(`Version digest ${v.versionDigest}\nEnvelope hash ${v.envelopeHash}\nSubmitted ${v.submittedAt} in transaction ${v.submission.anchor?.txHash ?? "pending"} at height ${v.submission.anchor?.height ?? "pending"}`, { size: 8.5, mono: true });
  w.text(ack ? `Acknowledged by ${ack.reviewerAddress} in transaction ${ack.anchor?.txHash} at height ${ack.anchor?.height} (${ack.state === "confirmed_current" ? "current" : "earlier version"})` : "This version has not been acknowledged.", { size: 8.5, mono: true });
  w.text("An acknowledgement confirms receipt of this exact version by an authorized reviewer. It is not patent filing, ownership, inventorship or approval of the invention. Diana testnet demonstration.", { size: 9 });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  w.pages.forEach((p, i) => p.drawText(`Page ${i + 1} of ${w.pages.length}    ${d.opaqueReference} v${v.versionNo}`, { x: MARGIN, y: 28, size: 8, font, color: rgb(0.32, 0.4, 0.46) }));
  return doc.save();
}

export function disclosureExport(d: DisclosureDetail, v: VersionView, opened: OpenedPackage, receipt: Receipt | null, pdf: Uint8Array): Uint8Array {
  const inner = zipPackage(opened.manifest, opened.files);
  const readme = [
    `Unveil disclosure export ${d.opaqueReference} version ${v.versionNo}`,
    "",
    "disclosure.zip  canonical package: manifest.json and files/<id>. Its manifest digest is the version digest.",
    "receipt.json    public evidence: signed statements and Diana transaction references.",
    "disclosure.pdf  derived human-readable copy. Not the canonical bytes.",
    "",
    "Verify: pnpm verify-receipt --receipt receipt.json --package disclosure.zip",
    "This export may contain confidential research. Store it securely.",
  ].join("\n");
  const entries: Record<string, Uint8Array> = { "disclosure.zip": inner, "disclosure.pdf": pdf, "README.txt": new TextEncoder().encode(readme) };
  if (receipt) entries["receipt.json"] = canonicalBytes(receipt);
  return zipSync(entries, { level: 6 });
}
