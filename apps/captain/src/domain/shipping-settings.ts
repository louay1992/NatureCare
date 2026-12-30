// Pure rules of the shipping settings: the days typed per area, the words of each line, and the placeholders of the reminder message.
import type { Order } from "./types.ts";
import { countAr } from "./arabic.ts";
import { companyStages, latinDigits } from "./shipping.ts";
import { shippingDaysValid, type ShippingSettingsArea } from "./shipping-stock.ts";
import { DAYS } from "./shipping-desk.ts";
import { tierSummary, type FeeSchedule } from "./shipping-fees.ts";

/** The placeholders the reminder message understands, with their Arabic names. */
export const reminderPlaceholders: [string, string][] = [["{name}", "الاسم"], ["{company}", "الشركة"], ["{waybill}", "البوليصة"], ["{days}", "الأيام"]];

/** The days typed in a field: Arabic digits accepted, empty or junk is NaN. */
export const parseDays = (text: string) => (/^\d{1,3}$/.test(latinDigits(text).trim()) ? Number(latinDigits(text).trim()) : NaN);

/** The first thing wrong with an area's two numbers, in Arabic, or null (1 <= pickup < return <= 120). */
export function daysIssue(pickup: number, ret: number): string | null {
  if (!Number.isInteger(pickup) || !Number.isInteger(ret)) return "اكتب عدد الأيام";
  if (pickup < 1 || ret < 1 || pickup > 120 || ret > 120) return "الأيام من 1 إلى 120";
  return shippingDaysValid(pickup, ret) ? null : "موعد الاستلام يجب أن يسبق موعد الاسترداد";
}

type Place = Pick<ShippingSettingsArea, "name" | "province">;
/** What an area is called: its governorate, with its own name where the captain has two in one governorate. */
export function placeOf(area: Place, all: Place[]): string {
  if (!area.province) return area.name;
  return all.filter((x) => x.province === area.province).length > 1 ? area.province + "، " + area.name : area.province;
}
/** When he is reminded of a parcel of this area, and with which company it goes. */
export const whenWords = (a: Pick<ShippingSettingsArea, "pickup_days" | "return_days" | "company">) =>
  `الاستلام بعد ${countAr(a.pickup_days, DAYS)}، والاسترداد بعد ${countAr(a.return_days, DAYS)}. ${a.company ? "مع " + a.company : "لا شركة لها بعد"}`;

/** What a company takes: its bands, then the governorates where it differs. */
export function feesWords(co: FeeSchedule): string {
  const x = co.exceptions, places = co.areas?.length ? co.areas : x, names = x.map((e) => placeOf(e, places));
  return tierSummary(co.tiers) + (!x.length ? "" : x.length > 2 ? `، و${x.length} ${x.length <= 10 ? "استثناءات" : "استثناءً"}` : "، واستثناء " + names.join(" و"));
}

/** Placeholders in a template that are not one of the four. */
export const unknownPlaceholders = (text: string) => [...new Set((text.match(/\{[^}\s]*\}/g) || []).filter((p) => !reminderPlaceholders.some(([k]) => k === p)))];

/** The message as the captain reads and edits it: each placeholder shown by its Arabic name ({name} → {الاسم}). */
export const templateForDisplay = (text: string) => reminderPlaceholders.reduce((t, [k, label]) => t.split(k).join(`{${label}}`), text);
/** Back to the stored form the WhatsApp link fills in ({الاسم} → {name}); the English form is accepted as typed, and the name it had before. */
export const templateForStorage = (text: string) => [...reminderPlaceholders, ["{name}", "اسم الزبون"]].reduce((t, [k, label]) => t.split(`{${label}}`).join(k), text);

export type Sample = { name: string; company: string; waybill: string; days: number };
/** Who the preview of the message speaks to: a customer whose parcel waits at the company, the longest first, or an example when there is none. */
export function sampleParcel(orders: Order[], companies: Record<string, string>, now: number): Sample {
  const at = (o: Order) => (o.status_at ? Date.parse(o.status_at) : now), rank = (o: Order) => (o.shipping_stage === "arrived" ? 0 : 1);
  const o = orders.filter((x) => x.fulfillment_type === "shipping" && x.status === "in_delivery" && !!x.waybill_no && !!companies[x.shipping_company_id ?? ""] && !!x.shipping_stage && companyStages.includes(x.shipping_stage))
    .sort((a, b) => rank(a) - rank(b) || at(a) - at(b))[0];
  if (!o) return { name: "سارة", company: Object.values(companies)[0] ?? "الأمل للشحن", waybill: "AB12345", days: 8 };
  return { name: o.customer_name, company: companies[o.shipping_company_id as string], waybill: o.waybill_no as string, days: Math.max(1, Math.floor((now - at(o)) / 864e5)) };
}
