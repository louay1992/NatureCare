// Waiting orders the marketer confirmed «بانتظار التوفّر» (server: 20261209120000_product_availability.sql,
// `captain_wait_supply()`). In the direct-supply governorate (Damascus) the captain collects what his warehouse lacks
// from the main warehouse, or takes it from another captain (or hands the order to him); elsewhere it reaches him by a
// shipping transfer. The existing stock holds keep marking the order and clear it once the pieces are in his warehouse.
// Pure helpers here; the strip, the panel and «قائمة الاستلام» are in ../ui/WaitSupply.tsx.

export type WaitRoute = "shipping" | "direct_main" | "direct_peer";
export interface WaitCaptain { id: string; name: string; phone: string | null }
export interface WaitOrderRef { order_id: string; order_no: number; qty: number; since: string | null; marketer: string | null }
export interface WaitItem {
  product_id: string; name: string; barcode: string | null; route: WaitRoute; source_captain: WaitCaptain | null;
  waiting: number; covered: number; qty: number; orders: WaitOrderRef[];
}
export interface WaitGroup {
  route: "shipping" | "direct"; warehouse_name: string | null; source_name: string | null; province_name: string | null;
  oldest: string | null; items: WaitItem[];
}
/** One product of one order: what is missing and where it comes from. */
export interface OrderWaitLine {
  product_id: string; name: string; qty: number; route: WaitRoute; source_captain: WaitCaptain | null; source_name: string | null;
}

export const waitTitle = "بانتظار توفّر · موافقة المسوّقة";
export const readyTitle = "تم تأكيد توفّر المنتجات";
export const MAIN_WAREHOUSE = "المستودع الرئيسي";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const int = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const routes: WaitRoute[] = ["shipping", "direct_main", "direct_peer"];

function captain(v: any): WaitCaptain | null {
  return v && typeof v === "object" && str(v.id) && str(v.name) ? { id: v.id, name: str(v.name)!, phone: str(v.phone) } : null;
}

/** The server's groups, checked field by field; anything else (an older or broken answer) means no data. */
export function validWaitGroups(raw: unknown): WaitGroup[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.filter((g) => g && typeof g === "object" && Array.isArray(g.items)).map((g: any) => ({
    route: g.route === "shipping" ? "shipping" : "direct",
    warehouse_name: str(g.warehouse_name), source_name: str(g.source_name), province_name: str(g.province_name), oldest: str(g.oldest),
    items: (g.items as any[]).filter((i) => i && str(i.product_id) && str(i.name)).map((i) => ({
      product_id: i.product_id, name: str(i.name)!, barcode: str(i.barcode),
      route: routes.includes(i.route) ? i.route : g.route === "shipping" ? "shipping" : "direct_main",
      source_captain: i.route === "direct_peer" ? captain(i.source_captain) : null,
      waiting: int(i.waiting), covered: int(i.covered), qty: Math.max(0, Math.round(Number(i.qty) || 0)),
      orders: (Array.isArray(i.orders) ? i.orders : []).filter((o: any) => o && str(o.order_id)).map((o: any) => ({
        order_id: o.order_id, order_no: int(o.order_no), qty: int(o.qty), since: str(o.since), marketer: str(o.marketer),
      })),
    })),
  }));
}

/** Per order, the products it waits for, in the order the server listed them. */
export function waitByOrder(groups: WaitGroup[] | undefined) {
  const map = new Map<string, OrderWaitLine[]>();
  for (const g of groups || []) for (const i of g.items) for (const o of i.orders) {
    const lines = map.get(o.order_id) || [];
    lines.push({ product_id: i.product_id, name: i.name, qty: o.qty || i.waiting, route: i.route, source_captain: i.source_captain, source_name: g.source_name });
    map.set(o.order_id, lines);
  }
  return map;
}

/** «استلم الشامبو من المستودع الرئيسي» / «خذ الشامبو من الكابتن سامر» / «الشامبو يصلك بمناقلة شحن». A peer line
 *  whose captain the server did not name reads as the main warehouse would not: «خذ الشامبو من كابتن آخر». */
export function routeText(l: Pick<OrderWaitLine, "name" | "route" | "source_captain">) {
  if (l.route === "shipping") return `${l.name} يصلك بمناقلة شحن`;
  if (l.route === "direct_peer") return l.source_captain ? `خذ ${l.name} من الكابتن ${l.source_captain.name}` : `خذ ${l.name} من كابتن آخر`;
  return `استلم ${l.name} من ${MAIN_WAREHOUSE}`;
}

/** The card's compact form, source first so a long product name is what gets cut: «من الرئيسي: الشامبو ×1». */
export function routeShort(l: Pick<OrderWaitLine, "name" | "route" | "source_captain" | "qty">) {
  const from = l.route === "shipping" ? "بمناقلة شحن" : l.route === "direct_peer" ? (l.source_captain ? `من الكابتن ${firstName(l.source_captain.name)}` : "من كابتن آخر") : "من الرئيسي";
  return `${from}: ${l.name} ×${l.qty}`;
}
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** «ومنتج آخر» / «ومنتجان آخران» / «و3 منتجات أخرى»; empty for none. */
export function moreText(n: number) {
  return n === 1 ? "ومنتج آخر" : n === 2 ? "ومنتجان آخران" : n > 2 ? `و${n} منتجات أخرى` : "";
}

/** The card's one line: the first products' routes and how many more. */
export function waitSummary(lines: OrderWaitLine[], max = 1) {
  if (!lines.length) return "";
  const more = moreText(lines.length - max);
  return lines.slice(0, max).map(routeText).join("، ") + (more ? " " + more : "");
}

/** Orders that waited and no longer do while still open: their products reached the warehouse. */
export function clearedOrders(before: ReadonlySet<string>, now: Map<string, unknown>, open: ReadonlySet<string>) {
  return [...before].filter((id) => !now.has(id) && open.has(id));
}

export interface PickupProduct { product_id: string; name: string; barcode: string | null; qty: number; orders: number[] }
export interface PickupList {
  main: PickupProduct[];
  peers: { captain: WaitCaptain; items: PickupProduct[] }[];
  shipping: PickupProduct[];
  orders: number;
}

function add(list: PickupProduct[], i: WaitItem) {
  const qty = i.qty || i.waiting;
  if (qty <= 0) return;
  const nos = i.orders.map((o) => o.order_no).filter(Boolean);
  const hit = list.find((p) => p.product_id === i.product_id);
  if (hit) { hit.qty += qty; hit.orders = [...new Set([...hit.orders, ...nos])].sort((a, b) => a - b); }
  else list.push({ product_id: i.product_id, name: i.name, barcode: i.barcode, qty, orders: [...new Set(nos)].sort((a, b) => a - b) });
}
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "ar");

/** «قائمة الاستلام»: what to collect from the main warehouse, what to take from each captain, and what is shipped. */
export function pickupList(groups: WaitGroup[] | undefined): PickupList {
  const main: PickupProduct[] = [], shipping: PickupProduct[] = [], peers = new Map<string, { captain: WaitCaptain; items: PickupProduct[] }>();
  const orders = new Set<string>();
  for (const g of groups || []) for (const i of g.items) {
    i.orders.forEach((o) => orders.add(o.order_id));
    if (i.route === "shipping") add(shipping, i);
    else if (i.route === "direct_peer" && i.source_captain) {
      const p = peers.get(i.source_captain.id) || { captain: i.source_captain, items: [] };
      add(p.items, i); peers.set(i.source_captain.id, p);
    } else add(main, i);
  }
  return {
    main: main.sort(byName), shipping: shipping.sort(byName), orders: orders.size,
    peers: [...peers.values()].filter((p) => p.items.length).map((p) => ({ ...p, items: p.items.sort(byName) })).sort((a, b) => a.captain.name.localeCompare(b.captain.name, "ar")),
  };
}

export const pickupEmpty = (l: PickupList) => !l.main.length && !l.peers.length && !l.shipping.length;
/** What he must go and fetch himself (the shipped part comes to him). */
export const pickupCount = (l: PickupList) => l.main.length + l.peers.reduce((n, p) => n + p.items.length, 0);

const line = (p: PickupProduct) => `- ${p.name}: ${p.qty === 1 ? "قطعة واحدة" : p.qty === 2 ? "قطعتان" : p.qty + " قطع"}${p.orders.length ? ` (طلب ${p.orders.map((n) => "#" + n).join("، ")})` : ""}`;

/** The list as WhatsApp text, Damascus date, Arabic throughout. */
export function pickupText(l: PickupList, captainName: string, at = Date.now()) {
  const d = new Date(at + 3 * 3_600_000);
  const out = [`NatureCare · قائمة الاستلام`, `${captainName} · ${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`];
  if (l.main.length) out.push("", `من ${MAIN_WAREHOUSE}:`, ...l.main.map(line));
  for (const p of l.peers) out.push("", `من الكابتن ${p.captain.name}${p.captain.phone ? ` (${p.captain.phone})` : ""}:`, ...p.items.map(line));
  if (l.shipping.length) out.push("", "يصلني بمناقلة شحن:", ...l.shipping.map(line));
  return out.join("\n");
}
