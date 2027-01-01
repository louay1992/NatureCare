import { investNoticeKind } from "./invest-deposits.ts";
import type { Notice } from "./types.ts";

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

/** The parts of «الإشعارات»: what is about his orders, his money, his stock, and between him and another captain. */
export type NoticeGroup = "orders" | "money" | "stock" | "peers";
const groupOf: Record<string, NoticeGroup> = { orders: "orders", status: "orders", notes: "orders", prices: "orders", payments: "money", deposits: "money", incentives: "money", transfers: "stock", invoices: "stock", peers: "peers" };
const groupNames: [NoticeGroup, string][] = [["orders", "الطلبات"], ["money", "المال"], ["stock", "المخزون"], ["peers", "بين الكباتن"]];
export const noticeGroup = (kind: string): NoticeGroup | undefined => groupOf[noticeCategory(kind) ?? ""];
export function noticeGroups(notices: Pick<Notice, "kind">[]): { key: "all" | NoticeGroup; label: string }[] {
  const has = new Set(notices.map((n) => noticeGroup(n.kind))), shown = groupNames.filter(([key]) => has.has(key));
  return shown.length < 2 ? [] : [{ key: "all" as const, label: "الكل" }, ...shown.map(([key, label]) => ({ key, label }))];
}
const icons: Record<string, string> = { order_edit: "edit", order_return: "undo", order_removed: "xc", staff_order: "bag", invoice_rejected: "xc" };
const groupIcons: Record<string, string> = { orders: "bag", status: "motorcycle", notes: "msg", payments: "cash", prices: "tag", peers: "swap", transfers: "inbound", invoices: "receipt", deposits: "walletin", incentives: "star" };
export const noticeIcon = (kind: string) => icons[kind] ?? groupIcons[noticeCategory(kind) ?? ""] ?? "bell";

export const noticeUnread = (n: Pick<Notice, "read_by">, email?: string) => !(n.read_by || []).includes((email || "").toLowerCase());

/** The new ones above those he saw. What was new when he came to the page stays where it stands until he leaves it: a read mark that arrives would
 *  move the notice under his finger, and the touch would fall beside it. */
export function noticeSplit<N extends Pick<Notice, "id" | "read_by">>(page: N[], stood: readonly string[], email?: string): { fresh: N[]; seen: N[]; stood: readonly string[] } {
  const late = page.filter((n) => noticeUnread(n, email) && !stood.includes(n.id)).map((n) => n.id), all = late.length ? [...stood, ...late] : stood;
  return { fresh: page.filter((n) => all.includes(n.id)), seen: page.filter((n) => !all.includes(n.id)), stood: all };
}

export type NoticeWay = { to: "order" | "exchange" | "peer" | "stock-request" | "transfers" | "invoices" | "deposits" | "incentives"; id?: string };
/** Where one touch leads. Null: there is nothing to open, or he has no such section. */
export function noticeWay(n: Notice, can: { exchanges: boolean; peers: boolean; stock: boolean; deposits: boolean; incentives: boolean }): NoticeWay | null {
  if (can.exchanges && n.exchange_id) return { to: "exchange", id: n.exchange_id };
  if (can.exchanges && n.kind === "order" && n.title?.includes("تبديل")) return { to: "exchange" };
  if (n.order_id) return { to: "order", id: n.order_id };
  if (can.peers && n.peer_transfer_id) return { to: "peer", id: n.peer_transfer_id };
  if (can.peers && n.peer_stock_request_id) return { to: "stock-request", id: n.peer_stock_request_id };
  if (can.stock && n.stock_transfer_id) return { to: "transfers" };
  if (can.stock && n.inventory_invoice_id) return { to: "invoices" };
  if (can.deposits && investNoticeKind(n.kind)) return { to: "deposits" };
  if (can.incentives && noticeCategory(n.kind) === "incentives") return { to: "incentives" };
  return null;
}
/** What it says, and since when. */
export const noticeLine = (body: string, since: string) => (body?.trim() ? `${body.trim().replace(/[.،]+$/, "")}، ${since}` : since);
