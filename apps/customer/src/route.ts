// The store's addresses, as a pure function of the path and the query (no window here, so node tests read it).
//
//   /                          the front door: no store yet (a pasted or scanned link takes the customer further)
//   /s/<code>                  her store
//   /s/<code>/p/<productId>    one product in it
//   /s/<code>/sections         «الأقسام»: every category of her store with its picture, two taps from anywhere
//   /s/<code>/account          «حسابي»: her account, her area, saved products, installing the store, signing in and out
//   /s/<code>/saved            the products she marked, kept on this device
//   /s/<code>/chat[?product=&option=]   her conversation with this store's seller (`product`: a question about it)
//   /s/<code>/checkout         confirming her order (signed in, linked to this store)
//   /s/<code>/checkout?reorder=<orderId>   confirming one of her orders again, at today's prices (its lines, not the cart)
//   /c/<token>                 a cart she prepared for this customer (stage 3; read here so a link never falls through)
//   /orders[?tab=active]       «طلباتي»: her orders, one tab at a time (signed in; a signed-out visit signs in and stays)
//   /orders/<orderId>          one of her orders: where it is now, what comes next, its steps and its receipt
//   /orders/<orderId>/reorder[?area=]  «أعد الطلب»: that order at today's prices, then and now, before anything is
//                              created (`area`: another area she chose, kept through the confirmation and Back)
//
// The store's own view state (search, sort, category, filters, the open cart) rides in the query, so a reload or the browser's
// back button returns to exactly what the customer was looking at.

export type SortKey = "featured" | "price_asc" | "price_desc" | "name";
export const SORT_KEYS: SortKey[] = ["featured", "price_asc", "price_desc", "name"];

/** `sec`: one of the home's sections shown whole («عرض الكل»): picks, offers, popular, fresh, recent, all, or a collection
 *  (`c-<id>`). `was`: the words she typed before she took a suggestion, so she can go back to them. */
export type StoreView = { q?: string; was?: string; sort?: SortKey; cat?: string; sec?: string;
  brand?: string; type?: string; min?: number; max?: number; avail?: boolean; near?: boolean; cart?: boolean };

/** Whether a view shows a list (search, filters, «عرض الكل») rather than the store's home. */
export const isList = (v: StoreView) => !!(v.q || v.cat || v.sec || v.brand || v.type || v.min != null || v.max != null || v.avail || v.near || (v.sort && v.sort !== "featured"));

/** «طلباتي»'s tabs, as the server names them (customer_my_orders). «الكل» is the default and is not written. */
export type OrdersTab = "all" | "active" | "completed" | "cancelled";
export const ORDER_TABS: OrdersTab[] = ["all", "active", "completed", "cancelled"];
export type OrdersView = { tab?: Exclude<OrdersTab, "all"> };

export type Route =
  | { kind: "home" }
  | { kind: "store"; code: string; view: StoreView }
  | { kind: "product"; code: string; id: string; option?: string; view: StoreView }
  | { kind: "sections"; code: string }
  | { kind: "account"; code: string }
  | { kind: "saved"; code: string }
  | { kind: "chat"; code: string; product?: string; option?: string }
  /** `reorder`: the order whose lines she confirms again (its comparison), instead of the cart. */
  | { kind: "checkout"; code: string; reorder?: string }
  | { kind: "prepared"; token: string }
  | { kind: "orders"; view: OrdersView }
  /** The notification centre, over the page she was on (NoticeCentre.tsx). */
  | { kind: "notices" }
  /** `tab`: the list it was opened from, so Back from a link lands on that tab. */
  | { kind: "order"; id: string; tab?: OrdersView["tab"] }
  | { kind: "reorder"; id: string; tab?: OrdersView["tab"]; area?: string }
  | { kind: "unknown"; path: string };

const CODE = /^[A-Za-z0-9]{5,12}$/;
const ID = /^[A-Za-z0-9-]{1,64}$/;
const SECTION = /^(?:picks|offers|popular|fresh|recent|all|[crb]-[A-Za-z0-9-]{1,64})$/;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readTab(query: string): OrdersView {
  const tab = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query).get("tab") as OrdersTab | null;
  return tab && tab !== "all" && ORDER_TABS.includes(tab) ? { tab } : {};
}

function readView(query: string): StoreView {
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const view: StoreView = {};
  const q = params.get("q")?.trim();
  if (q) view.q = q.slice(0, 80);
  const sort = params.get("sort") as SortKey | null;
  if (sort && SORT_KEYS.includes(sort) && sort !== "featured") view.sort = sort;
  const cat = params.get("cat");
  if (cat && ID.test(cat)) view.cat = cat;
  const was = params.get("was")?.trim();
  if (q && was) view.was = was.slice(0, 80);
  const sec = params.get("sec");
  if (sec && SECTION.test(sec)) view.sec = sec;
  const brand = params.get("brand");
  if (brand && /^[a-z0-9]{2,40}$/.test(brand)) view.brand = brand;
  const type = params.get("type")?.trim();
  if (type) view.type = type.slice(0, 60);
  const [min, max] = ["min", "max"].map((name) => { const n = params.get(name); return n && /^\d{1,9}$/.test(n) ? Number(n) : undefined; });
  if (min != null) view.min = min;
  if (max != null && (min == null || max >= min)) view.max = max;
  if (params.has("avail")) view.avail = true;
  if (params.has("near")) view.near = true;
  if (params.has("cart")) view.cart = true;
  return view;
}

/** The route a path and query name. Codes are upper case (a link typed in lower case still opens the store). */
export function parseRoute(path: string, query = ""): Route {
  const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.length === 0) return { kind: "home" };
  if (parts[0] === "s" && parts[1] && CODE.test(parts[1])) {
    const code = parts[1].toUpperCase();
    if (parts.length === 2) return { kind: "store", code, view: readView(query) };
    if (parts.length === 4 && parts[2] === "p" && ID.test(parts[3])) {
      const option = new URLSearchParams(query).get("option");
      return { kind: "product", code, id: parts[3], ...(option && ID.test(option) ? { option } : {}), view: readView(query) };
    }
    if (parts.length === 3 && (parts[2] === "sections" || parts[2] === "account" || parts[2] === "saved")) return { kind: parts[2], code };
    if (parts.length === 3 && parts[2] === "chat") {
      const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
      const product = params.get("product"), option = params.get("option");
      const route: Extract<Route, { kind: "chat" }> = { kind: "chat", code };
      if (product && ID.test(product)) { route.product = product; if (option && ID.test(option)) route.option = option; }
      return route;
    }
    if (parts.length === 3 && parts[2] === "checkout") {
      const reorder = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query).get("reorder");
      return reorder && UUID.test(reorder) ? { kind: "checkout", code, reorder: reorder.toLowerCase() } : { kind: "checkout", code };
    }
  }
  if (parts[0] === "c" && parts.length === 2 && TOKEN.test(parts[1])) return { kind: "prepared", token: parts[1] };
  if (parts[0] === "notices" && parts.length === 1) return { kind: "notices" };
  if (parts[0] === "orders" && parts.length === 1) return { kind: "orders", view: readTab(query) };
  if (parts[0] === "orders" && parts.length === 2 && UUID.test(parts[1])) {
    const { tab } = readTab(query);
    return tab ? { kind: "order", id: parts[1].toLowerCase(), tab } : { kind: "order", id: parts[1].toLowerCase() };
  }
  if (parts[0] === "orders" && parts.length === 3 && UUID.test(parts[1]) && parts[2] === "reorder") {
    const { tab } = readTab(query);
    const area = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query).get("area");
    const route: Extract<Route, { kind: "reorder" }> = { kind: "reorder", id: parts[1].toLowerCase() };
    if (tab) route.tab = tab;
    if (area && UUID.test(area)) route.area = area.toLowerCase();
    return route;
  }
  return { kind: "unknown", path };
}

function writeView(view: StoreView) {
  const params = new URLSearchParams();
  if (view.q) params.set("q", view.q);
  if (view.q && view.was) params.set("was", view.was);
  if (view.sort && view.sort !== "featured") params.set("sort", view.sort);
  if (view.cat) params.set("cat", view.cat);
  if (view.sec) params.set("sec", view.sec);
  if (view.brand) params.set("brand", view.brand);
  if (view.type) params.set("type", view.type);
  if (view.min != null) params.set("min", String(view.min));
  if (view.max != null) params.set("max", String(view.max));
  if (view.avail) params.set("avail", "");
  if (view.near) params.set("near", "");
  if (view.cart) params.set("cart", "");
  const text = params.toString().replace(/\b(cart|avail|near)=(?=&|$)/g, "$1");
  return text ? `?${text}` : "";
}

/** The address of a route: what goes in the bar and in a shared link. */
export function routePath(route: Route): string {
  switch (route.kind) {
    case "home": return "/";
    case "store": return `/s/${route.code}${writeView(route.view)}`;
    case "product": {
      const view = writeView(route.view);
      return `/s/${route.code}/p/${encodeURIComponent(route.id)}${view}${route.option ? (view ? "&" : "?") + "option=" + encodeURIComponent(route.option) : ""}`;
    }
    case "sections": case "account": case "saved": return `/s/${route.code}/${route.kind}`;
    case "chat": {
      const params = new URLSearchParams();
      if (route.product) params.set("product", route.product);
      if (route.product && route.option) params.set("option", route.option);
      const text = params.toString();
      return `/s/${route.code}/chat${text ? `?${text}` : ""}`;
    }
    case "checkout": return `/s/${route.code}/checkout${route.reorder ? `?reorder=${route.reorder}` : ""}`;
    case "prepared": return `/c/${route.token}`;
    case "notices": return "/notices";
    case "orders": return `/orders${route.view.tab ? `?tab=${route.view.tab}` : ""}`;
    case "order": return `/orders/${route.id}${route.tab ? `?tab=${route.tab}` : ""}`;
    case "reorder": {
      const params = new URLSearchParams();
      if (route.tab) params.set("tab", route.tab);
      if (route.area) params.set("area", route.area);
      const text = params.toString();
      return `/orders/${route.id}/reorder${text ? `?${text}` : ""}`;
    }
    case "unknown": return route.path;
  }
}

/** Whether moving from one route to another is a step deeper (the new screen enters from the left in right-to-left)
 *  or a step back. Same depth (a filter, the cart) is neither: the screen stays and only its content changes. */
export function depthOf(route: Route) {
  return route.kind === "reorder" ? 3
    : route.kind === "product" || route.kind === "checkout" || route.kind === "order" || route.kind === "chat" || route.kind === "saved" || route.kind === "notices" ? 2
    : route.kind === "home" || route.kind === "unknown" ? 0 : 1;
}

/** The bottom bar's destinations. */
export type Tab = "home" | "sections" | "cart" | "orders" | "account";
/** The tab a route belongs to, or null where the bar gives way to the screen's own action (the open cart with its total, a
 *  product, the checkout, one order, the conversation, the front door). */
export function tabOf(route: Route): Tab | null {
  switch (route.kind) {
    case "store": return route.view.cart ? null : "home";
    case "sections": case "orders": case "account": return route.kind;
    case "saved": return "account";
    default: return null;
  }
}
/** A tab's own first page: going from one to another is a change of place, not a step in or out. */
export const isRoot = (route: Route) => (route.kind === "store" ? !route.view.cart && !isList(route.view) : route.kind === "sections" || route.kind === "orders" || route.kind === "account");
/** The store a route is in, if it says one. */
export const codeOf = (route: Route) => ("code" in route ? route.code : null);

/** Which way a move went, from where it started to where it landed (depths of routes, or of history entries). */
export type Step = "forward" | "back" | "none";
export function stepOf(from: number, to: number): Step {
  return to > from ? "forward" : to < from ? "back" : "none";
}

/** Where to go back to after signing in: only one of the store's own addresses, never an outside link. */
export function safeReturn(target: string | null | undefined): string {
  if (!target || !target.startsWith("/") || target.startsWith("//")) return "/";
  const [path, query = ""] = target.split("?");
  const route = parseRoute(path, query);
  return route.kind === "unknown" ? "/" : routePath(route);
}
