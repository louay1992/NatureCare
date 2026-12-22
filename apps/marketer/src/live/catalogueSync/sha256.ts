// A small synchronous SHA-256 for the catalogue sync's order hash (catalogue-delta spec §6.7): the server sends the first
// 16 hex characters of sha256(gkey,gkey,…), the client checks its own order against it. expo-crypto is asynchronous and
// absent under node, so the merge engine carries its own. Pure, erasable TypeScript (tests import it under node).
const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** The code point at `i` (a lone surrogate is U+FFFD, as TextEncoder, node and Postgres encode it) and its width. */
function codePoint(text: string, i: number): number {
  const c = text.charCodeAt(i);
  if (c < 0xd800 || c > 0xdfff) return c;
  if (c <= 0xdbff && i + 1 < text.length) {
    const d = text.charCodeAt(i + 1);
    if ((d & 0xfc00) === 0xdc00) return 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
  }
  return 0xfffd;
}
/** The UTF-8 length of a string (first pass), so its bytes go straight into one preallocated buffer (no array per byte:
 *  the order hash runs over ~190 KB). */
function utf8Length(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else {
      const p = codePoint(text, i);
      if (p > 0xffff) { n += 4; i++; } else n += 3;
    }
  }
  return n;
}
function encodeInto(text: string, out: Uint8Array): void {
  let j = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) { out[j++] = c; continue; }
    if (c < 0x800) { out[j++] = 0xc0 | (c >> 6); out[j++] = 0x80 | (c & 63); continue; }
    const p = codePoint(text, i);
    if (p > 0xffff) {
      i++;
      out[j++] = 0xf0 | (p >> 18); out[j++] = 0x80 | ((p >> 12) & 63); out[j++] = 0x80 | ((p >> 6) & 63); out[j++] = 0x80 | (p & 63);
    } else {
      out[j++] = 0xe0 | (p >> 12); out[j++] = 0x80 | ((p >> 6) & 63); out[j++] = 0x80 | (p & 63);
    }
  }
}

/** The hex SHA-256 of a string's UTF-8 bytes. Pure JS, synchronous: the app's sync checks the order hash natively
 *  (sync.ts io.digest); this is the fallback and the tests'. Measured on 4,800 `f:<uuid>` keys (~187 KB): about 50 ms
 *  under `node --jitless` (the earlier per-byte array version: 80 ms on the same machine). */
export function sha256Hex(text: string): string {
  const length = utf8Length(text);
  const size = ((length + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(size);
  encodeInto(text, m);
  m[length] = 0x80;
  const hi = Math.floor(length / 0x20000000), lo = (length << 3) >>> 0;
  m[size - 8] = hi >>> 24; m[size - 7] = (hi >>> 16) & 255; m[size - 6] = (hi >>> 8) & 255; m[size - 5] = hi & 255;
  m[size - 4] = lo >>> 24; m[size - 3] = (lo >>> 16) & 255; m[size - 2] = (lo >>> 8) & 255; m[size - 1] = lo & 255;
  let h0 = 0x6a09e667 | 0, h1 = 0xbb67ae85 | 0, h2 = 0x3c6ef372 | 0, h3 = 0xa54ff53a | 0;
  let h4 = 0x510e527f | 0, h5 = 0x9b05688c | 0, h6 = 0x1f83d9ab | 0, h7 = 0x5be0cd19 | 0;
  const w = new Int32Array(64);
  for (let offset = 0; offset < size; offset += 64) {
    for (let i = 0, p = offset; i < 16; i++, p += 4) w[i] = (m[p] << 24) | (m[p + 1] << 16) | (m[p + 2] << 8) | m[p + 3];
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (s0 + s1 + w[i - 16] + w[i - 7]) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, k = h7;
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (k + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + k) | 0;
  }
  let hex = "";
  for (const word of [h0, h1, h2, h3, h4, h5, h6, h7]) hex += (word >>> 0).toString(16).padStart(8, "0");
  return hex;
}

/** FNV-1a 32-bit of a string: the bucket of a card or a label in the copy kept on the phone (cataloguePages.ts v2). */
export function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}
