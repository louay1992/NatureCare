// The pure words of a shipment (no react-native import, so node tests can load them).
import type { ShippingStage } from "../domain/types";
import { dueBadge } from "../domain/shipping.ts";

/** Calm stages: nothing more to do for the captain. */
export const isResting = (stage: ShippingStage) => stage === "delivered_by_carrier" || stage === "return_received" || stage === "reassigned";

/** The second word of a due card (see dueBadge in the domain). */
export const dueChip = dueBadge;

