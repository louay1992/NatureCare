import { sinceLabel } from "./changes.ts";

/** How long the prices stay unconfirmed before the line shows: most checks end sooner. */
export const PRICE_CHECK_AFTER = 1_500;

export function priceCheckMessage(since: number, now: number) {
  const when = sinceLabel(since, now);
  return `الأسعار والعروض بانتظار التأكيد، وقد يتغيّر بعضها بعد قليل. تابعي التصفّح. آخر تأكيد ${when === "الآن" ? "قبل أقل من دقيقة" : when}.`;
}
