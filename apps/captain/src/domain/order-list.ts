// The list of his orders: which states stand on the strip, which lines an area makes, what is left out of its sum, and what his own order may
// move. The page only draws it. Pure.
import { countAr, NEW_ORDERS } from "./arabic.ts";
import { openStatuses, statuses, type OrderFilter } from "./model.ts";
import type { AreaGroup } from "./operations34.ts";
import type { OrderReply } from "../../../../packages/naturecare-ui/src/orderConfirmation";
import { roundSum, take } from "./stand.ts";
import type { Order } from "./types.ts";

/** Cards under the name of their area, cards alone, each area one block, or the dense statement of the round. */
export type Shape = "area" | "single" | "joined" | "dense";
export type Block = "" | "first" | "last" | "only";
export type ListRow =
  | { kind: "head"; key: string; group: AreaGroup<Order>; open: boolean }
  | { kind: "why"; key: string; group: AreaGroup<Order>; text: string; at: number; of: number }
  | { kind: "order"; key: string; order: Order; /** Its area; "" when the list has no heads. */ area: string; /** Where it stands in its block. */ block: Block; /** Its place under the head, for the fold. */ at: number; of: number };

/** Every state of an order and its sign. */
export const STATES: { key: OrderFilter; label: string; icon: string; tone: "plain" | "warn" | "good" | "bad" }[] = [
  { key: "assigned", label: "جديد", icon: "inbox", tone: "plain" },
  { key: "in_delivery", label: "قيد التوصيل", icon: "motorcycle", tone: "plain" },
  { key: "followup", label: "للمتابعة", icon: "replyWait", tone: "warn" },
  { key: "postponed", label: "المؤجلة", icon: "calendar", tone: "warn" },
  { key: "no_answer", label: "لم يتم الرد", icon: "phoneoff", tone: "warn" },
  { key: "closed", label: "الهاتف مغلق", icon: "lock", tone: "warn" },
  { key: "other", label: "ملاحظة", icon: "note", tone: "warn" },
  { key: "delivered", label: "سُلّم", icon: "checkc", tone: "good" },
  { key: "cancelled", label: "ملغى", icon: "xc", tone: "bad" },
  { key: "returned", label: "مرتجع", icon: "undo", tone: "bad" },
];
export const stateOf = (key: OrderFilter) => STATES.find((state) => state.key === key) ?? { key, label: statuses[key as Order["status"]]?.label ?? key, icon: "inbox", tone: "plain" as const };

const MAIN: OrderFilter[] = ["assigned", "in_delivery", "followup"];
export const stripTabs = (open: OrderFilter): OrderFilter[] => (MAIN.includes(open) ? MAIN : [...MAIN.slice(0, 2), open]);
/** Lists of orders that are still his to take somewhere: only there an area has a sum. */
export const isLive = (key: OrderFilter) => key !== "postponed" && (MAIN.includes(key) || openStatuses.includes(key as Order["status"]));

const blockAt = (n: number, all: number): Block => (all === 1 ? "only" : n === 0 ? "first" : n === all - 1 ? "last" : "");
export function listRows({ groups, shape, folded, why }: { groups: AreaGroup<Order>[]; shape: Shape; folded: (key: string) => boolean; why: (orders: Order[]) => string }): ListRow[] {
  if (shape === "single") return groups.flatMap((g) => g.orders).map((order) => ({ kind: "order" as const, key: order.id, order, area: "", block: "", at: 0, of: 0 }));
  const blocks = shape !== "area", dense = shape === "dense";
  return groups.flatMap((group): ListRow[] => {
    const open = dense || !folded(group.key), head: ListRow = { kind: "head", key: "area-" + group.key, group, open };
    if (!open) return [head];
    const text = dense ? "" : why(group.orders), above = text ? 1 : 0, of = group.orders.length + above;
    return [head, ...(text ? [{ kind: "why" as const, key: "why-" + group.key, group, text, at: 0, of }] : []),
      ...group.orders.map((order, n) => ({ kind: "order" as const, key: order.id, order, area: group.key, block: blocks ? blockAt(n, group.orders.length) : "" as const, at: n + above, of }))];
  });
}

/** «خارج المجموع: 50 مدفوع للإدارة، 51 اعتراض مفتوح»: why the sum beside an area is less than its bills. */
export function outsideWords(orders: Order[], replies?: Record<string, OrderReply>) {
  const { outside } = roundSum(orders.filter((o) => openStatuses.includes(o.status)), replies);
  if (!outside.length) return "";
  const words = outside.slice(0, 2).map((o) => `${o.order_no} ${take(o, replies?.[o.id]).why.replace(" عند الإدارة", "")}`).join("، ");
  return `خارج المجموع: ${words}${outside.length > 2 ? ` و${outside.length - 2} غيرها` : ""}`;
}

/** Puts `ids` in their new order into the places they hold among all the others. */
export function placeAmong(all: string[], ids: string[]) {
  const known = new Set(all), next = ids.filter((id) => known.has(id)), moved = new Set(next);
  let n = 0;
  return all.map((id) => (moved.has(id) ? next[n++] : id));
}

/** What he may put in his own order, area by area, and what stands apart. */
export function arrangeBlocks(groups: AreaGroup<Order>[], free: (order: Order) => boolean) {
  return {
    blocks: groups.map((g) => ({ ...g, orders: g.orders.filter(free) })).filter((g) => g.orders.length),
    still: groups.flatMap((g) => g.orders.filter((o) => !free(o))),
  };
}

export function emptyWords(key: OrderFilter, fresh: number): { icon: string; title: string; detail: string; /** New orders wait for him. */ start?: boolean } {
  const state = stateOf(key), say = (title: string, detail = "") => ({ icon: state.icon, title, detail });
  if (key === "assigned") return say("لا طلبات جديدة", "يصلك إشعار فور إسناد طلب إليك، ويظهر هنا.");
  if (key === "in_delivery") return fresh ? { ...say("لم تبدأ جولتك بعد", `معك ${countAr(fresh, NEW_ORDERS)}. ابدأ توصيل أولها فيظهر هنا.`), start: true } : say("لا طلبات في الطريق", "كل طلب تبدأ توصيله يظهر هنا.");
  if (key === "followup") return say("لا أحد ينتظر اتصالك", "من لم يرد أو كان مغلقاً يظهر هنا مع موعد الاتصال.");
  if (key === "postponed") return say("لا مواعيد مؤجلة", "ما تؤجله لموعد متفق عليه ينتظرك هنا.");
  if (key === "delivered") return say("لم تسلّم طلباً بعد", "ما تسلّمه يظهر هنا.");
  if (key === "cancelled") return say("لا طلبات ملغاة");
  if (key === "returned") return say("لا طلبات مرتجعة");
  return say(`لا طلبات في «${state.label}»`);
}
