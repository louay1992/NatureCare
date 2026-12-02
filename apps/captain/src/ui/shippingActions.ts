// The one place that maps a shipping move to its server call. CaptainApp imports `shippingCall`; the sheet never calls the
// api directly for a move. Pure and async: it throws the server's Arabic message, resolves when the server accepted.
import type { ShippingOp } from "../domain/shipping.ts";
import { normalizeWaybill } from "../domain/shipping.ts";

/** What the officer typed for a move. Unused fields are ignored by the other moves.
 *  - `waybill`, `receiptId`: handoff (receiptId is the id of the confirmed notice photo; required).
 *  - `note`: every move (required by contact_other, cancel_by_customer, reopen, delivery_failed; optional elsewhere).
 *  - `bearer`, `loss`: receive_return.
 *  - `infoOk`, `amountOk`: confirm (both must be true). */
export type ShippingPayload = {
  waybill?: string; note: string; bearer?: "naturecare" | "captain"; loss?: number; receiptId?: string | null; infoOk?: boolean; amountOk?: boolean;
};

/** The api methods a move can call (a subset of `api`, so tests pass a stub). */
export type ShippingApi = {
  shippingContact(order: string, outcome: "no_answer" | "closed" | "other" | "confirmed" | "reopen" | "cancel", note: string, infoOk?: boolean, amountOk?: boolean): Promise<unknown>;
  shippingHandoff(order: string, waybill: string, receiptId: string, note: string): Promise<unknown>;
  shippingProgress(order: string, stage: "in_transit" | "arrived" | "delivery_failed", note: string): Promise<unknown>;
  shippingDeliver(order: string, note: string): Promise<unknown>;
  shippingStartReturn(order: string, note: string): Promise<unknown>;
  shippingReceiveReturn(order: string, bearer: "naturecare" | "captain", loss: number, note: string): Promise<unknown>;
};

/**
 * Runs one shipping move on the server. `client` defaults to the real `api` (loaded on first use, so this file stays
 * importable in node tests). `reassign` is not a call from here: the reassign screen does it (`api.shippingReassign`).
 */
export async function shippingCall(orderId: string, op: ShippingOp, payload: ShippingPayload, client?: ShippingApi): Promise<unknown> {
  const api: ShippingApi = client ?? ((await import("../services/api")).api as unknown as ShippingApi);
  const note = payload.note ?? "";
  switch (op) {
    case "contact_no_answer": return api.shippingContact(orderId, "no_answer", note);
    case "contact_closed": return api.shippingContact(orderId, "closed", note);
    case "contact_other": return api.shippingContact(orderId, "other", note);
    case "confirm": return api.shippingContact(orderId, "confirmed", note, payload.infoOk === true, payload.amountOk === true);
    case "cancel_by_customer": return api.shippingContact(orderId, "cancel", note);
    case "reopen": return api.shippingContact(orderId, "reopen", note);
    case "handoff":
      if (!payload.receiptId) throw new Error("صوّر إشعار الشحن وارفعه قبل تأكيد التسليم.");
      return api.shippingHandoff(orderId, normalizeWaybill(payload.waybill || ""), payload.receiptId, note);
    case "in_transit": return api.shippingProgress(orderId, "in_transit", note);
    case "arrived": return api.shippingProgress(orderId, "arrived", note);
    case "delivery_failed": return api.shippingProgress(orderId, "delivery_failed", note);
    case "deliver": return api.shippingDeliver(orderId, note);
    case "start_return": return api.shippingStartReturn(orderId, note);
    case "receive_return": return api.shippingReceiveReturn(orderId, payload.bearer || "naturecare", payload.loss ?? 0, note);
    case "reassign": throw new Error("التحويل لطلب آخر يتم من شاشة التحويل.");
  }
}
