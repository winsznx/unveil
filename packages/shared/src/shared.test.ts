import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { anchorMemo, parseAnchorMemo } from "./anchor.ts";
import { CanonicalError, canonicalBytes, parseStrictJson } from "./canonical.ts";
import { DOMAINS, H, Hjson } from "./digest.ts";
import { isQorAddress } from "./schemas.ts";

const jsonValue = fc.letrec((tie) => ({
  value: fc.oneof({ depthSize: "small" }, fc.string(), fc.boolean(), fc.constant(null), fc.integer(), fc.array(tie("value"), { maxLength: 4 }), fc.dictionary(fc.string().filter((k) => !["__proto__", "constructor", "prototype"].includes(k)), tie("value"), { maxKeys: 4 })),
})).value;

function shuffleKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(shuffleKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, shuffleKeys(x)]));
  return v;
}

describe("canonical records", () => {
  it("digest ignores object key order", () => {
    fc.assert(fc.property(jsonValue, (v) => Hjson(DOMAINS.version, v) === Hjson(DOMAINS.version, shuffleKeys(v))));
  });

  it("digest changes when an array is reordered or a value changes", () => {
    expect(Hjson(DOMAINS.version, { a: [1, 2] })).not.toBe(Hjson(DOMAINS.version, { a: [2, 1] }));
    expect(Hjson(DOMAINS.version, { a: "x" })).not.toBe(Hjson(DOMAINS.version, { a: "y" }));
  });

  it("domain separation gives different digests for the same bytes", () => {
    const b = new Uint8Array([1, 2, 3]);
    expect(H(DOMAINS.file, b)).not.toBe(H(DOMAINS.envelope, b));
  });

  it("rejects duplicate keys, floats, unsafe integers and prototype keys", () => {
    expect(() => parseStrictJson('{"a":1,"a":2}', 1000)).toThrow(CanonicalError);
    expect(() => parseStrictJson('{"a":{"b":1,"b":1}}', 1000)).toThrow(CanonicalError);
    expect(() => parseStrictJson('{"a":1.5}', 1000)).toThrow(CanonicalError);
    expect(() => parseStrictJson('{"a":9007199254740993}', 1000)).toThrow(CanonicalError);
    expect(() => parseStrictJson('{"__proto__":{"x":1}}', 1000)).toThrow(CanonicalError);
    expect(() => parseStrictJson("x".repeat(2000), 1000)).toThrow(CanonicalError);
    expect(() => canonicalBytes({ a: undefined })).toThrow(CanonicalError);
    expect(parseStrictJson('{"a":"b,\\"a\\":1"}', 1000)).toEqual({ a: 'b,"a":1' });
  });

  it("matches RFC 8785 ordering for a known vector", () => {
    const text = new TextDecoder().decode(canonicalBytes({ b: 1, a: [true, null, "é"], c: { z: 0, y: -1 } }));
    expect(text).toBe('{"a":[true,null,"é"],"b":1,"c":{"y":-1,"z":0}}');
  });
});

describe("anchor memos and addresses", () => {
  it("round-trips and rejects anything else", () => {
    const d = "a".repeat(64);
    expect(parseAnchorMemo(anchorMemo("acknowledgement", d))).toEqual({ code: "ack", digest: d });
    expect(parseAnchorMemo(`unveil:v1:ack:${d}x`)).toBeUndefined();
    expect(parseAnchorMemo(`unveil:v2:ack:${d}`)).toBeUndefined();
  });

  it("accepts only lowercase 20-byte qor addresses", () => {
    expect(isQorAddress("qor1y5z2g8ua5x2xk53nt8v458lfdk3w9z676g9nsn")).toBe(true);
    expect(isQorAddress("QOR1Y5Z2G8UA5X2XK53NT8V458LFDK3W9Z676G9NSN")).toBe(false);
    expect(isQorAddress("cosmos1y5z2g8ua5x2xk53nt8v458lfdk3w9z676g9nsn")).toBe(false);
  });
});
