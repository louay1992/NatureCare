// The investment section's own small route stack. Pure, no React (tests/invest-routes.test.ts).
//
// The hub is the root for a supervisor; for a marketer the hub lives in the «استثماري» tab of NatureCare Plus and the
// stack starts at the screen she opened. Going back from the root leaves the section (the caller decides where to).
// Right to left: a screen opened from a list enters from the left edge, and going back enters from the right; a
// receipt or a result rises; replacing a screen by its peer fades.
import type { Direction } from "./types.ts";

export type InvestRoute =
  | { k: "hub" }
  | { k: "transfer"; direction?: Direction; amount?: number; reason?: string }
  | { k: "transferReceipt"; id: string; fresh?: boolean }
  | { k: "statement" }
  | { k: "depositNew"; channel?: "cash" | "shamcash" }
  | { k: "deposits" }
  | { k: "deposit"; id: string; fresh?: boolean }
  | { k: "products" }
  | { k: "positions" }
  | { k: "position"; id: string; fresh?: boolean }
  | { k: "campaigns" }
  | { k: "campaign"; id: string }
  | { k: "baskets" }
  | { k: "basket"; id: string };

export type Move = "forward" | "back" | "rise" | "fade";
export type Stack = { routes: InvestRoute[]; move: Move; turn: number };

const idOf = (route: InvestRoute) => ("id" in route ? route.id : "");
export const routeKey = (route: InvestRoute) => `${route.k}:${idOf(route)}`;
export const sameRoute = (a: InvestRoute | undefined, b: InvestRoute) => !!a && routeKey(a) === routeKey(b);

export const startStack = (route: InvestRoute): Stack => ({ routes: [route], move: "fade", turn: 0 });
export const topRoute = (stack: Stack) => stack.routes[stack.routes.length - 1];

const rises = (route: InvestRoute) => route.k === "transferReceipt" || (route.k === "deposit" && !!route.fresh) || (route.k === "position" && !!route.fresh);

/** Opens a screen over the current one. Opening the screen already on top changes nothing (a double tap). */
export function pushRoute(stack: Stack, route: InvestRoute): Stack {
  if (sameRoute(topRoute(stack), route)) return stack;
  return { routes: [...stack.routes, route], move: rises(route) ? "rise" : "forward", turn: stack.turn + 1 };
}
/** One step back, or null at the root: the caller leaves the section. */
export function popRoute(stack: Stack): Stack | null {
  if (stack.routes.length <= 1) return null;
  return { routes: stack.routes.slice(0, -1), move: "back", turn: stack.turn + 1 };
}
/** Replaces the top screen (a flow turning into its result): Back never returns to a form that was already sent. */
export function replaceRoute(stack: Stack, route: InvestRoute): Stack {
  return { routes: [...stack.routes.slice(0, -1), route], move: rises(route) ? "rise" : "fade", turn: stack.turn + 1 };
}
/** Back to the nearest screen of this kind below the top, keeping what is under it. If absent it opens over the hub when
 * the stack is rooted there, and alone otherwise: a finished form or its receipt is never left underneath. */
export function returnTo(stack: Stack, route: InvestRoute): Stack {
  for (let index = stack.routes.length - 2; index >= 0; index--) {
    if (stack.routes[index].k === route.k) return { routes: stack.routes.slice(0, index + 1), move: "back", turn: stack.turn + 1 };
  }
  return { routes: stack.routes[0].k === "hub" ? [stack.routes[0], route] : [route], move: "fade", turn: stack.turn + 1 };
}

const titles: Record<InvestRoute["k"], string> = {
  hub: "استثماري", transfer: "تحويل داخلي", transferReceipt: "إيصال التحويل", statement: "سجل المحفظة", depositNew: "إيداع في المحفظة",
  deposits: "طلبات الإيداع", deposit: "طلب إيداع", products: "استثماري المختار", positions: "مشاركاتي", position: "تفاصيل المشاركة",
  campaigns: "الفرص الجماعية", campaign: "فرصة جماعية", baskets: "السلال", basket: "سلة استثمارية",
};
export const routeTitle = (route: InvestRoute) => titles[route.k];
