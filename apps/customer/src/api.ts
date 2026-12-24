// The guest read and her photos, over the server's REST interface with its public key: no session, no account.
import { limitedFetch } from "@naturecare/ui/src/limited-fetch";
import { config } from "./config";
import type { StoreRead } from "./model";
import { shelf } from "./shelf";
import { keepLinks, readLinks, soon, type Links, type StoreAnswer } from "./storeCopy";

export class ReadError extends Error {
  constructor(public kind: "offline" | "server" | "unconfigured", message: string) { super(message); }
}

const send = limitedFetch((input, init) => fetch(input, init));
const headers = () => ({ apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}`, "Content-Type": "application/json" });

async function post(path: string, body: unknown, signal?: AbortSignal) {
  if (!config.url || !config.anonKey) throw new ReadError("unconfigured", "no server configured for this build");
  let response: Response, text: string;
  try {
    response = await send(`${config.url}${path}`, { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
    text = await response.text();   // the line can also go while the answer arrives
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ReadError("offline", String(error));
  }
  return response;
}
async function call(path: string, body: unknown, signal?: AbortSignal) {
  const response = await post(path, body, signal);
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  return JSON.parse(text);
}

/** Until the server has customer_store_sync (20261224001000), the whole store is read at each visit. */
let conditional = true;
const absent = async (response: Response) => response.status === 404 && ((await response.json().catch(() => null)) as { code?: string } | null)?.code === "PGRST202";

/** One store as a customer sees it now. `known`: the hash of the answer this device holds; the server says `same` when it
 *  still is the answer, and sends the store only when anything a customer sees has changed. */
export async function readStore(code: string, known: string | null, signal?: AbortSignal): Promise<StoreAnswer> {
  let response = conditional ? await post("/rest/v1/rpc/customer_store_sync", { p_code: code, p_known: known }, signal) : null;
  if (response && await absent(response)) { conditional = false; response = null; }
  response ??= await post("/rest/v1/rpc/customer_store", { p_code: code }, signal);
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  let text: string, value: { status?: string; hash?: string } | null;
  try { text = await response.text(); } catch (error) {
    // The line dropped half way through the store.
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ReadError("offline", String(error));
  }
  try { value = JSON.parse(text); } catch { value = null; }
  if (!value || typeof value.status !== "string") throw new ReadError("server", "unexpected answer");
  if (value.status === "same") { if (known && value.hash === known) return { same: true }; throw new ReadError("server", "unexpected answer"); }
  return { same: false, read: value as StoreRead, hash: value.hash ?? null, text };
}

const BUCKET = "showcase-photos";
let signed: Promise<Links> | undefined;

/** A link to one of her published photos, good for an hour (the server signs it only while the store publishes it). */
export async function photoUrl(path: string): Promise<string | undefined> {
  const links = await (signed ??= soon(readLinks(shelf, Date.now()), {}));
  if (links[path]?.until > Date.now()) return links[path].url;
  try {
    const value = await call(`/storage/v1/object/sign/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, { expiresIn: 3600 });
    const link = value?.signedURL ?? value?.signedUrl;
    if (typeof link !== "string") return undefined;
    const url = link.startsWith("http") ? link : `${config.url}/storage/v1${link.startsWith("/") ? "" : "/"}${link}`;
    links[path] = { url, until: Date.now() + 50 * 60 * 1000 };
    // Kept while it is good: the same link finds the picture the browser already has.
    void keepLinks(shelf, links, Date.now()).catch(() => undefined);
    return url;
  } catch {
    return undefined;
  }
}
