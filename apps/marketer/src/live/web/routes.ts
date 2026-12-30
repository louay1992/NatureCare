// The web address of the screen she is on, so a reload, an iOS tab the browser discarded and reopened, or a shared
// window comes back to the same tab and screens (owner, 7 December 2026: the web app works like the phone app).
//
//   ?s=<tab>[:<products view>]/<screen>[:<arg>]/<screen>…     e.g. ?s=orders/order:6f1c…   ?s=account/wallet:pickups
//
// - Only what identifies a screen is written: an order or product id, the wallet's two views, a few named screens. No
//   customer's name or phone (the customer details key), no receipt a link opened, no club focus or celebration.
// - Reading is strict: the tab must be known, every segment is checked (ids by their shape), and parsing stops at the
//   first unknown segment, so a damaged or foreign address opens what it can and never guesses a screen. The order
//   screen shows only her own orders, and the money screens (wallet, investment, ads) are dropped while the wallet lock
//   is on, so a reload never skips the device check.
// - A checkout comes back as its cart: a reload never lands on a sent order's confirmation.
// - Push links (/marketer.html?order=…, ?pickup=…, ?club=…, ?notification=1, ?invest=1) are opened once and taken out
//   of the address (cleanDeepLink); the `s` parameter is never confused with them.
//
// Pure: tests/web-routes.test.ts.
import type { InvestRoute } from "../invest/routes.ts";
import type { AdsEntry } from "../ads/AdsRoot.tsx";
import type { ClubFocus } from "../screens/Programme.tsx";
import type { Tab } from "../storefront/BottomNav.tsx";
import { notificationDestination } from "../storefront/notificationDestination.ts";

export type Layer = { k: "product"; id: string } | { k: "cart" } | { k: "checkout" } | { k: "order"; id: string } |
  { k: "personalShop"; view?: "history" } | { k: "offers" } | { k: "settings"; view?: "storage" | "security" } | { k: "customers"; details?: string } | { k: "wallet"; view: "statement" | "pickups"; receipt?: string } | { k: "activity" } | { k: "programme"; focus?: ClubFocus; via?: "portal" }
  // The investment section: its own header and stack of screens, started at the screen she opened. `from` names where
  // «back to …» leads when it was opened from the financial wallet (a transfer receipt).
  | { k: "invest"; route: InvestRoute; from?: "wallet" } | { k: "telecom" } | { k: "ads"; entry?: AdsEntry } | { k: "monthly" } | { k: "monthlyDestination"; view: "orders" | "catalog" | "offers" }
  // «معرض الزبائن» (docs/customer-app-plan.ar.md §5.2): her showcase, opened from «حسابي» or a showcase notice.
  | { k: "showcase" }
  // «محادثات الزبائن»: the conversations of her store, or one of them (from its notice).
  | { k: "chats"; room?: string };
export type ProductsView = "home" | "catalog" | "directory" | "offers";
export type ShellRoute = { tab: Tab; productsView: ProductsView; layers: Layer[] };
export type NavDirection = "forward" | "back" | "replace" | "none";

export const ROUTE_PARAM = "s";
/** The parameters of a push link, opened once and then removed from the address. */
export const DEEP_LINK_PARAMS = ["order", "pickup", "club", "goal", "celebrate", "notification", "invest", "team_notice", "plus_campaign", "plus_ticket", "product", "province", "binding_id", "app_scope"] as const;
const TABS: readonly Tab[] = ["home", "products", "orders", "account"];
const MAX_LAYERS = 8;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const productId = /^[A-Za-z0-9_-]{1,64}$/;
const MONEY = new Set<Layer["k"]>(["wallet", "invest", "ads", "telecom"]);

function segment(layer: Layer): string {
  switch (layer.k) {
    case "product": return "product:" + layer.id;
    case "order": return "order:" + layer.id;
    case "personalShop": return layer.view === "history" ? "personalShop:history" : "personalShop";
    case "settings": return layer.view ? "settings:" + layer.view : "settings";
    case "wallet": return "wallet:" + layer.view;
    case "monthlyDestination": return "monthlyDestination:" + layer.view;
    // The section's inner screens are its own stack; the address keeps the section.
    case "invest": return "invest:hub";
    case "chats": return layer.room ? "chats:" + layer.room : "chats";
    default: return layer.k;
  }
}

/** The `s` value for a route, or "" at the root (home, nothing open). */
export function routeToParam(route: ShellRoute): string {
  const root = route.tab === "products" && route.productsView !== "home" ? "products:" + route.productsView : route.tab;
  if (root === "home" && !route.layers.length) return "";
  return [root, ...route.layers.slice(0, MAX_LAYERS).map(segment)].join("/");
}

/** The address (path, search, hash) for a route, keeping the page's path and any other parameter except a push link's
 *  (already opened by then: it must never come back into the address with a later history entry). */
export function routeHref(href: string, route: ShellRoute): string {
  const url = new URL(href);
  // «auth» names the sign-in pages (web/registerDraft.ts): the signed-in app never keeps it.
  const others = [...url.searchParams].filter(([name]) => name !== ROUTE_PARAM && name !== "auth" && !(DEEP_LINK_PARAMS as readonly string[]).includes(name))
    .map(([name, value]) => encodeURIComponent(name) + "=" + encodeURIComponent(value));
  const param = routeToParam(route);
  // Written by hand: «/» and «:» stay readable (URLSearchParams would escape them).
  const query = [...others, ...(param ? [ROUTE_PARAM + "=" + param.split("/").map((part) => part.split(":").map(encodeURIComponent).join(":")).join("/")] : [])].join("&");
  return url.pathname + (query ? "?" + query : "") + url.hash;
}

function readLayer(text: string): Layer | null {
  const [kind, arg, extra] = text.split(":");
  if (extra !== undefined) return null;
  switch (kind) {
    case "product": return arg && productId.test(arg) ? { k: "product", id: arg } : null;
    case "order": return arg && uuid.test(arg) ? { k: "order", id: arg } : null;
    case "monthlyDestination": return arg === "orders" || arg === "catalog" || arg === "offers" ? { k: "monthlyDestination", view: arg } : null;
    case "wallet": return arg === "statement" || arg === "pickups" ? { k: "wallet", view: arg } : null;
    case "invest": return arg === "hub" ? { k: "invest", route: { k: "hub" } } : null;
    case "personalShop": return arg === undefined ? { k: "personalShop" } : arg === "history" ? { k: "personalShop", view: "history" } : null;
    // Keep old account/settings addresses on the renamed profile.
    case "settings": return arg === undefined ? { k: "settings" } :
      arg === "storage" || arg === "security" ? { k: "settings", view: arg } : null;
    case "cart": case "checkout": case "offers": case "customers": case "activity": case "programme": case "telecom": case "ads": case "monthly": case "showcase":
      return arg === undefined ? { k: kind } : null;
    case "chats": return arg === undefined ? { k: "chats" } : uuid.test(arg) ? { k: "chats", room: arg } : null;
    default: return null;
  }
}

/** The route an address asks for, or null when it names none. */
export function readRoute(search: string, { walletLocked }: { walletLocked: boolean }): ShellRoute | null {
  const value = new URLSearchParams(search).get(ROUTE_PARAM);
  if (!value) return null;
  const [root, ...rest] = value.split("/");
  const [tab, view, more] = root.split(":") as [Tab, string | undefined, string | undefined];
  if (!TABS.includes(tab) || more !== undefined) return null;
  const productsView: ProductsView = tab === "products" && (view === "catalog" || view === "directory" || view === "offers") ? view : "home";
  if (view !== undefined && productsView === "home") return null;
  const layers: Layer[] = [];
  for (const text of rest) {
    if (layers.length >= MAX_LAYERS || layers.at(-1)?.k === "activity") break;
    const layer = readLayer(text);
    if (!layer || (walletLocked && MONEY.has(layer.k))) break;
    // A telecom link can only ever open the empty root. Never restore a review or a payment.
    if (layer.k === "telecom" && (layers.length || (tab !== "home" && tab !== "account"))) break;
    if (layers.at(-1)?.k === "telecom") break;
    // Ads and the monthly activity open directly above NatureCare Plus.
    if ((layer.k === "ads" || layer.k === "monthly") && layers.at(-1)?.k !== "programme") break;
    if (layer.k === "monthlyDestination" && layers.at(-1)?.k !== "monthly") break;
    // A checkout is restored as its cart (already below it); its confirmation is never replayed.
    if (layer.k === "checkout") continue;
    // The same screen twice in a row (a hand-made or stale address) is one screen.
    if (same(layers.at(-1), layer)) continue;
    layers.push(layer);
  }
  return { tab, productsView, layers };
}

/**
 * A plain order link already names the first screen. Start there so the shell cannot write Home
 * between the link listener cleaning the URL and its deferred notification callback. The listener
 * still owns the one-time sync, including orders outside the first page. Never anticipate a worker
 * link (even an empty binding/scope needs verification), a wallet gate or a supervisor notification.
 */
export function launchRoute(search: string, options: { walletLocked: boolean }): ShellRoute | null {
  const params = new URLSearchParams(search);
  if (params.has("order") && !params.has("binding_id") && !params.has("app_scope") && !params.has(ROUTE_PARAM)) {
    const target = notificationDestination("/marketer?" + params);
    if (target?.kind === "order") return { tab: "orders", productsView: "home", layers: [{ k: "order", id: target.id }] };
  }
  return readRoute(search, options);
}

/** What the account can open, known only once its personal-shop context has loaded. */
export type RestoreGates = { personalShop: boolean; personalMarketer: boolean; offers: boolean };
/**
 * A restored stack cut at the first screen whose entry this account does not have (the shell's own gates): the personal
 * shop itself only for the leadership roles («حسابي»), its order history for anyone while it is open («طلباتي»), and
 * «العروض» only while there are offers. Returns the same array when nothing is cut.
 */
export function gateRestored(layers: Layer[], gates: RestoreGates): Layer[] {
  const cut = layers.findIndex((layer) =>
    (layer.k === "personalShop" && (!gates.personalShop || (layer.view !== "history" && gates.personalMarketer))) ||
    (layer.k === "offers" && !gates.offers));
  return cut < 0 ? layers : layers.slice(0, cut);
}

/** The address without a push link's parameters, or null when it carries none. */
export function cleanDeepLink(href: string): string | null {
  const url = new URL(href);
  if (!DEEP_LINK_PARAMS.some((name) => url.searchParams.has(name))) return null;
  for (const name of DEEP_LINK_PARAMS) url.searchParams.delete(name);
  const raw = url.searchParams.get(ROUTE_PARAM);
  url.searchParams.delete(ROUTE_PARAM);
  const query = [url.searchParams.toString(), raw ? ROUTE_PARAM + "=" + raw : ""].filter(Boolean).join("&");
  return url.pathname + (query ? "?" + query : "") + url.hash;
}

/** The screens under the notification centre, which opens over a screen without being one. */
const screens = (layers: readonly Layer[]) => (layers.at(-1)?.k === "activity" ? layers.slice(0, -1) : layers);
const same = (a: Layer | undefined, b: Layer | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** Which way a change of the layer stack moves: deeper is forward, shallower is back, a swap of the top is a replacement. */
export function navDirection(before: readonly Layer[], after: readonly Layer[]): NavDirection {
  const from = screens(before), to = screens(after);
  if (to.length > from.length) return "forward";
  if (to.length < from.length) return "back";
  return same(from.at(-1), to.at(-1)) ? "none" : "replace";
}
