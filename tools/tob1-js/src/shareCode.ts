// TOB1 share codes: "TOB1:" + base64url (no padding) of
//   [length of the JSON, uint32 big-endian][the UTF-8 JSON as a zlib stream, level 9].
// Spec: TorchOfBuilding's share-code-format.md and build-format.md §1.
// decode() never throws; encode() throws only for input JSON.stringify itself refuses.
import { Unzlib, zlibSync } from "fflate";
import type { Build } from "./types.js";

/** The tag every TOB1 code starts with. */
export const TAG = "TOB1:";

/** Largest build JSON accepted, in bytes (16 MiB). Checked before and during inflation. */
export const MAX_JSON_BYTES = 16 * 1024 * 1024;

/**
 * Top-level fields of a build. TorchOfBuilding refuses a code whose object has none of them
 * (build-format.md §1). Use `decode(code, { requireBuildField: true })` to apply that check.
 */
export const BUILD_FIELDS = [
  "skills",
  "items",
  "inventory",
  "equipped",
  "traits",
  "hero",
  "talents",
  "pactspirits",
  "slates",
  "hero_memories",
  "config",
  "character_level",
  "follower",
  "loadouts",
] as const;

/** Why a code was refused. */
export type DecodeError =
  /** Does not start with `TOB1:` (after whitespace is removed). */
  | "not-tob1"
  /** Not base64url text, or a length no base64 encoder writes. */
  | "bad-base64"
  /** Fewer than 5 bytes: no room for the length and a zlib stream. */
  | "too-short"
  /** The declared length, or the inflated JSON, is over the size limit. */
  | "too-large"
  /** Not a complete zlib stream. */
  | "bad-zlib"
  /** Not UTF-8 JSON. */
  | "bad-json"
  /** JSON, but not an object (array, string, number, null...). */
  | "not-object"
  /** An object without any build field; only with `requireBuildField`. */
  | "not-a-build";

export type DecodeResult<T = Build> =
  | {
      ok: true;
      build: T;
      /** The length the code declares. Only a hint: it may differ from `jsonBytes`. */
      declaredLength: number;
      /** The real length of the inflated JSON, in bytes. */
      jsonBytes: number;
    }
  | { ok: false; error: DecodeError };

export interface DecodeOptions {
  /** Refuse an object that has none of `BUILD_FIELDS`, like TorchOfBuilding's newer versions. Default false. */
  requireBuildField?: boolean;
  /** Size limit in bytes for the JSON. Default and maximum: `MAX_JSON_BYTES`. */
  maxBytes?: number;
}

/** True when `text` looks like a TOB1 code (it starts with the tag, whitespace ignored). It does not decode it. */
export const isShareCode = (text: string): boolean =>
  typeof text === "string" && text.replace(/\s+/g, "").startsWith(TAG);

/** True when `value` is an object with at least one of `BUILD_FIELDS`. */
export const hasBuildField = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  BUILD_FIELDS.some((f) => Object.prototype.hasOwnProperty.call(value, f));

// The URL-safe alphabet; the standard one (+ /) and trailing "=" padding are accepted too, as the spec's sample
// decoders do.
const B64URL = /^[A-Za-z0-9_+/-]*$/;
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  t[43] = 62; // +
  t[47] = 63; // /
  return t;
})();

// Our own base64url so the lib needs neither atob/btoa nor Buffer.
const fromB64Url = (text: string): Uint8Array | undefined => {
  const s = text.replace(/={1,2}$/, "");
  // 4n+1 characters cannot come from a base64 encoder.
  if (!B64URL.test(s) || s.length % 4 === 1) return undefined;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let bits = 0;
  let acc = 0;
  let o = 0;
  for (let i = 0; i < s.length; i++) {
    acc = (acc << 6) | B64_INDEX[s.charCodeAt(i)]!;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
};

const toB64Url = (bytes: Uint8Array): string => {
  let s = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    s += B64[n >> 18]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    s += B64[n >> 18]! + B64[(n >> 12) & 63]!;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    s += B64[n >> 18]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]!;
  }
  return s;
};

const adler32 = (data: Uint8Array): number => {
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; ) {
    const end = Math.min(i + 5552, data.length);
    for (; i < end; i++) {
      a += data[i]!;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
};

// fflate does not check the zlib stream's Adler-32, which zlib (and so TorchOfBuilding) does. The checksum sits
// right after the deflate data, and trailing bytes may follow it, so look for it after the 2-byte header.
const hasChecksum = (data: Uint8Array, out: Uint8Array): boolean => {
  const sum = adler32(out);
  const b0 = sum >>> 24;
  const b1 = (sum >>> 16) & 0xff;
  const b2 = (sum >>> 8) & 0xff;
  const b3 = sum & 0xff;
  for (let i = data.length - 4; i >= 2; i--)
    if (data[i] === b0 && data[i + 1] === b1 && data[i + 2] === b2 && data[i + 3] === b3) return true;
  return false;
};

// Inflate in small steps and stop as soon as the output passes `max`: a zlib bomb (a few KB that inflate to
// gigabytes) stops one step after the limit. Like TorchOfBuilding (Qt's qUncompress), the declared length is
// only a size hint, and bytes after the end of the zlib stream are ignored.
const inflateBounded = (
  data: Uint8Array,
  hint: number,
  max: number,
): Uint8Array | "too-large" | "bad-zlib" => {
  let out = new Uint8Array(Math.min(Math.max(hint, 1024), max));
  let len = 0;
  let over = false;
  let ended = false;
  const z = new Unzlib((chunk, final) => {
    if (len + chunk.length > max) {
      over = true;
      return;
    }
    if (len + chunk.length > out.length) {
      const bigger = new Uint8Array(Math.min(max, Math.max(out.length * 2, len + chunk.length)));
      bigger.set(out.subarray(0, len));
      out = bigger;
    }
    out.set(chunk, len);
    len += chunk.length;
    if (final) ended = true;
  });
  try {
    const STEP = 1024;
    for (let i = 0; i < data.length && !over && !ended; i += STEP) {
      const end = Math.min(i + STEP, data.length);
      z.push(data.subarray(i, end), end === data.length);
    }
    if (data.length === 0) z.push(new Uint8Array(0), true);
  } catch {
    // fflate may complain about input after the stream end; the stream itself was complete.
    if (over) return "too-large";
    if (!ended) return "bad-zlib";
  }
  if (over) return "too-large";
  if (!ended) return "bad-zlib";
  const result = out.subarray(0, len);
  return hasChecksum(data, result) ? result : "bad-zlib";
};

/**
 * Decode a TOB1 share code into the build object it holds. Never throws.
 *
 * Permissive like TorchOfBuilding: whitespace anywhere is dropped, the declared length is only a hint, and bytes
 * after the zlib stream are ignored. Safe: the declared length and the inflated size are both capped, and the
 * result is always a plain JSON object.
 */
export function decode<T = Build>(code: string, options: DecodeOptions = {}): DecodeResult<T> {
  if (typeof code !== "string") return { ok: false, error: "not-tob1" };
  const max = Math.min(options.maxBytes ?? MAX_JSON_BYTES, MAX_JSON_BYTES);
  const compact = code.replace(/\s+/g, "");
  if (!compact.startsWith(TAG)) return { ok: false, error: "not-tob1" };
  const raw = fromB64Url(compact.slice(TAG.length));
  if (raw === undefined) return { ok: false, error: "bad-base64" };
  if (raw.length < 5) return { ok: false, error: "too-short" };
  const declaredLength = new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getUint32(0, false);
  if (declaredLength > max) return { ok: false, error: "too-large" };
  const text = inflateBounded(raw.subarray(4), declaredLength, max);
  if (text === "too-large" || text === "bad-zlib") return { ok: false, error: text };
  let build: unknown;
  try {
    build = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(text));
  } catch {
    return { ok: false, error: "bad-json" };
  }
  if (typeof build !== "object" || build === null || Array.isArray(build))
    return { ok: false, error: "not-object" };
  if (options.requireBuildField === true && !hasBuildField(build))
    return { ok: false, error: "not-a-build" };
  return { ok: true, build: build as T, declaredLength, jsonBytes: text.length };
}

/**
 * Encode a build object as a TOB1 share code (compact JSON, zlib level 9).
 *
 * Two correct encoders can write different codes for the same build (zlib implementations differ), so compare
 * decoded objects, never code strings. Throws a TypeError if `build` is not a plain object, and whatever
 * JSON.stringify throws (cycles, BigInt).
 */
export function encode(build: object): string {
  if (typeof build !== "object" || build === null || Array.isArray(build))
    throw new TypeError("TOB1: a build must be a JSON object");
  const text = new TextEncoder().encode(JSON.stringify(build));
  const packed = zlibSync(text, { level: 9 });
  const raw = new Uint8Array(4 + packed.length);
  new DataView(raw.buffer).setUint32(0, text.length, false);
  raw.set(packed, 4);
  return TAG + toB64Url(raw);
}
