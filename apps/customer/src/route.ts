// The store's addresses, as a pure function of the path and the query (no window here, so node tests read it).
//
//   /                          the front door: no store yet (a pasted or scanned link takes the customer further)
//   /s/<code>                  her store
//   /s/<code>/p/<productId>    one product in it
//   /s/<code>/checkout         confirming her order (signed in, linked to this store)
//   /s/<code>/checkout?reorder=<orderId>   confirming one of her orders again, at today's prices (its lines, not the cart)
//   /c/<token>                 a cart she prepared for this customer (stage 3; read here so a link never falls through)
//   /orders[?tab=active]       «طلباتي»: her orders, one tab at a time (signed in; a signed-out visit signs in and stays)
//   /orders/<orderId>          one of her orders: where it is now, what comes next, its steps and its receipt
//   /orders/<orderId>/reorder[?area=]  «أعد الطلب»: that order at today's prices, then and now, before anything is
//                              created (`area`: another area she chose, kept through the confirmation and Back)
//
// The store's own view state (search, sort, category, the open cart) rides in the query, so a reload or the browser's
// back button returns to exactly what the customer was looking at.

export type SortKey = "featured" | "price_asc" | "price_desc" | "name";
export const SORT_KEYS: SortKey[] = ["featured", "price_asc", "price_desc", "name"];

export type StoreView = { q?: string; sort?: SortKey; cat?: string; cart?: boolean };

/** «طلباتي»'s tabs, as the server names them (customer_my_orders). «الكل» is the default and is not written. */
export type OrdersTab = "all" | "active" | "completed" | "cancelled";
export const ORDER_TABS: OrdersTab[] = ["all", "active", "completed", "cancelled"];
export type OrdersView = { tab?: Exclude<OrdersTab, "all"> };

export type Route =
  | { kind: "home" }
  | { kind: "store"; code: string; view: StoreView }
  | { kind: "product"; code: string; id: string; view: StoreView }
  /** `reorder`: the order whose lines she confirms again (its comparison), instead of the cart. */
  | { kind: "checkout"; code: string; reorder?: string }
  | { kind: "prepared"; token: string }
  | { kind: "orders"; view: OrdersView }
  /** `tab`: the list it was opened from, so Back from a link lands on that tab. */
  | { kind: "order"; id: string; tab?: OrdersView["tab"] }
  | { kind: "reorder"; id: string; tab?: OrdersView["tab"]; area?: string }
  | { kind: "unknown"; path: string };

const CODE = /^[A-Za-z0-9]{5,12}$/;
const ID = /^[A-Za-z0-9-]{1,64}$/;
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
    if (parts.length === 4 && parts[2] === "p" && ID.test(parts[3])) return { kind: "product", code, id: parts[3], view: readView(query) };
    if (parts.length === 3 && parts[2] === "checkout") {
      const reorder = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query).get("reorder");
      return reorder && UUID.test(reorder) ? { kind: "checkout", code, reorder: reorder.toLowerCase() } : { kind: "checkout", code };
    }
  }
  if (parts[0] === "c" && parts.length === 2 && TOKEN.test(parts[1])) return { kind: "prepared", token: parts[1] };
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
  if (view.sort && view.sort !== "featured") params.set("sort", view.sort);
  if (view.cat) params.set("cat", view.cat);
  if (view.cart) params.set("cart", "");
  const text = params.toString().replace(/cart=(&|$)/, "cart$1");
  return text ? `?${text}` : "";
}

/** The address of a route: what goes in the bar and in a shared link. */
export function routePath(route: Route): string {
  switch (route.kind) {
    case "home": return "/";
    case "store": return `/s/${route.code}${writeView(route.view)}`;
    case "product": return `/s/${route.code}/p/${encodeURIComponent(route.id)}${writeView(route.view)}`;
    case "checkout": return `/s/${route.code}/checkout${route.reorder ? `?reorder=${route.reorder}` : ""}`;
    case "prepared": return `/c/${route.token}`;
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
    : route.kind === "product" || route.kind === "checkout" || route.kind === "order" ? 2
    : route.kind === "store" || route.kind === "prepared" || route.kind === "orders" ? 1 : 0;
}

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
