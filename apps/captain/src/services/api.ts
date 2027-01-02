import { checkExpressSnapshot } from "../domain/expressSnapshot";
import { matchingReceipt, type PickupAttempt, type PostedPickup } from "../domain/pickupReceipt";
import type { ExchangeTask, ExchangeCommand } from "../domain/exchanges";
import { diagnostics, attachDiagnosticClient, diagnosticFetch } from "../diagnostics";
import { expectedFailure } from "../domain/errors";
import { inOurWords, readable } from "../domain/server-words";
import "react-native-url-polyfill/auto";
import { createClient, navigatorLock, processLock } from "@supabase/supabase-js";
import type { Session } from "@supabase/supabase-js";
import { config } from "./config";
import { returnProtocol, shippingReference } from "./shippingReference";
import {guardPreviewApi} from "../domain/preview";
import {previewOperations} from "./previewOperations";
import { authStorage, sharedBrowserVault } from "./vault";
import type { IncentiveCelebration, IncentiveHome, IncentivePage, OrdersGroup, SavedMoment } from "../domain/incentives";
import { withBasketGift } from "../../../../packages/naturecare-ui/src/basket.ts";
import type { Digest } from "../../../../captain-live.js";
import type {
  Captain,
  Order,
  Snapshot,
  Subscription,
  Statement,
  OrderEvent,
  Status,
  Workbench,
  WithdrawalBook,
  HandoffCandidate,
  CatalogProduct,
  SalesSummary,
  Stock,
  PaymentBreakdown,
  PaymentMethod,
} from "../domain/types";
import { loginId, validatePriceRequest } from "../domain/model";
import { validStockPage, type MovementPage, type StockFilters, type StockPage } from "../domain/stock";
import { validPack, type PackAction, type PackState } from "../domain/packs";
import type { InvoiceProduct, StockInvoice, StockInvoiceDetails, invoicePayload } from "../domain/inventory";
import type { TransferRow, TransferDetails, receiptPayload } from "../domain/transfers";
import type { PeerContext, PeerPage, PeerDetails, PeerFilters, PeerKind, PeerPreferences, StockRequestContext, StockRequestPage, StockRequestDetails } from "../domain/peer-transfers";
import type { PeerProofIntent, PeerProofRecord } from "../domain/peer-proofs";
import type { MethodQuote, ShippingCompany, ShippingContactOutcome, ShippingDue } from "../domain/shipping";
import { validateShippingReceipt, type ReassignCandidates, type ShippingReceipt, type ShippingSettings, type ShippingSettingsSave, type ShippingReceiptIntent, type ShippingReceiptKind, type ShippingStock } from "../domain/shipping-stock";
import type { FeeSchedule, FeeTier } from "../domain/shipping-fees";
import * as FileSystem from "expo-file-system/legacy";
import { Buffer } from "buffer";
import { randomUUID } from "expo-crypto";
import { Platform } from "react-native";
import type { ConfirmResult, StockHold, SupplyReport, SupplyRequestRecord } from "../domain/supply";
import Constants from "expo-constants";
import { createAppTiming } from "@naturecare/ui/src/app-timing";
import { limitedFetch } from "@naturecare/ui/src/limited-fetch";
import { validWaitGroups } from "../domain/wait-supply";
import type {
  AccountOverview, CustodyLog, CustodyRow, Decision, DecisionReason, Followup, Operations, PickupPage, PickupState, PostponeReason,
  Round, RoundSummary, StatementDoc, CaptainSettings, Change,
} from "../domain/operations34";
import type { countPayload } from "../domain/round-count";
import { validDepositPage, type InvestDepositPage, type InvestDepositReceipt, type InvestDepositRow, type InvestDepositState } from "../domain/invest-deposits";
import { submitPayload, validRequestsPage, type PaymentProof, type PaymentRequestRow, type PaymentRequestsPage, type RequestDraft } from "../domain/payment-requests";
import { validCarrierOrders, validCarrierOverview, validCarrierPayments, type CarrierOrder, type CarrierPayment, type CarrierTab, type FlagKind } from "../domain/carrier-accounts";

import type { TsaIntent } from "@naturecare/ui/src/shamCash";
type TsaInput = { sender: string } | { id: string; tx?: string } | { order_id: string }
  | { kind: "sale"; id: string; order_id: string; amount: number }
  | { kind: "captain"; source: "personal" | "other"; id: string; amount: number; scope: "shipping" | "delivery" };
export type PaymentResult = { tsa_managed?: boolean; order_id: string; order_no: number; method: PaymentMethod; status: "due" | "awaiting" | "paid"; changed?: boolean; paid_at?: string | null;
  fulfillment?: "shipping"; collection_fee?: number | null };
/** A refusal that carries what changed (an order revision, a round), so the screen can show the difference. */
export { expectedFailure };
export class ConflictError extends Error {
  constructor(message: string, readonly detail: { code: string; revision?: number; total?: number }) { super(message); }
}
const localPeerReview = process.env.EXPO_PUBLIC_PEER_REVIEW === "1" && config.preview
  && ["127.0.0.1", "localhost"].includes(new URL(config.supabaseUrl).hostname);
export const client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
  global: {fetch:limitedFetch(diagnosticFetch)},
  auth: {
    storage: localPeerReview ? undefined : authStorage,
    storageKey: localPeerReview ? "sb-peer-acceptance-auth" : config.sessionNamespace ? config.sessionNamespace + "-captain-auth" : "sb-captain-native-auth",
    autoRefreshToken: true,
    persistSession: !localPeerReview,
    detectSessionInUrl: false,
    // A tab and an installed window can share the same rotating refresh token.
    lock: sharedBrowserVault && globalThis.navigator?.locks ? navigatorLock : processLock,
  },
});
attachDiagnosticClient(client);
const appTiming = createAppTiming("captain", Platform.OS, Constants.expoConfig?.version);
appTiming.bind(client);
export class AccessError extends Error {}
export class NetworkError extends Error {}
/** The server does not have it yet. */
export class MissingError extends Error { code = "PGRST202"; }
/** A refusal the investment section tells by its SQLSTATE (server contract, section 1): NC409, the record changed since
 *  it was read (reload, show the new state, let the captain decide again); NC403, the section or the channel is off. */
export class RefusalError extends Error {
  constructor(message: string, readonly code: "NC409" | "NC403") { super(message); }
}
// The offline ledger and the old-server cash calculation both need the whole history.
// Page with the exact database timestamp (including microseconds) plus its UUID tie breaker.
async function paymentHistory(captainId: string) {
  const size = 250, rows: { id: string; created_at: string }[] = [];
  let cursor = "";
  for (;;) {
    let query = client.from("captain_payments").select("id,amount,note,created_at,kind,wallet_order_id")
      .eq("captain_id", captainId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(size);
    if (cursor) query = query.or(cursor);
    const result = await query;
    if (result.error) return result;
    rows.push(...result.data);
    if (result.data.length < size) return { ...result, data: rows };
    const last = rows[rows.length - 1];
    const next = `created_at.lt.${last.created_at},and(created_at.eq.${last.created_at},id.lt.${last.id})`;
    if (next === cursor) throw Error("تعذر إكمال قراءة الدفعات.");
    cursor = next;
  }
}
function unwrap<T>(result: { data: T | null; error: any; status?: number }): T {
  if (result.error) {
    if (!expectedFailure(result.error, result.status)) diagnostics.capture(result.error,{category:"api_failure"});
    if (/network|fetch|timeout|connection/i.test(result.error.message || ""))
      throw new NetworkError("تعذّر الاتصال بالخادم");
    if (["401", "403", "42501", "PGRST301"].includes(String(result.error.code)))
      throw new AccessError("انتهت صلاحية الوصول؛ أعد تسجيل الدخول");
    let detail: any;
    try { detail = result.error.details ? JSON.parse(result.error.details) : undefined; } catch { detail = undefined; }
    const said = readable(inOurWords(result.error.message || "")) || "تعذّر تنفيذ العملية";
    if (detail?.code) throw new ConflictError(said, detail);
    const state = String(result.error.code);
    if (state === "NC409" || state === "NC403") throw new RefusalError(said, state);
    if (missing(result.error)) throw new MissingError("غير متاح بعد. يظهر هنا بعد تحديث الخادم.");
    throw Error(said);
  }
  return result.data as T;
}
/** Features newer than the server answer "not found": the app keeps working without them. */
// On hand comes from the stock table; reserved and the image from captain_stock when the server has it.
type Levels = { rows: { product_id: string; reserved: number; image: string | null; category?: string | null; barcode?: string | null }[] };
function withLevels(stock: Stock[], levels?: Levels) {
  if (!levels?.rows) return stock;
  const by = new Map(levels.rows.map((r) => [r.product_id, r]));
  return stock.map((s) => {
    const l = s.product_id ? by.get(s.product_id) : undefined;
    return l ? { ...s, reserved: Math.max(0, Number(l.reserved) || 0), image: l.image, category: l.category ?? null, barcode: l.barcode ?? null } : { ...s, reserved: 0 };
  });
}
/** The last deposits page the snapshot read, kept per captain (see `investDeposits` in the snapshot). */
let lastInvestDeposits: { captain: string; page: InvestDepositPage } | null = null;
function optional<T>(result: { data: T | null; error: any }): T | undefined {
  return result.error && missing(result.error) ? undefined : unwrap(result);
}
/** A 3.4 server answers with an object of lists; anything else means the server is not updated yet. */
function validOps(o: Operations | undefined) {
  return o && typeof o === "object" && !Array.isArray(o) && Array.isArray(o.followups) && Array.isArray(o.revisions) && Array.isArray(o.decisions)
    ? { ...o, settings: o.settings && typeof o.settings === "object" && !Array.isArray(o.settings) ? o.settings : {} } : undefined;
}
type ExtraRows = { data: any; error: any }[];
/** The small reads beside the order list (about 3 KB): read with every full load, and alone as the "extras" lane when a
 *  live signal or the 15-minute safety check says one of them may have moved (docs/captain-realtime-performance.ar.md). */
function extraReads(): Promise<ExtraRows> {
  return Promise.all([
    client.rpc("captain_workbench"),
    client.rpc("captain_withdrawals"),
    client.rpc("captain_stock"),
    client.rpc("captain_operations"),
    client.rpc("peer_transfer_page", { p_filters: { direction: "incoming", status: "open" }, p_offset: 0 }),
    client.rpc("peer_stock_request_page", { p_filters: { direction: "incoming", status: "requested" }, p_offset: 0 }),
    client.rpc("captain_stock_holds"),
    client.rpc("captain_invest_deposits", { p_state: "open", p_offset: 0 }),
    client.rpc("captain_wait_supply"),
    client.rpc("exchange_api", { p_action: "count", p_data: { role: "captain" } }),
  ]) as Promise<ExtraRows>;
}
function extraFields(extras: ExtraRows, captainId: string) {
  return {
    exchangeAttention: Number.isSafeInteger(extras[9]?.data) ? (extras[9].data as number) : undefined,
    workbench: optional<Workbench>(extras[0]),
    withdrawals: optional<WithdrawalBook>(extras[1]),
    operations: validOps(optional<Operations>(extras[3])),
    peerAttention: Number(optional<PeerPage>(extras[4])?.attention || 0) + Number(optional<StockRequestPage>(extras[5])?.total || 0),
    peerAvailable: optional<PeerPage>(extras[4]) !== undefined,
    // Orders waiting for stock; absent on a server without stock holds.
    holds: (() => { try { const h = optional<StockHold[]>(extras[6]); return Array.isArray(h) ? h : undefined; } catch { return undefined; } })(),
    // Investment wallet deposits waiting for him; absent on a server without the section or when it is off. When
    // only this optional read fails, the last page read for the same captain stays: a cash task he was shown must
    // not vanish from the app because one request was lost.
    investDeposits: (() => {
      try {
        const page = validDepositPage(optional<InvestDepositPage>(extras[7]));
        lastInvestDeposits = page ? { captain: captainId, page } : null;
        return page;
      } catch (e) {
        if (e instanceof RefusalError && e.code === "NC403") { lastInvestDeposits = null; return undefined; }
        return lastInvestDeposits?.captain === captainId ? lastInvestDeposits.page : undefined;
      }
    })(),
    // Orders the marketer confirmed «بانتظار التوفّر» and where their products come from; absent on a server without
    // product availability (or when only this read fails: the holds still mark those orders).
    waitSupply: (() => { try { return validWaitGroups(optional<unknown>(extras[8])); } catch { return undefined; } })(),
  };
}
// The same columns as paymentHistory() above.
const payColumns = "id,amount,note,created_at,kind,wallet_order_id";
const priceColumns = "id,order_id,status,old_total,new_total,reason,admin_note,created_at,decided_at";
const orderColumns = "*,order_items(id,product_id,qty,unit_price,list_price,offer,products(name,pack_of,pack_size))";
/** The live controller's catch-up digest; null on a server without it (the app then keeps its 20 s refresh). */
export class LiveMissing extends Error { code = "PGRST202"; }
const missing = (e: any) => ["PGRST202", "42883", "404"].includes(String(e?.code)) || /could not find the function/i.test(e?.message || "");
// One server per app build. Its checked-return capability is independent of user data.
const returns = returnProtocol();
export const originalShipping = () => config.quickPreview || returns.original();
type SettingsResponse = { checked_return?: boolean; revision: string; display?: Record<string, string>; live: Record<string, string> };
let appearance: { scope: string; revision: string; display: Record<string, string> } | undefined;
let referenceEpoch = 0;
export const shippingAreasSource = shippingReference<ShippingSettings, ShippingSettingsSave>(async (save) =>
  unwrap<ShippingSettings>(await client.rpc("captain_shipping_settings", { p_save: save ?? null })));
const carriers = shippingReference<ShippingCompany[], never>(async () =>
  unwrap<ShippingCompany[]>(await client.rpc("shipping_company_lookup")));
export function clearCaptainReferences() {
  referenceEpoch++;
  appearance = undefined;
  shippingAreasSource.invalidate();
  carriers.invalidate();
}
export function refreshCarriers() {
  carriers.invalidate();
}
async function loadSettings(scope: string) {
  const request = ++referenceEpoch;
  const previous = appearance?.scope === scope ? appearance : undefined;
  const result = await client.rpc("captain_reference_settings", { p_known: previous?.revision ?? null });
  if (result.error && missing(result.error)) {
    const direct = await client.from("settings").select("key,value");
    if (request === referenceEpoch && !direct.error) returns.beforeMigration(result);
    return direct;
  }
  const settings = unwrap<SettingsResponse | null>(result);
  if (!settings) throw new Error("تعذّر تأكيد إعدادات الكابتن");
  const { revision, live, display, checked_return } = settings;
  const fields = display ?? (previous?.revision === revision ? previous.display : undefined);
  if (!fields || !live) throw new Error("تعذّر تأكيد إعدادات الكابتن");
  returns.confirm(checked_return);
  if (request === referenceEpoch) appearance = { scope, revision, display: fields };
  return { data: Object.entries({ ...fields, ...live }).map(([key, value]) => ({ key, value })), error: null };
}
const methods = {
  async orderReplies() {
    return unwrap<import("@naturecare/ui/src/orderConfirmation").ReplyList>(await client.rpc("express_replies",{p_captain:true}));
  },
  async watchedOrder(ticket: string) {
    return unwrap<import("../domain/customerReply").WatchedOrder>(
      await client.rpc("express_watch", { p_ticket: ticket }),
    );
  },
  async confirmationLink(order:string,revision:number,mode:"captain"|"whatsapp",consent=false,reason?:string) {
    return unwrap<import("@naturecare/ui/src/orderConfirmation").OrderLink>(await client.rpc("express_order_link",{p_order:order,p_revision:revision,p_mode:mode,p_consent:consent,p_reason:reason??null}));
  },
  async deliveryAction(order:string,revision:number,action:string,data:Record<string,unknown>) {
    return unwrap<{remaining?:number}>(await client.rpc("express_staff",{p_order:order,p_revision:revision,p_action:action,p_data:data}));
  },
  async express(action:string, data:Record<string,unknown>) {
    return checkExpressSnapshot(unwrap<import("../ui/useExpress").ExpressSnapshot>(await client.rpc("express_captain",{p_action:action,p_data:data})));
  },
  async peerStockRequestContext(provider?: string, search = "") {
    return unwrap<StockRequestContext>(await client.rpc("peer_stock_request_context", { p_provider: provider || null, p_search: search }));
  },
  async peerStockRequestPage(filters: Record<string, unknown> = {}, offset = 0) {
    return unwrap<StockRequestPage>(await client.rpc("peer_stock_request_page", { p_filters: filters, p_offset: offset }));
  },
  async peerStockRequestDetails(id: string) {
    return unwrap<StockRequestDetails>(await client.rpc("peer_stock_request_details", { p_id: id }));
  },
  async peerStockRequestAction(id: string, request: string, revision: number, action: string, payload: Record<string, unknown> = {}) {
    return unwrap<Pick<StockRequestDetails, "id" | "reference" | "status" | "revision">>(await client.rpc("peer_stock_request_action", {
      p_id: id, p_request: request, p_revision: revision, p_action: action, p_payload: payload,
    }));
  },
  async peerPreferences(captain?: string, favorite?: boolean) {
    return unwrap<PeerPreferences>(await client.rpc("peer_transfer_preferences", { p_captain: captain || null, p_favorite: favorite ?? null }));
  },
  async peerRepeatContext(id: string) {
    return unwrap<PeerContext>(await client.rpc("peer_transfer_repeat_context", { p_id: id }));
  },
  async peerProofs(transfer: string) {
    return unwrap<PeerProofRecord[]>(await client.rpc("peer_proof_list", { p_transfer: transfer }));
  },
  async peerProofIntent(transfer: string, request: string, file: { name: string; mimeType: string; size: number }) {
    return unwrap<PeerProofIntent>(await client.rpc("peer_proof_intent", {
      p_transfer: transfer, p_request: request, p_name: file.name, p_mime: file.mimeType, p_size: file.size,
    }));
  },
  async peerProofConfirm(id: string) {
    return unwrap<PeerProofRecord>(await client.rpc("peer_proof_confirm", { p_id: id }));
  },
  async peerContext(kind: PeerKind, search = "") {
    return unwrap<PeerContext>(await client.rpc("peer_transfer_context", { p_kind: kind, p_search: search }));
  },
  async peerPage(filters: PeerFilters = {}, offset = 0) {
    return unwrap<PeerPage>(await client.rpc("peer_transfer_page", { p_filters: filters, p_offset: offset }));
  },
  async peerDetails(id: string) {
    return unwrap<PeerDetails>(await client.rpc("peer_transfer_details", { p_id: id }));
  },
  async peerAction(id: string, request: string, revision: number, action: string, payload: Record<string, unknown> = {}) {
    return unwrap<Pick<PeerDetails, "id" | "reference" | "revision" | "status">>(await client.rpc("peer_transfer_action", {
      p_id: id, p_request: request, p_revision: revision, p_action: action, p_payload: payload,
    }));
  },
  /** null when the server has no Club yet (older acceptance or preview stacks). */
  // Door delivery and Sham Cash (20261202150000). A server without them answers "not found": null / undefined.
  /** The captain sees only his single authorized request. No provider key or log reaches this device. */
  async tsaPayment(action: "link" | "create" | "get" | "sent" | "cancel" | "forgot", input: TsaInput) {
    if (action === "link") {
      unwrap<{ requested: boolean }>(await client.rpc("tsa_payment", { p_action: action, p_input: input }));
      return null;
    }
    return unwrap<TsaIntent | null>(await client.rpc("tsa_payment", { p_action: action, p_input: input }));
  },
  async confirmPayment(order: string, request: string) {
    return unwrap<PaymentResult>(await client.rpc("captain_confirm_payment", { p_order: order, p_request: request }));
  },
  /** What a change of method would do to the order: fee and total before and after (server 20261202220000). */
  async paymentMethodQuote(order: string, method: PaymentMethod) {
    return unwrap<MethodQuote>(await client.rpc("captain_payment_method_quote", { p_order: order, p_method: method }));
  },
  async changePaymentMethod(order: string, method: PaymentMethod, note: string, request: string) {
    return unwrap<PaymentResult>(await client.rpc("captain_change_payment_method", { p_order: order, p_method: method, p_note: note.trim() || null, p_request: request }));
  },
  async paymentAccount() {
    return optional<{ code: string; account_name: string | null } | null>(await client.rpc("captain_payment_account")) ?? null;
  },
  async paymentBreakdown(from: string, to: string) {
    return optional<PaymentBreakdown>(await client.rpc("captain_payment_breakdown", { p_from: from || null, p_to: to || from || null }));
  },
  /** Investment wallet deposits assigned to this captain, one state at a time (contract section 4). null: the server
   *  has no investment section yet, or the section is switched off: the app then behaves exactly as before it. */
  async investDeposits(state: InvestDepositState = "open", offset = 0): Promise<InvestDepositPage | null> {
    let page: unknown;
    try {
      page = optional<InvestDepositPage>(await client.rpc("captain_invest_deposits", { p_state: state, p_offset: offset }));
    } catch (e) {
      if (e instanceof RefusalError && e.code === "NC403") return null;
      throw e;
    }
    return validDepositPage(page) ?? null;
  },
  /** The cash actually taken, at the revision he read. The server credits the wallet and raises his custody by that
   *  amount once; the same call again (after a lost reply) returns the same receipt. */
  async confirmInvestDeposit(id: string, revision: number, received: number, reason: string | null) {
    return unwrap<InvestDepositReceipt>(await client.rpc("captain_confirm_invest_deposit", { p_id: id, p_revision: revision, p_received: received, p_reason: reason }));
  },
  // «حوافز التوصيل» (reference 2.62): the cycle's tier, amounts and statement (the latest cycle unless one is named), the
  // orders that move the ratio, and the one-time celebration per tier. With no cycle yet the state is "inactive".
  // null: the server has no incentives yet (an older database); the entry then stays hidden.
  async incentives(cycle?: string | null): Promise<IncentiveHome | null> {
    const home = optional<IncentiveHome>(await client.rpc("captain_incentives", { p_cycle: cycle || null }));
    return home && typeof home === "object" && typeof home.state === "string" && Array.isArray(home.history) ? home : null;
  },
  async incentiveOrders(cycle: string, group: OrdersGroup, offset = 0, limit = 50): Promise<IncentivePage | null> {
    const page = optional<IncentivePage>(await client.rpc("captain_incentive_orders", { p_cycle: cycle, p_group: group, p_limit: limit, p_offset: offset }));
    return page && Array.isArray(page.items) ? page : null;
  },
  /** Claims the pending celebration for this device for two minutes; null when nothing is due (or an older server). */
  async incentiveCelebration(device: string): Promise<IncentiveCelebration | null> {
    const c = optional<IncentiveCelebration | null>(await client.rpc("captain_incentive_celebration", { p_device: device }));
    return c && typeof c === "object" && c.tier ? c : null;
  },
  /** Marks the tier (and any lower one still pending in this cycle) as shown: no device shows it again. */
  async incentiveCelebrationSeen(cycle: string, tier: string, device: string) {
    return optional<unknown>(await client.rpc("captain_incentive_celebration_seen", { p_cycle: cycle, p_tier: tier, p_device: device }));
  },
  /** «أنقذت طلباً اليوم»: today's saved orders not shown yet, claimed for this device; null when none (or an older server). */
  async savedOrder(device: string): Promise<SavedMoment | null> {
    const m = optional<SavedMoment | null>(await client.rpc("captain_saved_order", { p_device: device }));
    return m && typeof m === "object" && m.count > 0 && Array.isArray(m.orders) ? m : null;
  },
  /** Shown on this device is shown on all of them. */
  async savedOrderSeen(device: string) {
    return optional<unknown>(await client.rpc("captain_saved_order_seen", { p_device: device }));
  },
  /** Safe to repeat with the same request id: the server keeps one open objection per order. */
  async incentiveObjection(cycle: string, order: string, note: string, request: string) {
    return unwrap<unknown>(await client.rpc("captain_incentive_objection", { p_cycle: cycle, p_order: order, p_note: note, p_request: request }));
  },
  // «تسجيل دفعة»: a transfer to the company or a work expense, confirmed by the administration before it leaves his
  // balance (captain_payment_request_submit). The photo goes intent -> storage -> confirm, like the shipping notice.
  /** null: the server has no payment requests yet (an older database); the entry then stays hidden. */
  async paymentRequests(): Promise<PaymentRequestsPage | null> {
    const page = optional<PaymentRequestsPage>(await client.rpc("captain_payment_requests", { p_status: null, p_limit: 100 }));
    return page == null ? null : validRequestsPage(page) ?? null;
  },
  /** Safe to repeat with the same id after a lost reply: the server returns the request it already holds. */
  async submitPaymentRequest(id: string, draft: RequestDraft, proofId: string | null) {
    return unwrap<PaymentRequestRow>(await client.rpc("captain_payment_request_submit", submitPayload(id, draft, proofId)));
  },
  async cancelPaymentRequest(id: string) {
    return unwrap<PaymentRequestRow>(await client.rpc("captain_payment_request_cancel", { p_id: id }));
  },
  /** intent -> storage upload -> confirm for one photo; the same `request` again retries the same photo safely. */
  async uploadPaymentProof(file: { uri: string; file?: File; name: string; mimeType: string; size: number }, request: string): Promise<PaymentProof> {
    const checked = validateShippingReceipt(file);
    const intent = unwrap<{ id: string; bucket: string; path: string; confirmed: boolean }>(await client.rpc("captain_payment_proof_intent",
      { p_request: request, p_name: checked.name, p_mime: checked.mimeType, p_size: checked.size }));
    if (!intent.confirmed) {
      let bytes: ArrayBuffer;
      if (Platform.OS === "web") bytes = file.file ? await file.file.arrayBuffer() : await (await fetch(file.uri)).arrayBuffer();
      else {
        const encoded = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
        bytes = Uint8Array.from(Buffer.from(encoded, "base64")).buffer;
      }
      if (bytes.byteLength !== checked.size) throw Error("تغيّر حجم الصورة؛ اختر الصورة من جديد.");
      const uploaded = await client.storage.from(intent.bucket).upload(intent.path, bytes, { contentType: checked.mimeType, upsert: false });
      if (uploaded.error && !["409", "Duplicate"].includes(String((uploaded.error as { statusCode?: string }).statusCode)) && !/already exists|duplicate/i.test(uploaded.error.message)) throw uploaded.error;
    }
    return unwrap<PaymentProof>(await client.rpc("captain_payment_proof_confirm", { p_id: intent.id }));
  },
  /** A short-lived link to view his own photo, from this project only. */
  async paymentProofUrl(proof: PaymentProof) {
    const result = await client.storage.from(proof.bucket).createSignedUrl(proof.path, 120);
    if (result.error || !result.data?.signedUrl) throw result.error || Error("تعذّر فتح الصورة.");
    const target = new URL(result.data.signedUrl);
    if (target.origin !== new URL(config.supabaseUrl).origin) throw Error("رابط الصورة غير صالح.");
    return target.href;
  },
  async declineInvestDeposit(id: string, revision: number, reason: string) {
    return unwrap<InvestDepositRow>(await client.rpc("captain_decline_invest_deposit", { p_id: id, p_revision: revision, p_reason: reason }));
  },
  async exchangeNotice(event: string, exchange: string) {
    return unwrap<ExchangeTask | null>(await client.rpc("captain_exchange_notice", {
      p_notice: event, p_exchange: exchange,
    }));
  },
  async exchangeTasks(offset = 0) {
    const rows = optional<ExchangeTask[]>(await client.rpc("exchange_api", {
      p_action: "list", p_data: { role: "captain", offset },
    }));
    if (!Array.isArray(rows)) throw Error("مهام التبديل غير متاحة حاليًا.");
    return rows;
  },
  async executeExchange(command: ExchangeCommand) {
    return unwrap<ExchangeTask>(await client.rpc("exchange_api", {
      p_action: command.action, p_data: command.data,
    }));
  },
  async clubRewards(){const rows=optional<import("../domain/club").ClubRewardTask[]>(await client.rpc("captain_club_rewards"));return rows===undefined?null:rows;},
  async deliverClubReward(claim:string,revision:number){return unwrap<import("../domain/club").ClubRewardTask>(await client.rpc("club_reward_action",{p_claim:claim,p_revision:revision,p_action:"deliver"}));},
  // ───── Captain 3.4 ─────
  async operations() {
    return validOps(optional<Operations>(await client.rpc("captain_operations")));
  },
  async accountOverview(from?: string, to?: string) {
    const o = unwrap<AccountOverview>(await client.rpc("captain_account_overview", { p_from: from || null, p_to: to || from || null }));
    if (!o || typeof o !== "object" || !o.flow || !o.orders || !Array.isArray(o.recent)) throw Error("تعذّر قراءة المركز المالي من الخادم");
    return o;
  },
  // ───── «الشحن والتسوية»: his accounts with the shipping companies ─────
  async carrierOverview() {
    const o = validCarrierOverview(unwrap<unknown>(await client.rpc("captain_carrier_overview")));
    if (!o) throw Error("تعذّر قراءة حسابات الشحن من الخادم");
    return o;
  },
  async carrierOrders(f: { state: CarrierTab | "received" | "all"; company?: string | null; search?: string; offset?: number }) {
    const p = validCarrierOrders(unwrap<unknown>(await client.rpc("captain_carrier_orders", {
      p_filters: { state: f.state === "payments" ? "all" : f.state, company: f.company || "", search: f.search || "", offset: f.offset || 0 },
    })));
    if (!p) throw Error("تعذّر قراءة طلبات الشحن من الخادم");
    return p;
  },
  async recordCarrierPayment(p: { request: string; company: string; receivedOn: string; received: number; items: { order_id: string; fee?: number | null }[]; note: string }) {
    return unwrap<CarrierPayment>(await client.rpc("captain_record_carrier_payment", {
      p_request: p.request, p_company: p.company, p_received_on: p.receivedOn, p_received: p.received, p_items: p.items, p_note: p.note || null,
    }));
  },
  /** A page of 50 payments from `offset`, newest first, with their count when the server sends one. */
  async carrierPayments(company?: string | null, offset = 0) {
    const page = validCarrierPayments(unwrap<unknown>(await client.rpc("captain_carrier_payments", { p_company: company || null, p_offset: offset })));
    if (!page) throw Error("تعذّر قراءة دفعات الشحن من الخادم");
    return page;
  },
  async carrierPayment(id: string) {
    return unwrap<CarrierPayment>(await client.rpc("captain_carrier_payment", { p_id: id }));
  },
  async voidCarrierPayment(id: string, reason: string) {
    return unwrap<CarrierPayment>(await client.rpc("captain_void_carrier_payment", { p_id: id, p_reason: reason }));
  },
  /** Marks a parcel lost or disputed with its company (or changes the mark); the order as the lists show it. */
  async flagCarrierOrder(order: string, kind: FlagKind, note: string) {
    return unwrap<CarrierOrder>(await client.rpc("captain_flag_carrier_order", { p_order: order, p_kind: kind, p_note: note }));
  },
  async clearCarrierFlag(order: string, note: string) {
    return unwrap<CarrierOrder>(await client.rpc("captain_clear_carrier_flag", { p_order: order, p_note: note || null }));
  },
  async custodyLog(q: { from?: string; to?: string; kind?: string | null; direction?: "in" | "out" | null; search?: string; desc?: boolean; offset?: number; limit?: number }) {
    return unwrap<CustodyLog>(await client.rpc("captain_custody_log", {
      p_from: q.from || null, p_to: q.to || q.from || null, p_kind: q.kind || null, p_direction: q.direction || null,
      p_search: q.search || "", p_desc: !!q.desc, p_offset: q.offset || 0, p_limit: q.limit || 50,
    }));
  },
  async custodyEntry(seq: number) {
    return unwrap<CustodyRow>(await client.rpc("captain_custody_entry", { p_seq: seq }));
  },
  async issueStatement(from: string, to: string, kind: StatementDoc["kind"]) {
    return unwrap<StatementDoc>(await client.rpc("captain_issue_statement", { p_from: from, p_to: to, p_kind: kind }));
  },
  async pickups(state: PickupState | "all", offset = 0) {
    const p = optional<PickupPage>(await client.rpc("captain_pickups", { p_state: state, p_offset: offset }));
    return p && typeof p === "object" && Array.isArray(p.rows) ? p : undefined;
  },
  async saveSettings(data: Record<string, unknown>) {
    return unwrap<CaptainSettings>(await client.rpc("captain_save_settings", { p_data: data }));
  },
  async setCallReminder(order: string, due: Date, request: string, version?: number) {
    return unwrap<Followup>(await client.rpc("captain_set_call_reminder", { p_order: order, p_due: due.toISOString(), p_request: request, p_expected_version: version ?? null }));
  },
  async cancelFollowup(id: string, version?: number) {
    return unwrap<Followup>(await client.rpc("captain_cancel_followup", { p_id: id, p_expected_version: version ?? null }));
  },
  async snoozeFollowup(id: string, minutes: number) {
    return unwrap<Followup>(await client.rpc("captain_snooze_followup", { p_id: id, p_minutes: minutes }));
  },
  async postponeOrder(p: { order: string; reason: PostponeReason; note: string; shared: string; from: Date; to: Date; remind: Date; confirmed: boolean; request: string; version?: number }) {
    return unwrap<Followup>(await client.rpc("captain_postpone_order", {
      p_order: p.order, p_reason: p.reason, p_note: p.note || null, p_shared_note: p.shared || null, p_deliver_from: p.from.toISOString(),
      p_deliver_to: p.to.toISOString(), p_remind_at: p.remind.toISOString(), p_confirmed: p.confirmed, p_request: p.request,
      p_expected_version: p.version ?? null,
    }));
  },
  async resumeOrder(order: string) {
    return unwrap<Followup>(await client.rpc("captain_resume_order", { p_order: order }));
  },
  async followupOutcome(id: string, outcome: "agreed" | "no_answer" | "call_again" | "cancel_requested", note: string, next: Date | null, version?: number) {
    return unwrap<Followup>(await client.rpc("captain_followup_outcome", { p_id: id, p_outcome: outcome, p_note: note || null, p_next_due: next ? next.toISOString() : null, p_expected_version: version ?? null }));
  },
  async orderRevisions(order: string) {
    return unwrap<{ revision: number; seen: number | null; revisions: { revision: number; actor_kind: string; actor_name: string; reason?: string | null; changes: Change[]; at: string }[] }>(
      await client.rpc("captain_order_revisions", { p_order: order }));
  },
  async ackRevision(order: string, revision: number) {
    return unwrap(await client.rpc("captain_ack_revision", { p_order: order, p_revision: revision }));
  },
  /** Delivery that the server refuses when the order changed after the captain last saw it. */
  async deliver(order: string, revision: number | undefined, note: string, total: number) {
    if (!Number.isSafeInteger(revision) || revision === undefined || revision < 1)
      throw Error("حدّث الطلب وراجع بياناته قبل تأكيد التسليم.");
    const r = await client.rpc("captain_deliver_order", { p_order: order, p_expected_revision: revision, p_note: note.trim() || null });
    if (r.error && (["PGRST202", "42883"].includes(String(r.error.code)) || /could not find the function/i.test(r.error.message || "")))
      throw Error("تعذّر التحقق من نسخة الطلب. راجع حالته قبل إعادة التأكيد ولا تُعِد التحصيل.");
    const actual = unwrap<{ status: string; revision: number; owed?: number; total?: number; delivered_at?: string }>(r);
    if (!actual || actual.status !== "delivered" || actual.revision !== revision ||
        (actual.total !== undefined && Number(actual.total) !== Number(total)))
      throw new ConflictError("راجع حالة الطلب والمبلغ المسجّل قبل أي تحصيل.", { code: "revision_changed", revision: actual?.revision });
    return actual;
  },
  // Shipping orders (a shipping company delivers and collects the cash). The server decides every transition.
  async shippingCompanies() {
    if (!returns.enabled()) return unwrap<ShippingCompany[]>(await client.rpc("shipping_company_lookup"));
    return carriers.read();
  },
  /** Contact step. outcome: no_answer | closed | other (note required) | confirmed (needs infoOk and amountOk) | reopen (note required) | cancel (note required). */
  async shippingContact(order: string, outcome: ShippingContactOutcome, note: string, infoOk = false, amountOk = false) {
    return unwrap(await client.rpc("shipping_contact", { p_order: order, p_outcome: outcome, p_note: note.trim() || null, p_info_ok: infoOk, p_amount_ok: amountOk }));
  },
  /** Hand-over to the company: waybill plus the id of a confirmed receipt (kind "handoff"; see uploadShippingReceipt). */
  async shippingHandoff(order: string, waybill: string, receiptId: string, note: string) {
    return unwrap(await client.rpc("shipping_handoff", { p_order: order, p_waybill: waybill.trim(), p_receipt: receiptId, p_note: note.trim() || null }));
  },
  async shippingProgress(order: string, stage: "in_transit" | "arrived" | "delivery_failed", note: string) {
    return unwrap(await client.rpc("shipping_progress", { p_order: order, p_stage: stage, p_note: note.trim() || null }));
  },
  async shippingDeliver(order: string, note: string) {
    return unwrap(await client.rpc("shipping_deliver", { p_order: order, p_note: note.trim() || null }));
  },
  async shippingStartReturn(order: string, note: string) {
    return unwrap(await client.rpc("shipping_start_return", { p_order: order, p_note: note.trim() || null }));
  },
  async checkedReturn(order: string, company: ShippingCompany, bearer: "naturecare" | "captain", loss: number, note: string) {
    if (!company.return_loss_bearer) throw new Error("راجع شركة الشحن قبل تأكيد المرتجع.");
    const result = await client.rpc("captain_checked_return", { p_order: order, p_company: company.id,
      p_default: company.return_loss_bearer, p_bearer: bearer, p_loss: loss, p_note: note.trim() || null });
    if (result.error && missing(result.error)) throw new Error("تعذّر تأكيد جهة تحمّل الخسارة. حاول بعد تحديث الخادم.");
    return unwrap(result);
  },
  async shippingReceiveReturn(order: string, bearer: "naturecare" | "captain", loss: number, note: string) {
    return unwrap(await client.rpc("shipping_receive_return", { p_order: order, p_bearer: bearer, p_loss: loss, p_note: note.trim() || null }));
  },
  // Shipping notice photo (private bucket "shipping-receipts"), same contract as the peer proofs.
  async shippingReceiptIntent(order: string, request: string, name: string, mime: string, size: number, kind: ShippingReceiptKind = "handoff") {
    return unwrap<ShippingReceiptIntent>(await client.rpc("shipping_receipt_intent", { p_order: order, p_request: request, p_name: name, p_mime: mime, p_size: size, p_kind: kind }));
  },
  async shippingReceiptConfirm(id: string) {
    return unwrap<ShippingReceipt>(await client.rpc("shipping_receipt_confirm", { p_id: id }));
  },
  async shippingReceiptList(order: string) {
    return unwrap<ShippingReceipt[]>(await client.rpc("shipping_receipt_list", { p_order: order }));
  },
  /** intent -> storage upload -> confirm, for a local file (uri, plus `file` on web when the picker gives one). Returns the
   *  confirmed receipt. Pass the same `request` again to retry the same photo safely (the server is idempotent per request). */
  async uploadShippingReceipt(order: string, file: { uri: string; file?: File; name: string; mimeType: string; size: number }, kind: ShippingReceiptKind = "handoff", request?: string): Promise<ShippingReceipt> {
    const checked = validateShippingReceipt(file);
    const intent: ShippingReceiptIntent = await methods.shippingReceiptIntent(order, request ?? randomUUID(), checked.name, checked.mimeType, checked.size, kind);
    if (!intent.confirmed) {
      let bytes: ArrayBuffer;
      if (Platform.OS === "web") bytes = file.file ? await file.file.arrayBuffer() : await (await fetch(file.uri)).arrayBuffer();
      else {
        const encoded = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
        // Copy exactly the decoded bytes; Buffer.buffer alone may include an unrelated pooled allocation.
        bytes = Uint8Array.from(Buffer.from(encoded, "base64")).buffer;
      }
      if (bytes.byteLength !== checked.size) throw Error("تغيّر حجم الصورة؛ اختر الصورة من جديد.");
      const uploaded = await client.storage.from(intent.bucket).upload(intent.path, bytes, { contentType: checked.mimeType, upsert: false });
      if (uploaded.error && !["409", "Duplicate"].includes(String((uploaded.error as { statusCode?: string }).statusCode)) && !/already exists|duplicate/i.test(uploaded.error.message)) throw uploaded.error;
    }
    return methods.shippingReceiptConfirm(intent.id);
  },
  /** The officer's pieces still with the companies (per company, per product, and the orders). `company` narrows to one. */
  async captainShippingStock(company?: string | null) {
    return unwrap<ShippingStock>(await client.rpc("captain_shipping_stock", { p_company: company ?? null }));
  },
  /** The officer's collection-fee bands per company he ships with, with his area exceptions. */
  async captainShippingFees() {
    return unwrap<FeeSchedule[]>(await client.rpc("captain_shipping_fees"));
  },
  /** Saves (an empty list removes) a company's bands, or those of one of his areas of it when `area` is set; returns the new list. */
  async captainSaveShippingFees(company: string, area: string | null, tiers: FeeTier[]) {
    return unwrap<FeeSchedule[]>(await client.rpc("captain_save_shipping_fees", { p_company: company, p_area: area, p_tiers: tiers }));
  },
  /** Parcels this order could give away (role "source" rows are target orders) or take (role "target"); see ReassignCandidates. */
  async shippingReassignCandidates(order: string) {
    return unwrap<ReassignCandidates>(await client.rpc("shipping_reassign_candidates", { p_order: order }));
  },
  /** Derived due state of the officer's open shipping orders (use dueMapOf to index by order id). */
  async captainShippingDue() {
    return unwrap<ShippingDue[]>(await client.rpc("captain_shipping_due"));
  },
  /** Reads (no argument) or saves the pickup/return days per area. */
  async captainShippingSettings(save?: ShippingSettingsSave) {
    return save ? shippingAreasSource.save(save) : shippingAreasSource.read();
  },
  /** Cancels `source` as reassigned and moves its parcel (waybill, stage) to `target`; the notice must then be photographed again. */
  async shippingReassign(source: string, target: string, note: string) {
    return unwrap(await client.rpc("shipping_reassign", { p_source: source, p_target: target, p_note: note.trim() || null }));
  },
  async requestDecision(order: string, reason: DecisionReason, note: string, request: string) {
    return unwrap<Decision>(await client.rpc("captain_request_decision", { p_order: order, p_reason: reason, p_note: note, p_request: request }));
  },
  async seenDecision(id: string) {
    return unwrap<Decision>(await client.rpc("captain_seen_decision", { p_id: id }));
  },
  async roundPreview() {
    return unwrap<RoundSummary>(await client.rpc("captain_round_preview"));
  },
  /** Closes the round at once: nobody reviews it. The server refuses when the movements, the round itself (`from`) or the sum
   *  he counted against changed since he opened the statement. A server without the count takes the first two only. */
  async closeRound(request: string, p: RoundSummary, count: ReturnType<typeof countPayload>) {
    return unwrap<Round>(await client.rpc("captain_close_round", { p_request: request, p_expected_last_seq: p.last_seq,
      ...(p.cash ? { p_count: count, p_from: p.from } : {}) }));
  },
  /** 30 statements a page, the newest first, without their orders and movements: `round` brings the whole one. */
  async rounds(offset = 0) {
    return unwrap<Round[]>(await client.rpc("captain_rounds", { p_offset: offset }));
  },
  async round(id: string) {
    return unwrap<Round>(await client.rpc("captain_round", { p_id: id }));
  },
  async stockTransfers(offset: number) {
    return unwrap<{ rows: TransferRow[]; total: number }>(
      await client.rpc("stock_transfer_page", { p_offset: offset }),
    );
  },
  async stockTransfer(id: string) {
    return unwrap<TransferDetails>(await client.rpc("stock_transfer_details", { p_id: id }));
  },
  async receiveStockTransfer(id: string, request: string, revision: number, payload: ReturnType<typeof receiptPayload>) {
    return unwrap<{id:string;revision:number}>(await client.rpc("stock_transfer_action", {
      p_id:id,p_request:request,p_revision:revision,p_action:"receive",p_payload:payload,
    }));
  },
  /** Stock holds: the supply report of his warehouse, a recorded request, and a re-check of one held order. */
  async supplyReport() {
    const r = unwrap<SupplyReport>(await client.rpc("captain_supply_report"));
    if (!r || r.schema !== 1 || !Array.isArray(r.rows)) throw Error("تعذّر قراءة تقرير التوريد من الخادم");
    return r;
  },
  async supplyRequest(request: string, items: { product_id: string; qty: number }[], note: string) {
    return unwrap<SupplyRequestRecord>(await client.rpc("captain_supply_request", { p_request: request, p_items: items, p_note: note.trim() || null }));
  },
  async confirmStock(order: string) {
    return unwrap<ConfirmResult>(await client.rpc("captain_confirm_stock", { p_order: order }));
  },
  /** One page of the captain's stock from the server; undefined when the server has no captain_stock_page yet. */
  async stockPage(filters: StockFilters, offset = 0) {
    const page = optional<StockPage>(await client.rpc("captain_stock_page", { p_filters: filters, p_offset: offset }));
    return validStockPage(page) ? page : undefined;
  },
  /** One product's movements in the captain's warehouse, newest first; undefined on an older server. */
  async productHistory<T extends import("../domain/stock").StockMovement | import("../domain/stock").ProductInvoice>(
    product:string,filters:import("../domain/stock").HistoryFilter,offset:number) {
    const page=optional<{rows:T[];total:number}>(await client.rpc("captain_product_history",{
      p_product:product,p_filters:filters,p_offset:offset,
    }));
    if(!page||!Array.isArray(page.rows))throw new Error("فلترة سجل الصنف تحتاج تحديث الخادم");
    return page;
  },
  async stockMovements(product: string, offset = 0) {
    const page = optional<MovementPage>(await client.rpc("captain_stock_movements", { p_product: product, p_offset: offset }));
    return page && Array.isArray(page.rows) ? page : undefined;
  },
  /** A box and its sachets in his warehouse (docs/packs.ar.md): the pair's numbers now. */
  async packState(product: string) {
    const pack = unwrap<PackState>(await client.rpc("captain_pack_state", { p_product: product }));
    if (!validPack(pack)) throw new Error("ردّ الخادم على حالة العلب غير مفهوم");
    return pack;
  },
  /** Opens or assembles 1 to 1000 boxes in his warehouse; answers with the pair's new numbers (Arabic errors). */
  async packAction(product: string, action: PackAction, boxes: number) {
    const pack = unwrap<PackState>(await client.rpc("captain_pack_action", { p_product: product, p_action: action, p_boxes: boxes }));
    if (!validPack(pack)) throw new Error("ردّ الخادم على حالة العلب غير مفهوم");
    return pack;
  },
  async inventoryInvoiceProducts(search: string) {
    return unwrap<InvoiceProduct[]>(await client.rpc("inventory_invoice_products", { p_search: search }));
  },
  async stockInvoices(offset: number) {
    return unwrap<{ rows: StockInvoice[]; total: number }>(
      await client.rpc("inventory_invoice_page", { p_offset: offset }),
    );
  },
  async stockInvoice(id: string) {
    return unwrap<StockInvoiceDetails>(await client.rpc("inventory_invoice_details", { p_id: id }));
  },
  async submitStockInvoice(payload: ReturnType<typeof invoicePayload>) {
    return unwrap<string>(await client.rpc("inventory_submit_invoice", payload));
  },
  async login(value: string, password: string) {
    const result = await client.auth.signInWithPassword({
      email: loginId(value),
      password,
    });
    if (result.error) throw result.error;
    return result.data;
  },
  async access(): Promise<Subscription> {
    const s = unwrap(await client.rpc("subscription_access")) as Subscription;
    if (s?.schema !== 1 || typeof s.allowed !== "boolean")
      throw new AccessError("تعذّر التحقق من الاشتراك");
    return s;
  },
  async profile(session: Session): Promise<Captain> {
    const [profile, staff] = await Promise.all([
      client.from("captains").select("*").eq("auth_user_id", session.user.id).maybeSingle(),
      client.rpc("staff_my_profile"),
    ]);
    const c = unwrap(profile) as Captain | null;
    if (!c || !c.active)
      throw new AccessError("هذا الحساب غير مرتبط بكابتن فعّال");
    const staffProvince = staff.data?.role === "captain" && typeof staff.data.province === "string"
      ? staff.data.province.trim()
      : "";
    let province = staffProvince;
    // Older captain accounts may predate the staff directory; their own warehouse carries their province.
    if (!province && c.warehouse_id) {
      const { data: warehouse } = await client.from("warehouses").select("province_id,governorate")
        .eq("id", c.warehouse_id).maybeSingle();
      if (warehouse?.province_id) {
        const { data: provinces } = await client.rpc("marketer_register_provinces");
        const registered = Array.isArray(provinces)
          ? provinces.find((entry) => entry?.id === warehouse.province_id)
          : undefined;
        if (typeof registered?.name === "string") province = registered.name.trim();
      }
      if (!province && typeof warehouse?.governorate === "string") province = warehouse.governorate.trim();
    }
    return { ...c, email: session.user.email || c.email, province: province || undefined };
  },
  load: (
    session: Session,
    captain: Captain,
    subscription: Subscription,
  ): Promise<Snapshot> => appTiming.measure("open", async () => {
    const rows = await Promise.all([
      client.rpc("working_orders", {
        p_history_limit: 200,
        p_captain: captain.id,
      }),
      client
        .from("stock")
        .select("product_id,qty,products(name)")
        .eq(
          "warehouse_id",
          captain.warehouse_id || "00000000-0000-0000-0000-000000000000",
        ),
      paymentHistory(captain.id),
      client
        .from("captain_balances")
        .select("*")
        .eq("captain_id", captain.id)
        .maybeSingle(),
      loadSettings(JSON.stringify([config.supabaseUrl, session.user.id, captain.id, captain.warehouse_id])),
      client
        .from("price_requests")
        .select("id,order_id,status,old_total,new_total,reason,admin_note,created_at,decided_at")
        // Row-level security already limits these rows to this captain; the filter lets the database use the
        // captain_id index instead of testing the policy on every request in the table.
        .eq("captain_id", captain.id)
        .order("created_at", { ascending: false })
        .limit(300),
      client
        .from("notifications")
        .select("*")
        // The same rows the policy allows, read through the (audience, captain_id, created_at) index.
        .eq("audience", "captain")
        .eq("captain_id", captain.id)
        .order("created_at", { ascending: false })
        .limit(150),
      extraReads(),
    ]);
    const extras = rows[7] as ExtraRows;
    const data = rows.slice(0, 7).map((r) => unwrap(r as { data: any; error: any })) as any[];
    const orders = (data[0] || []) as Order[];
    if (
      !Array.isArray(orders) ||
      orders.some((o) => o.captain_id !== captain.id)
    )
      throw new AccessError("بيانات الطلبات غير متوافقة مع الحساب");
    return {
      owner: session.user.id,
      captain,
      subscription,
      orders,
      stock: withLevels(data[1] || [], optional<Levels>(extras[2])),
      payments: data[2] || [],
      balance: data[3],
      settings: Object.fromEntries(
        (data[4] || []).map((r: any) => [r.key, r.value]),
      ),
      prices: data[5] || [],
      notifications: data[6] || [],
      ...extraFields(extras, captain.id),
      savedAt: Date.now(),
      tokenUntil: Number(session.expires_at || 0) * 1000,
    };
  }),
  /** Captain live channel (20261220090000): ~300 B fingerprint of every lane. Throws LiveMissing on an older server. */
  async liveDigest(): Promise<Digest> {
    const result = await client.rpc("captain_live_digest");
    if (result.error && missing(result.error)) throw new LiveMissing("captain_live_digest");
    return unwrap(result) as Digest;
  },
  /** Ids and revisions of his orders written after `since`, with every open order (no row bodies). */
  async ordersSince(since: string | null) {
    return unwrap(await client.rpc("captain_orders_since", { p_since: since, p_limit: 100 })) as {
      rows: { id: string; revision: number; at: string }[]; open: { id: string; revision: number }[]; more: boolean;
    };
  },
  async workingOrders(captain: string) {
    const orders = unwrap(await client.rpc("working_orders", { p_history_limit: 200, p_captain: captain })) as Order[];
    if (!Array.isArray(orders) || orders.some((o) => o.captain_id !== captain))
      throw new AccessError("بيانات الطلبات غير متوافقة مع الحساب");
    return orders;
  },
  async balance(captain: string) {
    return unwrap(await client.from("captain_balances").select("*").eq("captain_id", captain).maybeSingle()) as Snapshot["balance"];
  },
  async payment(id: string, captain: string) {
    return unwrap(await client.from("captain_payments").select(payColumns).eq("id", id).eq("captain_id", captain).maybeSingle()) as Snapshot["payments"][number] | null;
  },
  async paymentsSince(captain: string, since: string | null) {
    let q = client.from("captain_payments").select(payColumns).eq("captain_id", captain).order("created_at", { ascending: false }).limit(250);
    if (since) q = q.gt("created_at", since);
    return (unwrap(await q) || []) as Snapshot["payments"];
  },
  async payments(captain: string) {
    return (unwrap(await paymentHistory(captain) as { data: any; error: any }) || []) as Snapshot["payments"];
  },
  async priceRequest(id: string, captain: string) {
    return unwrap(await client.from("price_requests").select(priceColumns).eq("id", id).eq("captain_id", captain).maybeSingle()) as Snapshot["prices"][number] | null;
  },
  async pricesSince(captain: string, since: string | null) {
    let q = client.from("price_requests").select(priceColumns).eq("captain_id", captain).order("created_at", { ascending: false }).limit(300);
    if (since) q = q.or(`created_at.gt.${since},decided_at.gt.${since}`);
    return (unwrap(await q) || []) as Snapshot["prices"];
  },
  async notice(id: string, captain: string) {
    return unwrap(await client.from("notifications").select("*").eq("id", id).eq("audience", "captain").eq("captain_id", captain).maybeSingle()) as Snapshot["notifications"][number] | null;
  },
  async noticesSince(captain: string, since: string | null) {
    let q = client.from("notifications").select("*").eq("audience", "captain").eq("captain_id", captain).order("created_at", { ascending: false }).limit(150);
    if (since) q = q.gt("created_at", since);
    return (unwrap(await q) || []) as Snapshot["notifications"];
  },
  /** His warehouse stock with reserved quantities (the stock lane). */
  async stockLane(captain: Captain) {
    const [rows, levels] = await Promise.all([
      client.from("stock").select("product_id,qty,products(name)").eq("warehouse_id", captain.warehouse_id || "00000000-0000-0000-0000-000000000000"),
      client.rpc("captain_stock"),
    ]);
    return withLevels((unwrap(rows) || []) as unknown as Stock[], optional<Levels>(levels as { data: any; error: any }));
  },
  async extrasLane(captain: string) {
    return extraFields(await extraReads(), captain);
  },
  async order(id: string, captain: string) {
    const row = unwrap(
      await client
        .from("orders")
        // offer: the line's time-limited discount as sold (20261207020000); pack_of and pack_size: a sachet's box
        // (20261207090000).
        .select(orderColumns)
        .eq("id", id)
        .eq("captain_id", captain)
        .maybeSingle(),
    ) as Order | null;
    if (!row) return row;
    // The repeat and the trusted customer (20261206110000) come with the working list; an order opened from outside it
    // asks for them. An older server has no such read, and the order then opens without the marks.
    const { data } = await client.rpc("order_marks", { p_orders: [id] });
    const marks = Array.isArray(data)
      ? (data as { order_id: string; duplicate_nos: number[] | null; trusted_customer: boolean | null }[]).find((d) => d.order_id === id)
      : undefined;
    if (!marks) return row;
    return { ...row, duplicates: (marks.duplicate_nos ?? []).map((n) => ({ order_no: Number(n) })), trusted_customer: marks.trusted_customer === true };
  },
  async history(id: string) {
    return unwrap(
      await client.rpc("order_history", { p_order: id }),
    ) as OrderEvent[];
  },
  async statement(captain: string) {
    const result = unwrap(
      await client.rpc("captain_statement", { p_captain: captain }),
    ) as Statement;
    if (
      !result?.balance ||
      !Array.isArray(result.orders) ||
      !Array.isArray(result.payments)
    )
      throw Error("تعذّر تحميل كشف الحساب الكامل");
    return result;
  },
  async status(id: string, status: Status, note: string, result?: "address_closed") {
    if (status === "delivered") throw Error("راجع نسخة الطلب قبل تأكيد التسليم.");
    // An attempt at a closed address has its own result (20261223235000); set_order_status keeps its three arguments
    // for the apps already built.
    if (result) {
      if (status !== "no_answer") throw Error("العنوان المغلق محاولة حالتها «لم يتم الرد».");
      return unwrap(await client.rpc("captain_record_attempt", { p_order: id, p_status: status, p_note: note.trim() || null, p_attempt_result: result }));
    }
    const name = status === "cancelled"
          ? "cancel_order"
          : status === "assigned"
            ? "restore_order"
            : "set_order_status";
    return unwrap(
      await client.rpc(name, {
        p_order: id,
        p_note: note.trim() || null,
        ...(["cancel_order", "restore_order"].includes(name)
          ? {}
          : { p_status: status }),
      }),
    );
  },
  /** The note the customer reads on her order (20261223235000), at most 200 characters; empty clears it. */
  async setPublicNote(id: string, note: string) {
    return unwrap<{ public_note: string | null }>(await client.rpc("captain_set_public_note", { p_order: id, p_note: note.trim() || null }));
  },
  /** 3.7: the captain's private note and planned time on his order in delivery (empty clears). */
  async setPlan(id: string, note: string, eta: string | null) {
    return unwrap<{ captain_note: string | null; captain_note_at: string | null; captain_eta: string | null }>(
      await client.rpc("captain_set_plan", { p_order: id, p_note: note.trim() || null, p_eta: eta }),
    );
  },
  async requestPrice(order: Order, total: string, reason: string) {
    return unwrap(
      await client.rpc(
        "request_price_change",
        validatePriceRequest(order, total, reason),
      ),
    );
  },
  async prices(
    id: string,
    prices: { item_id: string; unit_price: number }[],
    note: string,
  ) {
    if (
      !note.trim() ||
      !prices.length ||
      prices.some((p) => !Number.isFinite(p.unit_price) || p.unit_price < 0)
    )
      throw Error("تحقق من الأسعار واكتب سبب التعديل");
    return unwrap(
      await client.rpc("update_order_prices", {
        p_order: id,
        p_prices: prices,
        p_note: note.trim(),
      }),
    );
  },
  async handoffCandidates(order: string) {
    return unwrap<HandoffCandidate[]>(await client.rpc("captain_handoff_candidates", { p_order: order }));
  },
  async offerHandoff(id: string, order: string, to: string, note: string) {
    return unwrap(await client.rpc("captain_handoff_offer", { p_id: id, p_order: order, p_to: to, p_note: note.trim() || null }));
  },
  async decideHandoff(id: string, accept: boolean, note = "") {
    return unwrap(await client.rpc("captain_handoff_decide", { p_handoff: id, p_accept: accept, p_note: note.trim() || null }));
  },
  async withdrawHandoff(id: string) {
    return unwrap(await client.rpc("captain_handoff_withdraw", { p_handoff: id }));
  },
  catalog: (order?: string) => appTiming.measure("catalogue", async () => {
    const r = unwrap<{ schema: number; products: CatalogProduct[] }>(await client.rpc("captain_catalog", { p_order: order || null }));
    if (r?.schema !== 1 || !Array.isArray(r.products)) throw Error("تعذّر تحميل المنتجات");
    return r.products;
  }),
  /** Restore cart prices, the live daily deal and gift tiers without fetching the product list. */
  saleCatalog: (cart: string[]) => appTiming.measure("catalogue", async () => {
    const r = unwrap<{
      schema: number;
      categories: { name: string; total: number; available: number }[];
      products: CatalogProduct[];
      basket_offers?: unknown;
      order_offers?: unknown;
      daily_deals?: unknown;
    }>(await client.rpc("captain_sale_directory", { p_cart: cart }));
    if (r?.schema !== 1 || !Array.isArray(r.products) || !Array.isArray(r.categories))
      throw Error("تعذّر تحميل التصنيفات");
    return r;
  }),
  async saleSelection(where: { category?: string; search?: string; ids?: string[]; barcode?: string; available?: boolean }, offset = 0) {
    if (!where.category && !where.search?.trim() && !where.barcode?.trim() && !where.ids?.length)
      return { products: [] as CatalogProduct[], boxes: [] as CatalogProduct[], total: 0 };
    const r = unwrap<{ schema: number; products: CatalogProduct[]; boxes: CatalogProduct[]; total: number }>(
      await client.rpc("captain_sale_selection", { p_filter: where, p_offset: offset, p_limit: 32 }),
    );
    if (r?.schema !== 1 || !Array.isArray(r.products) || !Array.isArray(r.boxes) || !Number.isFinite(r.total))
      throw Error("تعذّر تحميل الأصناف");
    return r;
  },
  // «إزالة الهدية» (server 20261207110000): p_drop_gifts removes every free piece of the order with the edit; sent only
  // when asked, so an edit without it reaches an older server unchanged.
  async editOrder(order: string, items: { product_id: string; qty: number }[], note: string, dropGifts = false) {
    return unwrap<{ changed: boolean; total: number; request: string | null; gifts_removed?: string[] }>(
      await client.rpc("captain_edit_order", { p_order: order, p_items: items, p_note: note.trim() || null, ...(dropGifts ? { p_drop_gifts: true } : {}) }),
    );
  },
  async withdrawEdit(id: string) {
    return unwrap(await client.rpc("captain_withdraw_order_edit", { p_request: id }));
  },
  async withdrawalStage(id: string, stage: string, note: string) {
    return unwrap(await client.rpc("captain_withdrawal_stage", { p_id: id, p_stage: stage, p_note: note.trim() || null }));
  },
  // Owner, 2 December 2026: the captain cancels a pickup (with a reason) instead of returning it to the administration,
  // or hands it to an active captain of his province with a note for him.
  async cancelWithdrawal(id: string, reason: string) {
    return unwrap(await client.rpc("captain_cancel_withdrawal", { p_id: id, p_reason: reason.trim() }));
  },
  async withdrawalPeers() {
    const r = unwrap<{ id: string; name: string }[] | null>(await client.rpc("captain_withdrawal_peers"));
    return Array.isArray(r) ? r : [];
  },
  async assignWithdrawal(id: string, captain: string, note: string) {
    return unwrap(await client.rpc("captain_assign_withdrawal", { p_id: id, p_captain: captain, p_note: note.trim() }));
  },
  // With a revision (pickup workspace, #51) the delivery confirms the recipient the captain saw; a request the marketer
  // changed since then is refused instead of paid. Servers without it keep the original call.
  async pickupReceipt(w: PickupAttempt) {
    const posted = unwrap<PostedPickup | null>(await client.rpc("captain_pickup_receipt", { p_id: w.id }));
    if (posted === null) return null;
    if (!matchingReceipt(w, posted, true)) throw Error("تغيّر الإيصال. راجع الإدارة ولا تدفع مجدداً.");
    return posted;
  },
  async deliverWithdrawal(w: PickupAttempt): Promise<PostedPickup> {
    const expected = { p_id: w.id, p_expected_net: w.net };
    // A transport failure can arrive after commit. Probe once by ID, never resend cash automatically.
    const response = await (typeof w.revision === "number" && Number.isInteger(w.revision) && w.revision >= 0
      ? client.rpc("captain_confirm_pickup", { ...expected, p_revision: w.revision })
      : client.rpc("captain_deliver_withdrawal", expected)).then(r => r, () => null);
    if (response?.error && response.status >= 400 && response.status < 500 && response.status !== 408)
      return unwrap<PostedPickup>(response);
    if (response && !response.error && matchingReceipt(w, response.data, false)) return response.data;
    const posted = await methods.pickupReceipt(w).catch(() => null);
    if (posted) return posted;
    throw Error("تعذّر التحقق من تسجيل الصرف. لا تدفع مجدداً. حدّث السجل وراجع الإدارة.");
  },
  submitSale: (request: string, items: { product_id: string; qty: number; profit: number }[], note: string, gift?: string | null) => appTiming.measure("submit", async () => {
    // basket: where the sale stood toward a basket gift tier (phase 6), only while a tier is live. The basket gift he
    // picked joins the items as {"basket_gift": product id}, as on every channel; without one no gift is added.
    return unwrap<{ order_id: string; order_no: number; total: number; owed: number; profit: number; basket?: unknown }>(
      await client.rpc("captain_sale_submit", { p_request: request, p_items: withBasketGift(items, gift), p_note: note.trim() || null }),
    );
  }),
  async salesSummary(days: number) {
    return unwrap<SalesSummary>(await client.rpc("captain_sales_summary", { p_days: days }));
  },
  async markRead(ids: string[]) {
    return unwrap(await client.rpc("mark_notifications_read", { p_ids: ids }));
  },
};

export const api = config.quickPreview ? guardPreviewApi(methods,previewOperations) : methods;
