import { allowed, originalPhoto } from "../imageCache/engine.ts";
import type { Product } from "../model.ts";
import { sellable } from "./followup.ts";

export function currentCover(row: Product, origin: string) {
  if (!sellable(row)) return;
  const image =
    row.media.find((m) => m.kind === "image" && m.role === "card") ??
    row.media.find((m) => m.kind === "image" && !m.role);
  if (image && allowed(origin, image.url)) return image;
}

// Asset identifiers include the storage origin. They never come from the user's file.
export async function coverKey(url: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url));
  return Array.from(new Uint8Array(digest, 0, 8), (v) => v.toString(16).padStart(2, "0")).join("");
}

// Version 1. Both the offline indexer and browser use a white-backed 24×24 RGBA sample.
// Compare coarse spatial patterns, channel differences and brightness, not product text.
export function imagePrint(sample: Uint8Array | Uint8ClampedArray) {
  if (sample.length !== 24 * 24 * 4) return null;
  const grid = new Float32Array(64 * 3);
  for (let i = 0; i < 576; i++) {
    const cell = Math.floor(i / 72) * 8 + Math.floor((i % 24) / 3);
    for (let k = 0; k < 3; k++) grid[cell + 64 * k] += sample[i * 4 + k] / 9;
  }
  if (Math.max(...grid) - Math.min(...grid) < 14) return null;
  const light = new Float32Array(64);
  for (let i = 0; i < 64; i++) light[i] = (grid[i] + 2 * grid[i + 64] + grid[i + 128]) / 4;
  if (Math.max(...light) - Math.min(...light) < 14) return null;
  let seed = 92;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  let signature = "",
    nibble = 0;
  for (let bit = 0; bit < 192; bit++) {
    let contrast = 0;
    if (bit < 128) {
      // Sparse random projections are independent of global exposure.
      for (let j = 0; j < 8; j++) contrast += light[random(64)] - light[random(64)];
    } else {
      const first = bit % 3,
        second = (first + 1) % 3;
      for (let j = 0; j < 8; j++) {
        const cell = random(64);
        contrast += grid[64 * first + cell] - (bit < 168 ? grid[64 * second + cell] : random(256));
      }
      if (bit < 168) contrast += bit % 2 ? 80 : -80;
    }
    nibble = 2 * nibble + Number(contrast > 0);
    if (bit % 4 === 3) {
      signature += nibble.toString(16);
      nibble = 0;
    }
  }
  return signature;
}

const weights = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
function distance(a: string, b: string) {
  let total = 0;
  for (let i = 0; i < 48; i++) total += weights[parseInt(a[i], 16) ^ parseInt(b[i], 16)];
  return total;
}

export type PhotoChoice = { id: string; url: string };
export async function similarCovers(
  signature: string,
  prints: Record<string, string>,
  rows: Iterable<Product>,
  origin: string,
  signal?: AbortSignal,
): Promise<PhotoChoice[]> {
  if (!/^[a-f0-9]{48}$/.test(signature)) return [];
  const matches: (PhotoChoice & { difference: number })[] = [];
  const products = Array.from(rows);
  for (let offset = 0; offset < products.length; offset += 64) {
    if (signal?.aborted) return [];
    const batch = await Promise.all(
      products.slice(offset, offset + 64).map(async (row) => {
        const media = currentCover(row, origin);
        if (!media) return;
        const key = await coverKey(originalPhoto(origin, media.url));
        const reference = prints[key];
        if (typeof reference !== "string" || !/^[a-f0-9]{48}$/.test(reference)) return;
        const difference = distance(signature, reference);
        if (difference <= 16) return { id: row.id, url: media.url, difference };
      }),
    );
    for (const match of batch) if (match) matches.push(match);
  }
  if (signal?.aborted) return [];
  return matches
    .sort((a, b) => a.difference - b.difference)
    .slice(0, 3)
    .filter((m) => m.difference <= matches[0].difference + 4)
    .map(({ id, url }) => ({ id, url }));
}

// Inspect the bounded file header before decoding. Reject huge images, unknown codecs
// and animated containers instead of allocating their full bitmap on a weak device.
export function safePhotoHeader(type: string, bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = (w: number, h: number) => w >= 48 && h >= 48 && w <= 8192 && h <= 8192 && w * h <= 20_000_000;
  if (bytes.length < 30) return false;
  if (
    type === "image/png" &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(12) === 0x49484452
  )
    return size(view.getUint32(16), view.getUint32(20));
  if (type === "image/webp" && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
    switch (view.getUint32(12)) {
      case 0x56503858:
        return (
          !(bytes[20] & 2) &&
          size(1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8))
        );
      case 0x56503820:
        return size(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      case 0x5650384c:
        return (
          bytes[20] === 0x2f &&
          size(1 + (view.getUint16(21, true) & 0x3fff), 1 + ((view.getUint32(21, true) >>> 14) & 0x3fff))
        );
    }
  }
  if (type === "image/jpeg" && view.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 9 <= bytes.length && bytes[i] === 255;) {
      const marker = bytes[i + 1];
      if (marker === 255) {
        i++;
        continue;
      }
      const length = view.getUint16(i + 2);
      if (length < 2 || marker === 0xda || marker === 0xd9) return false;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)
        return length >= 8 && size(view.getUint16(i + 7), view.getUint16(i + 5));
      i += length + 2;
    }
  }
  return false;
}
