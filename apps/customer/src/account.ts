// Her account in the store (docs/customer-app-plan.ar.md §4.2, phase 3): signing in with a code sent to her phone
// (the customer-auth Edge Function), the session kept on this device under the store's own key, and the customer_*
// functions she may call. A customer session reaches nothing else on the server.
import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { limitedFetch } from "@naturecare/ui/src/limited-fetch";
import { config, configured } from "./config";
import { onOtherTab } from "./device";
import type { QuoteAnswer, ServerItem } from "./checkout";
import type { OrdersPage, OrderView } from "./orders";
import { liveRealtimeOptions } from "@naturecare/ui/src/live/core";
import type { ReorderAnswer } from "./reorder";
import type { OrdersTab } from "./route";
import { appTiming } from "./timings";
import { forgetAccounts } from "./storage";

const SESSION = "naturecare.customer.auth";
const send = limitedFetch((input, init) => fetch(input, init));
let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  if (!configured()) return null;
  client ??= createClient(config.url, config.anonKey, {
    global: { fetch: send },
    auth: { storage: AsyncStorage, storageKey: SESSION, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    realtime: liveRealtimeOptions(),
  });
  appTiming.bind(client);
  return client;
}

export class AccountError extends Error {
  constructor(public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
  /** The database answered no: nothing of it was carried out. */
  get refused() { return this.extra.refused === true; }
}

const OFFLINE = "تعذّر الاتصال. تحقّق من الإنترنت وأعد المحاولة.";

/** One step of signing in (customer-auth): start, resend, verify, session. Errors carry the server's Arabic sentence. */
async function auth(body: Record<string, unknown>) {
  if (!configured()) throw new AccountError("unconfigured", "هذه النسخة غير متصلة بخادم.");
  let response: Response;
  try {
    response = await send(`${config.url}/functions/v1/customer-auth`, {
      method: "POST", body: JSON.stringify(body),
      headers: { apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}`, "Content-Type": "application/json" },
    });
  } catch {
    throw new AccountError("offline", OFFLINE);
  }
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new AccountError(String(value.code ?? "invalid"), String(value.error ?? "تعذّر إكمال الدخول الآن."), value);
  return value as Record<string, unknown>;
}

export type Challenge = { challenge: string; phone: string; channel: "sms" | "whatsapp"; resend_in?: number; demo_code?: string };

export const startSignIn = async (phone: string) => (await auth({ action: "start", phone })) as unknown as Challenge;
export const resendCode = async (challenge: string, channel?: "sms" | "whatsapp") =>
  (await auth({ action: "resend", challenge, channel })) as unknown as Challenge;
export const verifyCode = async (challenge: string, code: string) => String((await auth({ action: "verify", challenge, code })).ticket);

/** Turn a verified ticket into her session on this device. A new phone needs her name (code «name»). */
export async function openSession(ticket: string, name?: string) {
  const value = await auth({ action: "session", ticket, name });
  const sb = supabase();
  if (!sb) throw new AccountError("unconfigured", "هذه النسخة غير متصلة بخادم.");
  await forgetAccounts();
  // GoTrue refuses a token_hash sent with an email or phone ("Only the token_hash and type should be provided").
  const { error } = await sb.auth.verifyOtp({ token_hash: String(value.token_hash), type: "magiclink" });
  if (error) throw new AccountError("unavailable", "تعذّر إكمال الدخول الآن. أعد المحاولة بعد قليل.");
  here = await storedUser();
  return { created: value.created === true };
}

/** Whose session the device holds now, read without the network (an expired one is still hers until it is refused). */
export async function storedUser(): Promise<string | null> {
  try { return (JSON.parse((await AsyncStorage.getItem(SESSION)) || "null") as { user?: { id?: string } } | null)?.user?.id ?? null; } catch { return null; }
}
/** The person this page is showing. When another tab signs her out, or someone in, the page starts over: nothing of hers
 *  stays on screen or in memory, and nothing is written under the next person, whose page this now is. */
let here: string | null = null;
export function followPerson() {
  const check = (changed: boolean) => void storedUser().then((now) => { if (now !== here && (here || changed)) window.location.reload(); else here = now; });
  check(false);
  return onOtherTab(SESSION, check);
}

/** Nobody is signed in here any more, and this page knows it: the next one to sign in on it is no change of person. */
export const personLeft = () => { here = null; };

export async function signOut() {
  personLeft();
  await supabase()?.auth.signOut({ scope: "local" }).catch(() => undefined);
}

/** Who is signed in on this device (her user id), to keep what is cached of her orders apart from anyone else's. */
export async function sessionUser(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user.id ?? null;
}

export async function hasSession() {
  const sb = supabase();
  if (!sb) return false;
  const { data } = await sb.auth.getSession();
  return !!data.session;
}

/** Her cart's calls take turns on the device: one without an answer is given up, so it never holds the next change back.
 *  It may have been carried out, as any call whose answer was lost (cartSync.ts). */
const CART_CALL_MS = 20_000;
export function inTime<T>(work: Promise<T>, ms = CART_CALL_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([work, new Promise<T>((_, no) => { timer = setTimeout(() => no(new AccountError("offline", OFFLINE)), ms); })]).finally(() => clearTimeout(timer));
}

/** A customer_* function, as her. Server refusals keep their code (CUSTOMER_REQUIRED, NOT_LINKED…) and Arabic detail. */
export async function rpc<T>(name: string, params: Record<string, unknown>): Promise<T> {
  const sb = supabase();
  if (!sb) throw new AccountError("unconfigured", "هذه النسخة غير متصلة بخادم.");
  const { data, error } = await sb.rpc(name, params);
  if (error) {
    if (!error.code && /fetch|network/i.test(error.message)) throw new AccountError("offline", OFFLINE);
    // A refusal carries the database's code, and its transaction was undone. An answer without one (a gateway, a cut
    // connection) says nothing about whether the request was carried out.
    throw new AccountError(error.message || "server", error.code ? error.details || error.hint || "تعذّر إكمال الطلب الآن." : "تعذّر إكمال الطلب الآن.", { refused: !!error.code });
  }
  return data as T;
}

export type StoreLine = { code: string; display_name: string; status: "open" | "paused" | "closed" };
export type Session = {
  me: { name: string; phone: string };
  link: StoreLine | null; requested: StoreLine | null; relation: "none" | "linked" | "other";
  cart: { items: ServerItem[]; revision: number };
  points: { balance: number; entries: { kind: string; points: number; test: boolean; created_at: string }[] };
};
export const readSession = (code: string) => appTiming.measure("open", () => rpc<Session>("customer_session", { p_code: code }));
/** Her account outside any store (her orders): who she is and the store she follows. */
export const readMe = () => appTiming.measure("open", () => rpc<Session>("customer_session", { p_code: null }));

/** «طلباتي», one tab and one page at a time (20261222120000): `before` is the previous page's `next`. */
export const myOrders = (tab: OrdersTab, before: string | null, limit: number) =>
  rpc<OrdersPage>("customer_my_orders", { p_tab: tab, p_before: before, p_limit: limit });
/** «أنا متاح الآن» after a missed attempt (20261223235000): tells the order's captain, and her seller, once per attempt;
 *  the same request again returns the same answer. `suits` is a time that suits her, each end with its offset. */
export type AvailableAnswer =
  | { status: "ok"; requested_at: string; suits: { from: string; to: string } | null }
  | { status: "not_found" } | { status: "not_now"; stage: string };
export const availableNow = (order: string, suits: { from: string; to: string } | null) =>
  rpc<AvailableAnswer>("customer_available_now", { p_order: order, p_suits: suits });

/** Her browser's push subscription (20261224050000), saved only with her consent (`consent`: the text's version), and the
 *  endpoint moves to whoever saved it last. Removing and reading name this browser's endpoint. */
export const savePushSubscription = (endpoint: string, p256dh: string, auth: string, consent: string) =>
  rpc<{ ok: true }>("customer_save_push_subscription", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_consent_version: consent });
export const removePushSubscription = (endpoint: string) => rpc<{ ok: boolean; removed: number }>("customer_remove_push_subscription", { p_endpoint: endpoint });
/** Whether notifications are on now (20261224050500: `available`, and `key`, the VAPID public key to subscribe with, only
 *  then) and whether this browser is saved for her. A null endpoint asks only the first. An older server answers without
 *  `available`, which reads as off (pushSupport.ts readAvailability). */
export const readPushStatus = (endpoint: string | null) =>
  rpc<{ available?: boolean; key?: string | null; subscribed: boolean; categories?: Record<string, boolean> }>("customer_push_status", { p_endpoint: endpoint });

/** What this browser is told about (20261227103000): her orders, her chat. Orders are on until she turns them off, chat is off until she turns it on. */
export const setPushCategories = (endpoint: string, categories: { chat?: boolean; orders?: boolean }) =>
  rpc<{ ok: boolean; code?: string }>("customer_push_categories", { p_endpoint: endpoint, p_categories: categories });

/** One of her orders in full; one that is not hers reads as not found. */
export const orderView = (id: string) => rpc<OrderView>("customer_order_view", { p_order: id });

export type LinkAnswer = { ok: true; link: StoreLine } | { ok: false; code: "not_found" | "paused" | "closed" | "linked_elsewhere"; current?: StoreLine };
export const linkStore = (code: string, move: boolean) => rpc<LinkAnswer>("customer_link", { p_code: code, p_switch: move });

export const saveCart = (code: string, items: ServerItem[], revision: number) =>
  rpc<{ items: ServerItem[]; revision: number }>("customer_cart_save", { p_code: code, p_items: items, p_revision: revision });

export type Area = { id: string; name: string; fee: number; fulfillment: "delivery" | "shipping"; shipping_company?: string; door: boolean; served: boolean };
export type Places = { door_fee: number; provinces: { id: string; name: string; areas: Area[] }[] };
export const readPlaces = (code: string) => rpc<Places>("customer_places", { p_code: code });

export type Availability = { product_id: string; name: string; qty: number; state: string; short?: number };
export type QuoteReply =
  | (QuoteAnswer & { status: "ok"; availability: Availability[]; quote: { id: string; version: string; issued_at: string; expires_at: string } })
  | { status: "unavailable"; lines: { product_id: string; option_id: string | null }[] }
  | { status: "needs_order_profit"; shortage: number; offers: { title: string; kind: string }[] }
  | { status: "paused" | "closed" };
export const quoteOrder = (code: string, province: string, area: string, items: ServerItem[], options: Record<string, unknown>) =>
  rpc<QuoteReply>("customer_quote_order", { p_code: code, p_province: province, p_area: area, p_items: items, p_options: options });

/** «أعد الطلب» (20261222200000): one of her orders priced again today, before anything is created. `area` asks for
 *  another area than the order's. */
export const reorderPreview = (order: string, area?: string | null) =>
  rpc<ReorderAnswer>("customer_reorder_preview", { p_order: order, p_options: area ? { area } : {} });

export type SubmitReply =
  | { status: "ok"; replayed: boolean; order: { id: string; order_no: number | string; total: number } }
  | { status: "changed"; before: QuoteAnswer; after: QuoteAnswer; quote: { id: string; version: string; expires_at: string } }
  | { status: "unavailable"; reason?: string; lines?: unknown[]; availability?: Availability[] }
  | { status: "needs_order_profit"; shortage: number }
  | { status: "conflict" | "intake_paused" | "paused" | "closed" };
export const submitOrder = (request: string, quote: string, contact: Record<string, unknown>) =>
  appTiming.measure("submit", () => rpc<SubmitReply>("customer_submit_order", { p_request: request, p_quote: quote, p_contact: contact }));

/** Whether an attempt whose answer was lost gave an order. It only asks; `close` also closes an attempt that never
 *  arrived, so a send still on its way cannot become an order after she starts another. */
export type OrderAnswer =
  | { status: "placed"; order: { id: string; order_no: number | string; total: number } }
  | { status: "none" | "closed" | "gone" };
export const orderAnswer = (request: string, close = false) =>
  rpc<OrderAnswer>("customer_order_answer", { p_request: request, p_close: close });

/** A fresh attempt key (RFC 4122 v4). */
export function newKey(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  c?.getRandomValues?.(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
