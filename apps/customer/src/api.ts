import { publicNames, publicProduct, type StockRead } from "./storeStock";
// The guest read and her photos, over the server's REST interface with its public key: no session, no account.
import { limitedFetch } from "@naturecare/ui/src/limited-fetch";
import { config } from "./config";
import type { StoreProduct, StoreRead } from "./model";
import { shelf } from "./shelf";
import { keepLinks, readLinks, soon, type Links, type StoreAnswer } from "./storeCopy";

export class ReadError extends Error {
  constructor(public kind: "offline" | "server" | "unconfigured", message: string) { super(message); }
}

const send = limitedFetch((input, init) => fetch(input, init));
const headers = () => ({ apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}`, "Content-Type": "application/json" });

async function post(path: string, body: unknown, signal?: AbortSignal) {
  if (!config.url || !config.anonKey) throw new ReadError("unconfigured", "no server configured for this build");
  try {
    const response = await send(`${config.url}${path}`, { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
    // Read once, here: the line can also go while the answer arrives.
    return { ok: response.ok, status: response.status, text: await response.text() };
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ReadError("offline", String(error));
  }
}
async function call(path: string, body: unknown, signal?: AbortSignal) {
  const response = await post(path, body, signal);
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  return JSON.parse(response.text);
}

/** Until the server has customer_store_sync (20261224001000), the whole store is read at each visit. */
let conditional = true;
/** Until it has customer_store_light (20261227102000), each visit reads every product's words and pictures too. */
let light = true;
function absent(response: { status: number; text: string }) {
  if (response.status !== 404) return false;
  try { return JSON.parse(response.text)?.code === "PGRST202"; } catch { return false; }
}

/** One store as a customer sees it now. `known`: the hash of the answer this device holds; the server says `same` when it
 *  still is the answer, and sends the store only when anything a customer sees has changed. */
export async function readStore(code: string, known: string | null, signal?: AbortSignal): Promise<StoreAnswer> {
  let response = light ? await post("/rest/v1/rpc/customer_store_light", { p_code: code, p_known: known }, signal) : null;
  if (response && absent(response)) { light = false; response = null; }
  if (!response && conditional) {
    response = await post("/rest/v1/rpc/customer_store_sync", { p_code: code, p_known: known }, signal);
    if (absent(response)) { conditional = false; response = null; }
  }
  response ??= await post("/rest/v1/rpc/customer_store", { p_code: code }, signal);
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  const { text } = response;
  let value: { status?: string; hash?: string } | null;
  try { value = JSON.parse(text); } catch { value = null; }
  if (!value || typeof value.status !== "string") throw new ReadError("server", "unexpected answer");
  if (value.status === "same") { if (known && value.hash === known) return { same: true }; throw new ReadError("server", "unexpected answer"); }
  return { same: false, read: publicNames(value as StoreRead), hash: value.hash ?? null, text };
}

/** One product with its words and every picture, for a store that was read light. */
export async function readProduct(code: string, id: string, signal?: AbortSignal): Promise<StoreProduct | null> {
  const response = await post("/rest/v1/rpc/customer_product", { p_code: code, p_product: id }, signal);
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  const value = JSON.parse(response.text) as { product?: StoreProduct } | null;
  return value?.product ? publicProduct(value.product) : null;
}

/** A delivery area as a guest reads it. `fee` null: the company has not set one, which is not free. */
export type PlaceArea = { id: string; name: string; fee: number | null; served: boolean; fulfillment: "delivery" | "shipping"; shipping_company?: string | null };
export type StorePlaces = { provinces: { id: string; name: string; areas: PlaceArea[] }[] };
/** Where the store delivers and for how much, before any account (20261227101000); null on a server without it. */
export async function readStorePlaces(code: string, signal?: AbortSignal): Promise<StorePlaces | null> {
  const response = await post("/rest/v1/rpc/customer_store_places", { p_code: code }, signal);
  if (absent(response)) return null;
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  const value = JSON.parse(response.text);
  return Array.isArray(value?.provinces) ? value : null;
}

/** No caller-provided product lists, warehouse identifiers or stock amounts. */
export async function readStoreStock(code: string, area: string, signal?: AbortSignal): Promise<StockRead> {
  return call("/rest/v1/rpc/customer_store_stock", { p_code: code, p_area: area }, signal);
}

const BUCKET = "showcase-photos";
let signed: Promise<Links> | undefined;

const signing = new Map<string, Promise<string | undefined>>();
const persist = (links: Links) => keepLinks(shelf, links, Date.now()).catch(() => undefined);

/** An error loading an old URL must never evict a newer signature for the same path. */
export async function forgetPhoto(url: string | undefined) {
  if (!signed || !url) return;
  const links = await signed;
  const path = Object.keys(links).find(key => links[key].url === url);
  if (!path) return;
  delete links[path];
  await persist(links);
}

/** One signature per published path, shared even while the device reads its index. */
export function photoUrl(path: string): Promise<string | undefined> {
  const pending = signing.get(path);
  if (pending) return pending;
  const work = signPhoto(path).finally(() => signing.delete(path));
  signing.set(path, work);
  return work;
}

async function signPhoto(path: string) {
  const links = await (signed ??= soon(readLinks(shelf, Date.now()), {}));
  if (links[path]?.until > Date.now()) return links[path].url;
  if (Object.hasOwn(links, path)) {
    delete links[path];
    void persist(links);
  }
  try {
    const value = await call(`/storage/v1/object/sign/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, { expiresIn: 3600 });
    const link = value?.signedURL ?? value?.signedUrl;
    if (typeof link !== "string") return undefined;
    const url = link.startsWith("http") ? link : `${config.url}/storage/v1${link.startsWith("/") ? "" : "/"}${link}`;
    links[path] = { url, until: Date.now() + 50 * 60 * 1000 };
    // Kept while it is good: the same link finds the picture the browser already has.
    void persist(links);
    return url;
  } catch {
    return undefined;
  }
}
