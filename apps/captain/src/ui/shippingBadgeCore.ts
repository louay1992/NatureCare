// The pure parts of a shipment's words on an order's card (no react-native import, so node tests can load them): the icon of a stage, and what
// stands in view for each density of the cards.
import type { ShippingStage } from "../domain/types";
import { dueBadge } from "../domain/shipping.ts";

export type BadgeDensity = "comfortable" | "compact" | "dense";

const icons: Record<ShippingStage, string> = {
  awaiting_confirmation: "phone", awaiting_handoff: "box", handed_to_carrier: "store", in_transit: "truck", arrived: "pin", delivery_failed: "unavailable",
  delivered_by_carrier: "checkc", return_started: "undo", return_received: "unpack", reassigned: "swap",
};
export const stageIcon = (stage: ShippingStage) => icons[stage];

/** Calm stages: nothing more to do for the captain. */
export const isResting = (stage: ShippingStage) => stage === "delivered_by_carrier" || stage === "return_received" || stage === "reassigned";

/** What stands in view without opening the details, and whether there is something to open. */
export function badgeSpec(density: BadgeDensity): { waybillInline: boolean; companyInline: boolean; toggle: boolean } {
  return { waybillInline: density !== "dense", companyInline: density === "comfortable", toggle: density !== "comfortable" };
}

/** The outcome of the last call while the customer has not agreed yet (shipping_contact); null when none is recorded. */
export function contactChip(contact: "no_answer" | "closed" | "other" | null | undefined): { label: string; tone: "warning" | "neutral" } | null {
  if (contact === "no_answer") return { label: "لم يرد", tone: "warning" };
  if (contact === "closed") return { label: "مغلق", tone: "warning" };
  if (contact === "other") return { label: "ملاحظة", tone: "neutral" };
  return null;
}

/** The second word of a due card (see dueBadge in the domain). */
export const dueChip = dueBadge;

/** What a screen reader says of the stage. */
export function badgeLabel(label: string, waybill?: string | null, company?: string | null): string {
  return "مرحلة الشحنة: " + label + (company ? "، " + company : "") + (waybill ? "، بوليصة " + waybill : "");
}
