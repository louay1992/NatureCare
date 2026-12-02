// The pure parts of the shipping card badge (no react-native import, so node tests can load them): how far along the
// journey a stage is, which glyph it wears, how the badge lays out per density and room, and a small pool that limits
// how many truck loops run at once.
import type { ShippingStage } from "../domain/types";
import { dueBadge, journeyPoint } from "../domain/shipping.ts";

export type BadgeDensity = "comfortable" | "compact" | "dense";
export type CardGlyph = "truck" | "parcel" | "check" | "return" | "fail";

/** The five points of the card's mini-journey (0 confirm ... 4 finished); the same points as the sheet's journey bar. */
export function stagePoint(stage: ShippingStage): 0 | 1 | 2 | 3 | 4 {
  return journeyPoint(stage);
}

/** One slim segment per point: filled when the journey has reached it. */
export function segmentsFilled(stage: ShippingStage): [boolean, boolean, boolean, boolean, boolean] {
  const p = stagePoint(stage);
  return [true, p >= 1, p >= 2, p >= 3, p >= 4];
}

/** While the customer is not yet confirmed the first segment only starts; it is full once he confirmed. */
export function segmentHalf(stage: ShippingStage): boolean {
  return stage === "awaiting_confirmation";
}

export function glyphFor(stage: ShippingStage): CardGlyph {
  switch (stage) {
    case "in_transit": return "truck";
    case "delivery_failed": return "fail";
    case "delivered_by_carrier": return "check";
    case "return_started":
    case "return_received":
    case "reassigned": return "return";
    default: return "parcel";
  }
}

/** Calm stages: nothing more to do for the captain; no loops, no action. */
export const isResting = (stage: ShippingStage) => stage === "delivered_by_carrier" || stage === "return_received" || stage === "reassigned";
/** A warning stage (failed attempt, return under way) tints the journey's current segment. */
export const isWarningStage = (stage: ShippingStage) => stage === "delivery_failed" || stage === "return_started";

export interface BadgeSpec {
  glyph: number;
  bar: number;          // journey bar thickness (0 = none)
  waybillInline: boolean; // the waybill line shows without opening the details
  companyInline: boolean;
  toggle: boolean;      // a chevron opens the details
  labelLines: number | undefined; // dense on a narrow room cuts the label with an ellipsis
}

/** Layout per density (spec 2.1): comfortable shows everything, compact the waybill, dense only the chip. */
export function badgeSpec(density: BadgeDensity, room: number): BadgeSpec {
  if (density === "comfortable") return { glyph: 18, bar: 4, waybillInline: true, companyInline: true, toggle: false, labelLines: undefined };
  if (density === "compact") return { glyph: 16, bar: 3, waybillInline: true, companyInline: false, toggle: true, labelLines: undefined };
  return { glyph: 14, bar: 0, waybillInline: false, companyInline: false, toggle: true, labelLines: room < 350 ? 1 : undefined };
}

/** The contact-outcome chip of an awaiting_confirmation card (shipping_contact): text and tone; null when none is recorded. */
export function contactChip(contact: "no_answer" | "closed" | "other" | null | undefined): { label: string; tone: "warning" | "neutral" } | null {
  if (contact === "no_answer") return { label: "لم يرد", tone: "warning" };
  if (contact === "closed") return { label: "مغلق", tone: "warning" };
  if (contact === "other") return { label: "ملاحظة", tone: "neutral" };
  return null;
}

/** The second chip of a due card (see dueBadge in the domain). */
export const dueChip = dueBadge;

/** What the badge reads aloud: stage, then the waybill digits one by one is left to the screen reader. */
export function badgeLabel(label: string, waybill?: string | null, company?: string | null): string {
  return "مرحلة الشحنة: " + label + (company ? " · " + company : "") + (waybill ? " · بوليصة " + waybill : "");
}

/** At most `max` truck loops at once (the first cards mounted win); a slot is returned on release. */
export function createLoopPool(max: number) {
  let used = 0;
  return {
    claim(): boolean { if (used >= max) return false; used++; return true; },
    release() { used = Math.max(0, used - 1); },
    get used() { return used; },
  };
}
