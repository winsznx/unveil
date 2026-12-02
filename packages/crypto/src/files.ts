import { ALLOWED_MIME, LIMITS, type AllowedMime } from "@unveil/shared";
import { unzipSync } from "fflate";

export class FileRejectedError extends Error {
  constructor(
    readonly code: "TOO_LARGE" | "TOTAL_TOO_LARGE" | "TOO_MANY" | "UNSUPPORTED_TYPE" | "MALFORMED" | "MACRO_OR_ACTIVE_CONTENT" | "EMPTY",
    message: string,
  ) {
    super(message);
    this.name = "FileRejectedError";
  }
}

const starts = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v);

function looksLikeText(b: Uint8Array): boolean {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, Math.min(b.length, 65536)));
    return !/[\u0000-\u0008\u000E-\u001F]/.test(text) && !/^\s*<(!doctype|html|svg|script|\?xml)/i.test(text);
  } catch {
    return false;
  }
}

function inspectDocx(bytes: Uint8Array): void {
  let entries: Record<string, Uint8Array>;
  try {
    let budget = 200 * 1024 * 1024;
    entries = unzipSync(bytes, {
      filter: (f) => {
        if (f.name.includes("..") || f.name.startsWith("/")) throw new FileRejectedError("MALFORMED", "unsafe path in DOCX");
        budget -= f.originalSize;
        if (budget < 0) throw new FileRejectedError("MALFORMED", "DOCX expands beyond the safe size");
        return f.name === "[Content_Types].xml";
      },
    });
  } catch (err) {
    if (err instanceof FileRejectedError) throw err;
    throw new FileRejectedError("MALFORMED", "DOCX is not a valid archive");
  }
  const types = entries["[Content_Types].xml"];
  if (!types) throw new FileRejectedError("MALFORMED", "DOCX has no content types");
  const xml = new TextDecoder().decode(types);
  if (!xml.includes("wordprocessingml.document.main+xml")) throw new FileRejectedError("UNSUPPORTED_TYPE", "not a Word document");
  if (/macroEnabled|vbaProject|activeX/i.test(xml)) throw new FileRejectedError("MACRO_OR_ACTIVE_CONTENT", "macro-enabled documents are not accepted");
}

/** Type is decided from content, never from the extension alone. */
export function detectMime(name: string, bytes: Uint8Array): AllowedMime {
  const lower = name.toLowerCase();
  if (starts(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(bytes, [0x50, 0x4b, 0x03, 0x04]) && lower.endsWith(".docx")) {
    inspectDocx(bytes);
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (looksLikeText(bytes)) {
    if (lower.endsWith(".csv")) return "text/csv";
    if (lower.endsWith(".txt") || lower.endsWith(".md")) return "text/plain";
  }
  throw new FileRejectedError("UNSUPPORTED_TYPE", `${name} is not a supported PDF, PNG, JPEG, TXT, CSV or DOCX file`);
}

export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "_")
    .replace(/^\.+/, "")
    .trim();
  const limited = cleaned.slice(-LIMITS.maxFileNameLength);
  return limited.length > 0 ? limited : "file";
}

export interface InspectedFile {
  name: string;
  mime: AllowedMime;
  bytes: Uint8Array;
}

export function inspectFiles(files: { name: string; bytes: Uint8Array }[]): InspectedFile[] {
  if (files.length > LIMITS.maxFiles) throw new FileRejectedError("TOO_MANY", `at most ${LIMITS.maxFiles} files`);
  let total = 0;
  return files.map((f) => {
    if (f.bytes.length === 0) throw new FileRejectedError("EMPTY", `${f.name} is empty`);
    if (f.bytes.length > LIMITS.maxFileBytes) throw new FileRejectedError("TOO_LARGE", `${f.name} is larger than 20 MiB`);
    total += f.bytes.length;
    if (total > LIMITS.maxRawBytes) throw new FileRejectedError("TOTAL_TOO_LARGE", "attachments exceed 40 MiB in total");
    const mime = detectMime(f.name, f.bytes);
    if (!(ALLOWED_MIME as readonly string[]).includes(mime)) throw new FileRejectedError("UNSUPPORTED_TYPE", f.name);
    return { name: safeFileName(f.name), mime, bytes: f.bytes };
  });
}
