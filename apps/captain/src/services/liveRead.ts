import type { Snapshot } from "../domain/types.ts";

// A request started on one authenticated session must never be applied to a later
// one, including a fast re-login of the same person or a warehouse reassignment.
type Identity = Pick<Snapshot, "owner" | "captain">;
export function liveScope(s: Identity, epoch: number) {
  return { owner: s.owner, captain: s.captain.id, warehouse: s.captain.warehouse_id, epoch };
}
export type LiveScope = ReturnType<typeof liveScope>;
export function ownsRead(token: LiveScope, s: Identity | null, epoch: number) {
  return !!s && token.epoch === epoch && token.owner === s.owner &&
    token.captain === s.captain.id && token.warehouse === s.captain.warehouse_id;
}

// Multiple broadcasts and a catch-up read may overlap. Only commit an order read
// against the same starting row/list. Otherwise let the controller retry that lane
// with its previous cursor, preserving the more recent snapshot in the meantime.
export function checkOrderBase<T>(started: T, latest: T) {
  if (started !== latest) throw Error("تغيّر الطلب أثناء المزامنة");
}

// A digest overlaps the previous cursor. A replay, or a read mark alone, must
// not invalidate a scanner or a receipt view, but a changed decision must.
type Notice = Snapshot["notifications"][number];
export function changedNotice(old: Notice | undefined, next: Notice) {
  return !old || next.kind !== old.kind || next.level !== old.level || next.body !== old.body ||
    next.title !== old.title || next.inventory_invoice_id !== old.inventory_invoice_id ||
    next.stock_transfer_id !== old.stock_transfer_id || next.peer_stock_request_id !== old.peer_stock_request_id ||
    next.peer_transfer_id !== old.peer_transfer_id || next.invest_deposit_id !== old.invest_deposit_id ||
    next.exchange_id !== old.exchange_id;
}
