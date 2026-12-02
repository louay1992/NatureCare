// Pure checks for the shipping settings screen: the days typed per area and the placeholders of the reminder message.
import { latinDigits } from "./shipping.ts";
import { shippingDaysValid } from "./shipping-stock.ts";

/** The placeholders the reminder message understands, with their Arabic names. */
export const reminderPlaceholders: [string, string][] = [["{name}", "اسم الزبون"], ["{company}", "الشركة"], ["{waybill}", "البوليصة"], ["{days}", "الأيام"]];

/** The days typed in a field: Arabic digits accepted, empty or junk is NaN. */
export const parseDays = (text: string) => (/^\d{1,3}$/.test(latinDigits(text).trim()) ? Number(latinDigits(text).trim()) : NaN);

/** The first thing wrong with an area's two numbers, in Arabic, or null (1 <= pickup < return <= 120). */
export function daysIssue(pickup: number, ret: number): string | null {
  if (!Number.isInteger(pickup) || !Number.isInteger(ret)) return "اكتب عددين صحيحين.";
  if (pickup < 1 || ret > 120) return "الأيام من 1 إلى 120.";
  return shippingDaysValid(pickup, ret) ? null : "يوم الاستلام يجب أن يسبق يوم الاسترداد.";
}

/** Placeholders in a template that are not one of the four. */
export const unknownPlaceholders = (text: string) => [...new Set((text.match(/\{[^}\s]*\}/g) || []).filter((p) => !reminderPlaceholders.some(([k]) => k === p)))];

/** The message as the captain reads and edits it: each placeholder shown by its Arabic name ({name} → {اسم الزبون}). */
export const templateForDisplay = (text: string) => reminderPlaceholders.reduce((t, [k, label]) => t.split(k).join(`{${label}}`), text);
/** Back to the stored form the WhatsApp link fills in ({اسم الزبون} → {name}); the English form is accepted as typed. */
export const templateForStorage = (text: string) => reminderPlaceholders.reduce((t, [k, label]) => t.split(`{${label}}`).join(k), text);
