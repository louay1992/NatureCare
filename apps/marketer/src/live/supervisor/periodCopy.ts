// How the team lists name their period (NC355-85): the count of days in correct Arabic («7 أيام», «30 يوماً»), never
// «7 يوماً», with the same helper as «حسابي»'s earnings heading and the vouchers.
import { daysCount } from "../goals/model.ts";
import type { OrderState } from "./data.ts";

/** What each state of the team orders list holds, by the rule of the home figure that opens it (NC355-07). */
export function ordersRule(state: OrderState, days: number) {
  switch (state) {
    case "all": return `أُنشئت في آخر ${daysCount(days)}، دون الملغاة`;
    case "delivered": return `سُلّمت في آخر ${daysCount(days)}، مهما كان تاريخ إنشائها`;
    case "open": return "مفتوحة الآن، مهما كان تاريخ إنشائها";
    case "cancelled": return `ملغاة أو مرتجعة، أُنشئت في آخر ${daysCount(days)}`;
  }
}

/** A team row's label for her orders in the period. */
export const memberPeriodLabel = (days: number) => `طلبات ${daysCount(days)}`;
