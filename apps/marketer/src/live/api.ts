import { referenceRead } from "./referenceReads";
import { flagOpenPrices } from "./storefront/priceGuidance";
import { supervisorApp } from "./variant";
import { needsPaymentCheck, submissionBody } from "./submissionRecovery";
import { saleRpc } from "./supervisor/storefront";
import { withRewardVoucher } from "./plus/rewardVoucherModel";
import { diagnostics, attachDiagnosticClient, diagnosticContext, diagnosticFetch } from "../diagnostics";
import { markDiagnosticReported, shouldReportRpcFailure, wasDiagnosticReported } from "../diagnosticPolicy";
import "react-native-url-polyfill/auto";
import { createClient, navigatorLock, processLock } from "@supabase/supabase-js";
import { Platform } from "react-native";
import { authStorage } from "./authProtection";
import { resolveServer } from "./config";
import type { Catalog, Customer, Item, Order, OrderEvent, Profile, Quote, Submission } from "./model";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { createCatalogueSync } from "./catalogueSync/sync";
import type { CatalogueState, SyncAnswer } from "./catalogueSync/merge";
import { optionalOrderResult, readOrderFollowup, readOrderRevisions } from "./storefront/orderReview";
import { batchCardReads, cardBatchUnavailable, createOrderReadQueue } from "./storefront/orderReadQueue";
import { readShippingNotice, readShippingOrders, signedReceiptUrl, type ShippingNotice, type ShippingOrder, type ShippingReceipt, type SignedReceipt } from "./storefront/shipping";
import type { CheckoutOptions, OptionsPacket, PaymentCode, PaymentMethod } from "./storefront/checkoutOptions";
import { withBasketGift } from "../../../../packages/naturecare-ui/src/basket.ts";
import { withoutConsent } from "./storefront/availability";
import { orderInstant } from "./workspaceSync";
import { liveRealtimeOptions } from "../../../../packages/naturecare-ui/src/live/core";
import Constants from "expo-constants";
import { createAppTiming } from "../../../../packages/naturecare-ui/src/app-timing";
import { limitedFetch } from "../../../../packages/naturecare-ui/src/limited-fetch";
// Expo inlines EXPO_PUBLIC_* values only when they are read by these exact names.
export const server = resolveServer({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_KEY: process.env.EXPO_PUBLIC_SUPABASE_KEY,
  EXPO_PUBLIC_ACCEPTANCE_LOCAL: process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL,
  EXPO_PUBLIC_MARKETER_PREVIEW: process.env.EXPO_PUBLIC_MARKETER_PREVIEW,
  EXPO_PUBLIC_APP_VARIANT: process.env.EXPO_PUBLIC_APP_VARIANT,
  EXPO_PUBLIC_SUPERVISOR_CHANNEL: process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL,
});
const webLocks = Platform.OS === "web" && typeof navigator !== "undefined" && !!(navigator as { locks?: unknown }).locks;
export const client = createClient(server.url, server.key, {
  // A request that hangs ends as a lost connection does. The calls with a shorter limit of their own keep it.
  global: {fetch:limitedFetch(diagnosticFetch)},
  // The socket of the live rooms retries at min(30 s, 1 s · 2^n), spread ×0.5–1.5 (spec 1.4, R6); heartbeat as default.
  realtime: liveRealtimeOptions(),
  auth: {
    storageKey: server.sessionKey,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    // PKCE for the Google browser flow (google.ts); password sign-in is unaffected.
    flowType: "pkce",
    // In the browser every tab shares one saved session (vault.web.ts): the Web Locks API serialises token refreshes
    // across tabs and the home-screen app. processLock only orders calls inside one JavaScript context.
    lock: webLocks ? navigatorLock : processLock,
    storage: authStorage,
  },
});
attachDiagnosticClient(client);
export const appTiming = createAppTiming("sales", Platform.OS, Constants.expoConfig?.version);
appTiming.bind(client);
export class ServerError extends Error {
  /** PostgREST's hint and details (the availability gate's refusal: hint 'availability', details = JSON lines). */
  hint?: string;
  details?: string;
  constructor(
    message: string,
    public definitive: boolean,
    public connection = false,
    public status?: number,
    public code?: string,
  ) {
    super(message);
  }
}
const connectionFailure = (status: number) => !status || status >= 500 || status === 408 || status === 429;
export async function rpc<T>(
  name: string,
  args: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  diagnosticContext(undefined,name);
  const { data, error, status } = await requestRpc(name, args, signal);
  if (error) {
    const transient = connectionFailure(status);
    const failure = new ServerError(
      transient
        ? "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة."
        : error.message,
      !transient && status !== 401 && status !== 403 && error.code !== "42501",
      transient,
      status,
      error.code,
    );
    if (error.hint) failure.hint = error.hint;
    if (error.details) failure.details = error.details;
    if (wasDiagnosticReported(error) || status === 0) markDiagnosticReported(failure);
    throw failure;
  }
  return data as T;
}
export async function requestRpc(name: string, args: Record<string, unknown> = {}, signal?: AbortSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  const abort = () => controller.abort();
  const checkCancelled = () => {
    if (!signal?.aborted) return;
    const error = Error("Request cancelled");
    error.name = "AbortError";
    throw error;
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    checkCancelled();
    const result=await client.rpc(name,args).abortSignal(controller.signal);
    checkCancelled();
    if(result.error && shouldReportRpcFailure(result.error, result.status)) diagnostics.capture(result.error,{category:"api_failure",operation:name});
    return result;
  } catch(error){checkCancelled();if(shouldReportRpcFailure(error)) diagnostics.capture(error,{category:"api_failure",operation:name});throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
    clearTimeout(timeout);
  }
}
/** `otp_ticket`: the one-time ticket of the code she confirmed for this phone (marketer-otp). */
export type Registration = { request: string; code: string; name: string; phone: string; province_id: string; password: string; otp_ticket: string; with_google?: boolean;
  /** The supervisor's sign-up: the assignment code in `code`, and her first team. */
  kind?: "supervisor"; team_name?: string; team_code?: string };
export type AssignmentCheck = { ok: boolean; error?: string; holder_name?: string; holder_label?: string; line?: string };
/** The supervisor's assignment code before she sends the form: whose code it is and whose line (marketer-register). */
async function supervisorCodeCheck(code: string): Promise<AssignmentCheck> {
  const { data, error } = await client.functions.invoke("marketer-register", { body: { kind: "supervisor", check: "code", code } });
  if (!error && data) return data as AssignmentCheck;
  const response = (error as { context?: Response } | null)?.context;
  const payload = response && typeof response.json === "function" ? await response.json().catch(() => null) : null;
  if (payload?.error) return { ok: false, error: String(payload.error) };
  throw new ServerError("تعذّر التحقق من الكود الآن. أعيدي المحاولة.", false);
}
// Self-registration goes through the marketer-register Edge Function; the app holds only the public key.
async function register(body: Registration): Promise<void> {
  const { data, error } = await client.functions.invoke("marketer-register", { body });
  if (!error && data?.created) return;
  let message = "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة.";
  let definitive = false;
  const response = (error as { context?: Response } | null)?.context;
  if (response && typeof response.json === "function") {
    const payload = await response.json().catch(() => null);
    if (payload?.error) message = payload.error + (payload.suggestion ? ` كود متاح: ${payload.suggestion}` : "");
    definitive = response.status >= 400 && response.status < 500;
  }
  throw new ServerError(message, definitive);
}
// After a recovery: set her own password, then let the server confirm the stored password really changed.
async function changePassword(password: string): Promise<boolean> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new ServerError(/same|different/i.test(error.message) ? "اختاري كلمة مختلفة عن الكلمة المؤقتة." : "تعذّر حفظ كلمة المرور. أعيدي المحاولة.", false);
  const state = await rpc<{ must_change_password: boolean }>("staff_password_changed");
  return !state.must_change_password;
}
async function orderHistory(signal?: AbortSignal): Promise<Order[]> {
  return (await orderPages(signal, false)).rows;
}
/** The first page of her orders (newest first) for a light sync (workspaceSync.ts mergeOrderPage): one call, which the
 *  server fills with up to 300 orders. `complete` when that page is her whole history. */
async function firstOrderPage(signal?: AbortSignal): Promise<{ rows: Order[]; complete: boolean }> {
  return orderPages(signal, true);
}
async function orderPages(signal: AbortSignal | undefined, firstOnly: boolean): Promise<{ rows: Order[]; complete: boolean }> {
  const orders: Order[] = [];
  let cursor: Record<string, string> = {};
  let legacy = false;
  const seen = new Set<string>();
  for (;;) {
    const { data, error, status } = await requestRpc(legacy ? "marketer_order_history" : "marketer_order_window", cursor, signal);
    if (!legacy && !orders.length && (error?.code === "PGRST202" || status === 404)) { legacy = true; continue; }
    if (error) {
      if (!orders.length && (error.code === "PGRST202" || status === 404)) return { rows: await rpc<Order[]>("commerce_my_orders", {}, signal), complete: true };
      throw new ServerError("تعذّر تحميل الطلبات. حاولي مجدداً.", false, connectionFailure(status), status, error.code);
    }
    const page: Order[] = legacy ? data : data?.rows;
    const invalid = () => new ServerError("تعذّر إكمال قراءة سجل الطلبات.", false);
    if (!Array.isArray(page) || (!legacy && typeof data.has_more !== "boolean")) throw invalid();
    for (const order of page) {
      if (!order?.id || seen.has(order.id)) throw invalid();
      seen.add(order.id);
      orders.push(order);
    }
    const complete = legacy ? page.length < 100 : !data.has_more;
    if (complete) return { rows: orders, complete };
    const last = page[page.length - 1];
    if (!last?.created_at) throw invalid();
    // A light sync merges below this row by time (workspaceSync.ts mergeOrderPage): its time must be readable.
    if (firstOnly) {
      if (!Number.isFinite(orderInstant(last.created_at))) throw invalid();
      return { rows: orders, complete };
    }
    cursor = { p_before: last.created_at, p_id: last.id };
  }
}
const orderRead = createOrderReadQueue();
export type OrderChangeResult = { order_id: string; status: string; changed?: boolean; summary?: string[]; total?: number; cancelled_by?: string };
/** The order moved on (assigned, out for delivery, closed) after the screen was drawn. */
export const isMovedOn = (error: unknown) => error instanceof ServerError && error.code === "NC409";
// Shipping orders in one call, merged into her list by order id. An older server without the function reads as "none".
async function marketerShippingOrders(): Promise<ShippingOrder[]> {
  const { data, error, status } = await requestRpc("marketer_shipping_orders");
  if (error) {
    if (error.code === "PGRST202" || status === 404) return [];
    throw new ServerError("تعذّر تحميل بيانات الشحن.", false, !status || status >= 500, status, error.code);
  }
  return readShippingOrders(data);
}
async function marketerShippingNotice(order: string): Promise<ShippingNotice | null> {
  const { data, error, status } = await requestRpc("marketer_shipping_notice", { p_order: order });
  if (error) {
    if (error.code === "PGRST202" || status === 404) return null;
    throw new ServerError("تعذّر تحميل إشعار الشحن.", false, !status || status >= 500, status, error.code);
  }
  return readShippingNotice(data);
}
const receiptUrl = (receipt: Pick<ShippingReceipt, "bucket" | "path">): Promise<SignedReceipt> => signedReceiptUrl(client.storage, receipt);
// Shared across quick trips back to registration, including requests still on the wire.
// The result includes current registration availability, so never reuse a settled list on return.
const registration = referenceRead<{ id: string; name: string }[]>(() => false);
export const service = {
  register,
  supervisorCodeCheck,
  marketerShippingOrders,
  marketerShippingNotice,
  receiptUrl,
  changePassword,
  provinces: () => registration.read(() => rpc<{ id: string; name: string }[]>("marketer_register_provinces")),
  profile: (signal?: AbortSignal) => rpc<Profile | null>("staff_my_profile", {}, signal),
  catalog: (signal?: AbortSignal, supervisorSale = supervisorApp) => rpc<Catalog>(supervisorSale ? "supervisor_storefront_catalog" : "commerce_catalog", {}, signal).then(flagOpenPrices),
  /** The change-only catalogue sync (catalogueSync/sync.ts): what changed since her cursor, merged into what she holds;
   *  the old full read above on a server without it. */
  catalogueSync: (state: CatalogueState, options: { supervisorSale: boolean; signal?: AbortSignal; light?: boolean }) =>
    appTiming.measure("catalogue", () => catalogueSync.run(state, options), options.signal),
  orders: orderHistory,
  orderPage: firstOrderPage,
  orderEvents: (order: string) => rpc<OrderEvent[]>("commerce_my_order_events", { p_order: order }),
  orderFollowup: batchCardReads<ReturnType<typeof readOrderFollowup>>(
    (order, signal) => orderRead((activeSignal) => optionalOrderResult(
      () => requestRpc("marketer_order_followup", { p_order: order }, activeSignal), readOrderFollowup,
    ), signal),
    (ids, signal) => orderRead(async () => {
      const { data, error, status } = await requestRpc("marketer_card_followups", { p_orders: ids }, signal);
      if (cardBatchUnavailable(status, error?.code)) return undefined;
      if (error || !data || typeof data !== "object" || Array.isArray(data)) throw Error("تعذّر تحديث تفاصيل الطلب.");
      return Object.fromEntries(Object.entries(data).map(([id, value]) => [id, readOrderFollowup(value)]));
    }, signal),
  ),
  orderRevisions: (order: string, signal?: AbortSignal) => orderRead((activeSignal) => optionalOrderResult(
    () => requestRpc("marketer_order_revisions", { p_order: order }, activeSignal), readOrderRevisions,
  ), signal),
  // With a delivery and payment choice the order goes through the v2 functions (20261202150000); without one, as before.
  // A shipping area always sends one (street, cash): only v2 lets a shipping order go without a street address.
  // `gift`: the basket gift she picked (20261207130000), sent with the items as {"basket_gift": product}.
  quote: (province: string, area: string, items: Item[], options?: OptionsPacket, gift?: string | null, voucher?: string | null, supervisorSale = supervisorApp) =>
    supervisorSale || options
      ? rpc<Quote>(saleRpc(supervisorSale, !!options).quote, { p_province: province, p_area: area, p_items: withRewardVoucher(withBasketGift(withoutConsent(items), gift), voucher), p_options: options ?? {} })
      : rpc<Quote>("commerce_quote_order", {
        p_province: province,
        p_area: area,
        p_items: withRewardVoucher(withBasketGift(withoutConsent(items), gift), voucher),
      }),
  /** What the administration allows at checkout; null when the server does not offer door delivery and Sham Cash yet. */
  checkoutOptions: async (area?: string): Promise<CheckoutOptions | null> => {
    const { data, error, status } = await requestRpc("commerce_checkout_options", { p_area: area || null });
    if (error) {
      if (error.code === "PGRST202" || status === 404) return null;
      throw new ServerError(!status || status >= 500 ? "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة." : error.message, false, !status || status >= 500, status, error.code);
    }
    if (!data || typeof data !== "object") return null;
    const o = data as CheckoutOptions;
    return { door_enabled: o.door_enabled === true, door_fee: Number(o.door_fee) || 0, shamcash_enabled: o.shamcash_enabled === true,
      prepaid_ready: typeof o.prepaid_ready === "boolean" ? o.prepaid_ready : null,
      ...(Array.isArray(o.methods) ? { methods: o.methods.filter((m): m is PaymentMethod => m === "cash" || m === "shamcash_cod" || m === "shamcash_prepaid") } : {}),
      ...(o.fulfillment === "shipping" ? { fulfillment: "shipping" as const, shipping_company: typeof o.shipping_company === "string" ? o.shipping_company : null } : {}) };
  },
  /** The captain's Sham Cash code for her own prepaid order, while it waits for the payment. */
  paymentCode: (order: string) => rpc<PaymentCode>("commerce_order_payment_code", { p_order: order }),
  // Her own ordinary order before delivery starts. Each call carries a request id: a resend after a lost answer
  // returns the first result. A stale status comes back as SQLSTATE NC409 (see isMovedOn).
  editOrder: (request: string, order: string, expected: string, items: { product_id: string; qty: number }[], customer: Customer) =>
    rpc<OrderChangeResult>("marketer_edit_order", { p_request: request, p_order: order, p_expected_status: expected, p_items: items, p_customer: customer }),
  cancelOrder: (request: string, order: string, expected: string, reason: string) =>
    rpc<OrderChangeResult>("marketer_cancel_order", { p_request: request, p_order: order, p_expected_status: expected, p_reason: reason }),
  submit: (payload: Submission, supervisorSale = supervisorApp) => appTiming.measure("submit", async () => {
    const name = saleRpc(supervisorSale, !!payload.p_options).submit;
    // The basket gift travels inside the items, as in the quote: the same packet always sends the same items.
    const body = submissionBody(payload, supervisorSale);
    try {
      if (payload.p_service) return await rpc<string>("express_submit", { ...body, p_supervisor: supervisorSale });
      return await rpc<string>(name, body);
    } catch (error) {
      if (!(error instanceof ServerError) || error.definitive || needsPaymentCheck(payload)) throw error;
      if (payload.p_service) return rpc<string>("express_submit", { ...body, p_supervisor: supervisorSale });
      return rpc<string>(name, body);
    }
  }),
};

const catalogueSync = createCatalogueSync({
  call: (name, args, signal) => rpc<SyncAnswer>(name, args, signal),
  fallback: (signal, supervisorSale) => service.catalog(signal, supervisorSale),
  sleep: (ms, signal) => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
    const stop = () => { clearTimeout(timer); const error = Error("Request cancelled"); error.name = "AbortError"; reject(error); };
    signal?.addEventListener("abort", stop, { once: true });
  }),
  random: Math.random,
  // The order hash natively (Android, iOS) or with WebCrypto (web), off the JS thread that answers her touches.
  digest: (text) => digestStringAsync(CryptoDigestAlgorithm.SHA256, text),
});
