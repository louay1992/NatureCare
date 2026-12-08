// The pickup composer's keyboard ("compact") mode, as pure rules: what the slim strip under the title bar says on each
// step, how the step rail reads once folded, how far the keyboard reaches into the composer, where a focused field is
// scrolled to, and where the keyboard's last action goes. ComposerFrame and WithdrawalForm hold the views; this file
// holds the decisions so they can be tested without a device.

export type ComposerStep = "delivery" | "amount" | "confirm";
export type StripSlot = { label: string; value: number | null };
/** The pump meter's gauge: the share of the balance left (1 full) and where the quick picks land. */
export type StripGauge = { ratio: number; ticks: number[] };
export type ComposerStripModel = { lead: StripSlot; side: StripSlot; gauge?: StripGauge };

/**
 * The strip that replaces the hero while the keyboard is open. The lead slot carries the live (pump) counter: the
 * balance until there is an amount, then what stays available after the request, under one name everywhere. On the
 * amount step the strip is the pump meter itself, so its gauge takes the place of the step line.
 */
export function composerStrip(step: ComposerStep, { available, requested, net, gauge }: {
  available: number; requested: number | null; net: number | null; gauge?: StripGauge;
}): ComposerStripModel {
  const asked = requested != null && Number.isFinite(requested) && requested > 0 ? requested : 0;
  const label = asked > 0 ? "المتاح بعد الطلب" : step === "amount" ? "المتاح للقبض" : "رصيدك المتاح";
  const value = Math.max(0, (Math.round(available * 100) - Math.round(asked * 100)) / 100);
  return { lead: { label, value }, side: { label: "الصافي", value: net }, ...(step === "amount" && gauge ? { gauge } : {}) };
}

/** The folded step rail: «1/3 · بيانات التسليم». */
export function stepCaption(index: number, labels: string[]): string {
  if (!labels.length) return "";
  const at = Math.min(labels.length - 1, Math.max(0, Math.round(index)));
  return `${at + 1}/${labels.length} · ${labels[at]}`;
}

/** How much of the composer the keyboard covers (both in window coordinates, dp). */
export function keyboardOverlap(frameTop: number, frameHeight: number, keyboardTop: number): number {
  if (!Number.isFinite(keyboardTop) || keyboardTop <= 0) return 0;
  return Math.max(0, Math.round(frameTop + frameHeight - keyboardTop));
}

/** Compact mode: the focused field's label sits just under the sticky strip (the top of the scroll viewport). */
export function focusScrollTarget({ fieldTop, labelSpace, margin, maxScroll }: {
  fieldTop: number; labelSpace: number; margin: number; maxScroll: number;
}): number {
  return Math.round(Math.min(Math.max(0, fieldTop - labelSpace - margin), Math.max(0, maxScroll)));
}

/** Expanded mode: scroll as little as possible to keep [top, bottom] (content coordinates) in view. */
export function keepVisibleTarget({ top, bottom, scroll, viewport, margin, maxScroll }: {
  top: number; bottom: number; scroll: number; viewport: number; margin: number; maxScroll: number;
}): number {
  let target = scroll;
  if (bottom + margin > scroll + viewport) target = bottom + margin - viewport;
  if (top - margin < target) target = top - margin;
  return Math.round(Math.min(Math.max(0, target), Math.max(0, maxScroll)));
}

export type DeliveryField = "name" | "province" | "region" | "phone" | "note";

/** The field the keyboard's "next" key moves to from a text field of the delivery step. */
export function nextDeliveryField(from: "name" | "phone", { alternatePhone }: { alternatePhone: boolean }): "phone" | "note" {
  return from === "name" && alternatePhone ? "phone" : "note";
}

/** The keyboard's «تم» on the last field: submit the step when it is complete, or the first field (in screen order)
 * that still needs her. */
export function deliveryGap({ needsName, nameValid, needsProvince, provinceChosen, placeChosen, needsPhone, phoneValid, noteValid }: {
  needsName: boolean; nameValid: boolean; needsProvince: boolean; provinceChosen: boolean; placeChosen: boolean;
  needsPhone: boolean; phoneValid: boolean; noteValid: boolean;
}): DeliveryField | "ready" {
  if (needsName && !nameValid) return "name";
  if (!placeChosen) return needsProvince && !provinceChosen ? "province" : "region";
  if (needsPhone && !phoneValid) return "phone";
  if (!noteValid) return "note";
  return "ready";
}

/** Web test hook (the browser has no soft keyboard): the journey dispatches this event with `{ height }` to stand in
 * for the keyboard opening (height > 0) or closing (0). Native builds never listen to it. */
export const SIMULATED_KEYBOARD_EVENT = "naturecare:keyboard";

/**
 * Compact mode keeps the title bar, the slim strip and the footer, and the form scrolls between them. Whether that space
 * still holds the focused field and its label with the strip shown; on a very short screen (320 × 568 with its keyboard
 * up) it does not, and the strip folds away too. Until everything is measured the strip stays.
 */
export function stripFits({ body, bar, strip, footer, field }: { body: number; bar: number; strip: number; footer: number; field: number }): boolean {
  if (!(body > 0 && bar > 0 && strip > 0)) return true;
  return body - bar - strip - footer >= field;
}
