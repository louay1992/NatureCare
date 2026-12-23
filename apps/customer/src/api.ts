// The guest read and her photos, over the server's REST interface with its public key: no session, no account.
import { limitedFetch } from "@naturecare/ui/src/limited-fetch";
import { config } from "./config";
import type { StoreRead } from "./model";

export class ReadError extends Error {
  constructor(public kind: "offline" | "server" | "unconfigured", message: string) { super(message); }
}

const send = limitedFetch((input, init) => fetch(input, init));
const headers = () => ({ apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}`, "Content-Type": "application/json" });

async function call(path: string, body: unknown, signal?: AbortSignal) {
  if (!config.url || !config.anonKey) throw new ReadError("unconfigured", "no server configured for this build");
  let response: Response, text: string;
  try {
    response = await send(`${config.url}${path}`, { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
    text = await response.text();   // the line can also go while the answer arrives
  } catch (error) {
    if ((error as Error)?.name === "AbortError") throw error;
    throw new ReadError("offline", String(error));
  }
  if (!response.ok) throw new ReadError("server", `${response.status}`);
  return JSON.parse(text);
}

/** One store as a customer sees it. */
export async function readStore(code: string, signal?: AbortSignal): Promise<StoreRead> {
  const value = await call("/rest/v1/rpc/customer_store", { p_code: code }, signal);
  if (!value || typeof value.status !== "string") throw new ReadError("server", "unexpected answer");
  return value as StoreRead;
}

const BUCKET = "showcase-photos";
const signed = new Map<string, { url: string; until: number }>();

/** A link to one of her published photos, good for an hour (the server signs it only while the store publishes it). */
export async function photoUrl(path: string): Promise<string | undefined> {
  const cached = signed.get(path);
  if (cached && cached.until > Date.now()) return cached.url;
  try {
    const value = await call(`/storage/v1/object/sign/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`, { expiresIn: 3600 });
    const link = value?.signedURL ?? value?.signedUrl;
    if (typeof link !== "string") return undefined;
    const url = link.startsWith("http") ? link : `${config.url}/storage/v1${link.startsWith("/") ? "" : "/"}${link}`;
    signed.set(path, { url, until: Date.now() + 50 * 60 * 1000 });
    return url;
  } catch {
    return undefined;
  }
}
