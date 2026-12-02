import canonicalize from "canonicalize";
import { fromUtf8, utf8 } from "./bytes.ts";

export class CanonicalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CanonicalError";
  }
}

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function assertJsonSafe(value: unknown, depth: number): void {
  if (depth > 32) throw new CanonicalError("nesting too deep");
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    if (typeof value === "string" && /[\uD800-\uDFFF]/.test(value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ""))) {
      throw new CanonicalError("unpaired surrogate");
    }
    return;
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new CanonicalError("only safe integers are allowed");
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) assertJsonSafe(v, depth + 1);
    return;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) throw new CanonicalError(`forbidden property ${k}`);
      if (v === undefined) throw new CanonicalError(`undefined value at ${k}`);
      assertJsonSafe(v, depth + 1);
    }
    return;
  }
  throw new CanonicalError(`unsupported JSON value of type ${typeof value}`);
}

/** RFC 8785 canonical bytes. Signed records are always produced and verified through this. */
export function canonicalBytes(value: unknown): Uint8Array {
  assertJsonSafe(value, 0);
  const text = canonicalize(value);
  if (text === undefined) throw new CanonicalError("value cannot be canonicalized");
  return utf8(text);
}

export function canonicalText(value: unknown): string {
  return fromUtf8(canonicalBytes(value));
}

/**
 * JSON.parse silently keeps the last of duplicate keys, which would let two
 * parties read different meanings from one signed document. This scanner
 * rejects duplicates before parsing.
 */
function assertNoDuplicateKeys(text: string): void {
  const stack: Set<string>[] = [];
  const kinds: ("o" | "a")[] = [];
  let i = 0;
  let expectKey = false;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      if (j >= text.length) throw new CanonicalError("unterminated string");
      if (expectKey && kinds[kinds.length - 1] === "o") {
        const key = JSON.parse(text.slice(i, j + 1)) as string;
        const set = stack[stack.length - 1] as Set<string>;
        if (set.has(key)) throw new CanonicalError(`duplicate key ${key}`);
        set.add(key);
        expectKey = false;
      }
      i = j + 1;
      continue;
    }
    if (c === "{") {
      stack.push(new Set());
      kinds.push("o");
      expectKey = true;
    } else if (c === "[") {
      stack.push(new Set());
      kinds.push("a");
    } else if (c === "}" || c === "]") {
      stack.pop();
      kinds.pop();
    } else if (c === ",") {
      expectKey = kinds[kinds.length - 1] === "o";
    }
    i++;
  }
}

export function parseStrictJson(input: string | Uint8Array, maxBytes: number): unknown {
  const text = typeof input === "string" ? input : fromUtf8(input);
  if (utf8(text).length > maxBytes) throw new CanonicalError("document too large");
  assertNoDuplicateKeys(text);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new CanonicalError("malformed JSON");
  }
  assertJsonSafe(value, 0);
  return value;
}
