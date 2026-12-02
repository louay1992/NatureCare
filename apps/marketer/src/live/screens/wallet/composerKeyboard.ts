// The pickup composer's keyboard ("compact") mode, as pure rules: what the slim strip under the title bar says on each
// step, how the step rail reads once folded, how far the keyboard reaches into the composer, where a focused field is
// scrolled to, and where the keyboard's last action goes. ComposerFrame and WithdrawalForm hold the views; this file
// holds the decisions so they can be tested without a device.

export type ComposerStep = "delivery" | "amount" | "confirm";
export type StripSlot = { label: string; value: number | null; /** For the narrower side slot. */ short?: string };
export type ComposerStripModel = { lead: StripSlot; side: StripSlot };

/** The strip that replaces the hero while the keyboard is open. The lead slot carries the live (pump) counter. */
export function composerStrip(step: ComposerStep, { remaining, net }: { remaining: number; net: number | null }): ComposerStripModel {
  const balance: StripSlot = { label: "رصيدك بعد الطلب", short: "المتبقي", value: Math.max(0, remaining) };
  const received: StripSlot = { label: "الصافي", value: net };
  // While typing the amount, what she receives is the figure that moves; elsewhere the balance leads.
  return step === "amount" ? { lead: received, side: balance } : { lead: balance, side: received };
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
  const wanted = Math.max(0, fieldTop - labelSpace - margin);
  return Math.round(Math.min(wanted, Math.max(0, maxScroll)));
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
