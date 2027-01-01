import { publicNames } from "./storeStock.ts";
// The store this device last read, kept for the next visit: opening her link shows it at once while the server is asked
// whether anything changed. It is public data only (what customer_store answers a guest), one text per store as the server
// sent it, and it is never the last word: its prices are display prices until the server answers, the cart is not put to
// them, and an order is not opened on them (App.tsx, useStore.ts). The shelf it lies on is the device's (shelf.ts, and
// shelf.web.ts for a browser).
import type { OpenStore, StoreRead } from "./model.ts";

/** Where the copies lie: one text per key. `put` and `drop` are all or nothing, as far as the device allows. */
export type Shelf = {
  get: (keys: string[]) => Promise<(string | null)[]>;
  put: (entries: [string, string][]) => Promise<void>;
  drop: (keys: string[]) => Promise<void>;
  keys: () => Promise<string[]>;
  /** The longest text one key may hold, and the longest store kept at all (in characters). */
  piece: number; room: number;
  /** How many stores are kept: the last ones she visited. */
  stores: number;
};

/** The server's answer to one visit (api.ts, readStore): `text` is what it sent, kept as it is. */
export type StoreAnswer = { same: true } | { same: false; read: StoreRead; hash: string | null; text: string };
export type StoreCopy = {
  read: OpenStore; hash: string | null;
  /** When the server last said it holds. */
  at: string;
  /** Whether it may be shown before the server answers. An older one still saves the download, if it holds. */
  fresh: boolean;
};

/** The shape of what is kept: raise it when a newer app can no longer draw what an older one kept. */
const SHAPE = 1;
/** Older than this, the store waits for the server, as on a first visit. */
export const SHOW_MS = 7 * 24 * 60 * 60 * 1000;
const META = "store.", BODY = "body.", LINKS = "links";
type Meta = { v: number; at: string; hash: string | null; pieces: number; length: number };
const metaOf = (text: string | null): Meta | null => {
  try { const m = text ? (JSON.parse(text) as Meta) : null; return m && m.v === SHAPE && m.pieces > 0 && !Number.isNaN(Date.parse(m.at)) ? m : null; } catch { return null; }
};
const bodyKeys = (code: string, pieces: number) => Array.from({ length: pieces }, (_, i) => `${BODY}${code}.${i}`);
const keysOf = (code: string, all: string[]) => all.filter((k) => k === META + code || k.startsWith(`${BODY}${code}.`));

/** A discount that ended since it was kept: its prices are not today's, and the device cannot work out the ones that are. */
export function lapsed(read: OpenStore, since: number, now: number) {
  const ended = (at?: string | null) => { const t = at ? Date.parse(at) : NaN; return t > since && t <= now; };
  return read.offers.some((o) => ended(o.ends_at)) || read.products.some((p) => ended(p.offer?.ends_at) || !!p.deals?.some((d) => ended(d.ends_at)));
}

/** A storage that does not answer never holds the store or her photos back: some 400 ms, counted in short waits. A page
 *  still busy starting up delays each wait as it delays the storage's answer, so what is there is not given up on. */
const WAITS = 8, WAIT_MS = 50;
export const soon = <T,>(read: Promise<T>, otherwise: T): Promise<T> => Promise.race([read, (async () => {
  for (let i = 0; i < WAITS; i++) await new Promise((next) => setTimeout(next, WAIT_MS));
  return otherwise;
})()]);

export async function readCopy(shelf: Shelf, code: string, now: number): Promise<StoreCopy | null> {
  try {
    const meta = metaOf((await shelf.get([META + code]))[0]);
    if (!meta) return null;
    const text = (await shelf.get(bodyKeys(code, meta.pieces))).join("");
    // Half of one visit's store and half of another's is no store.
    if (text.length !== meta.length) return null;
    const read = JSON.parse(text) as OpenStore & { hash?: string };
    if (read.status !== "open" || read.store?.code !== code || !Array.isArray(read.products) || (read.hash ?? null) !== meta.hash) return null;
    const since = Date.parse(meta.at), age = now - since;
    return { read: publicNames(read), hash: meta.hash, at: meta.at, fresh: age >= 0 && age <= SHOW_MS && !lapsed(read, since, now) };
  } catch { return null; }
}

/** What the server just answered becomes the copy; a store that is not open leaves none. */
export async function keepCopy(shelf: Shelf, code: string, answer: Extract<StoreAnswer, { same: false }>, now: number): Promise<void> {
  const all = await shelf.keys();
  if (answer.read.status !== "open" || answer.text.length > shelf.room) { await shelf.drop(keysOf(code, all)); return; }
  // The stores visited before this one make room, the oldest first, so this device holds a few and never more.
  const others = all.filter((k) => k.startsWith(META) && k !== META + code).map((k) => k.slice(META.length));
  const seen = (await shelf.get(others.map((c) => META + c))).map((text, i) => ({ code: others[i], at: metaOf(text)?.at ?? "" })).sort((a, b) => (a.at < b.at ? 1 : -1));
  const old = [...seen.slice(shelf.stores - 1).flatMap((s) => keysOf(s.code, all)), ...keysOf(code, all).filter((k) => k !== META + code)];
  if (old.length) await shelf.drop(old);
  const pieces: string[] = [];
  for (let i = 0; i < answer.text.length;) {
    let end = Math.min(answer.text.length, i + shelf.piece);
    // An emoji is two characters here, and a phone's storage loses it when each half lies in a piece of its own.
    if (end < answer.text.length && /[\uD800-\uDBFF]/.test(answer.text[end - 1])) end -= 1;
    pieces.push(answer.text.slice(i, end));
    i = end;
  }
  const meta: Meta = { v: SHAPE, at: new Date(now).toISOString(), hash: answer.hash, pieces: pieces.length, length: answer.text.length };
  await shelf.put([...pieces.map((text, i): [string, string] => [`${BODY}${code}.${i}`, text]), [META + code, JSON.stringify(meta)]]);
}

/** The server said it still holds: only its time is written, never the store again. */
export async function holdCopy(shelf: Shelf, code: string, hash: string | null, now: number): Promise<void> {
  const meta = metaOf((await shelf.get([META + code]))[0]);
  if (meta && meta.hash === hash) await shelf.put([[META + code, JSON.stringify({ ...meta, at: new Date(now).toISOString() })]]);
}

/** The signed links of her photos while they are good, so the browser finds the picture it already has. */
export type Links = Record<string, { url: string; until: number }>;
export async function readLinks(shelf: Shelf, now: number): Promise<Links> {
  try {
    const all = JSON.parse((await shelf.get([LINKS]))[0] ?? "{}") as Links;
    return Object.fromEntries(Object.entries(all).filter(([, l]) => typeof l?.url === "string" && l.until > now));
  } catch { return {}; }
}
export const keepLinks = (shelf: Shelf, links: Links, now: number) =>
  shelf.put([[LINKS, JSON.stringify(Object.fromEntries(Object.entries(links).filter(([, l]) => l.until > now)))]]);
