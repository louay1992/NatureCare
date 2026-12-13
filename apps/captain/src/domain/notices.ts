import { investNoticeKind } from "./invest-deposits.ts";

// Which filter of the notification centre each server kind belongs to.
const byKind: Record<string, string> = {
  order: "orders",
  new_order: "orders",
  order_assigned: "orders",
  order_edit: "orders",
  order_removed: "orders",
  staff_order: "orders",
  // A partial or full return the administration recorded (20261205140000): the pieces, his lower due, where they go.
  order_return: "orders",
  status: "status",
  admin_note: "notes",
  captain_note: "notes",
  payment: "payments",
  price_request: "prices",
  price_decision: "prices",
  peer_transfer: "peers",
  peer_stock_request: "peers",
  stock_transfer: "transfers",
  invoice_added: "invoices",
  invoice_approved: "invoices",
  invoice_rejected: "invoices",
  // «حوافز التوصيل» (20261208160000, 20261213150000): a cycle started, a new tier in it, the statement approved, the
  // incentive paid in full.
  incentive_cycle: "incentives",
  incentive_tier: "incentives",
  incentive_approved: "incentives",
  incentive_paid: "incentives",
};

/** A notice's category: the fixed kinds, then any kind of the wallet-deposit family the server sends. */
export const noticeCategory = (kind: string) => byKind[kind] || (investNoticeKind(kind) ? "deposits" : undefined);
