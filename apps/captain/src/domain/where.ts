// Where an order goes, in the pieces a captain needs one after the other: the building he drives to, then the floor he climbs to. Most orders
// carry one written address; a home delivery has its parts. Pure.
import { cleanAddress } from "./location.ts";
import type { Order } from "./types.ts";

type Placed = Pick<Order, "door_address" | "customer_address" | "governorate" | "area_id">;
const clean = (text?: string | null) => (text ?? "").replace(/\s+/g, " ").trim();
/** «بناء 14», and never «بناء بناء الياسمين»: the word stands once, also when the customer wrote it. */
export const titled = (word: string, text: string) => (!text ? "" : text.startsWith(word) || text.startsWith("ال" + word) ? text : `${word} ${text}`);
export type Where = { /** What he looks for in the street. */ head: string; /** Up to the customer. */ up: string; street: string; landmark: string; written: string };

export function whereOf(order: Placed, area?: string | null): Where {
  const at = order.door_address, building = titled("بناء", clean(at?.building)), floor = clean(at?.floor) && titled("الطابق", clean(at?.floor)), flat = titled("شقة", clean(at?.apartment)), street = clean(at?.street), written = cleanAddress(order.customer_address);
  return { head: building || clean(area) || clean(order.governorate) || street || "عنوان الزبون", up: [floor, flat].filter(Boolean).join("، "), street, landmark: clean(at?.landmark), written };
}
/** Under his name in a list: up to him first, then the building; the address as it was written when it has no parts. */
export function rowPlace(order: Placed, area?: string | null, { short, inBuilding, withArea }: { /** He asked for areas only. */ short?: boolean; /** The building stands above it already. */ inBuilding?: boolean; withArea?: boolean } = {}) {
  const at = whereOf(order, area), region = clean(area) || clean(order.governorate);
  if (short) return region;
  if (inBuilding && at.up) return `${at.up}، البناء نفسه`;
  const parts = at.up || at.street || clean(order.door_address?.building) ? [at.up, clean(order.door_address?.building) ? at.head : at.street] : [at.written];
  return [...parts, withArea || !parts.some(Boolean) ? region : ""].filter(Boolean).filter((part, i, all) => all.indexOf(part) === i).join("، ");
}
/** The lines under the name of the one he is on his way to. */
export function leadPlace(order: Placed, area?: string | null) {
  const at = whereOf(order, area), lines = at.up || at.street ? [at.up, at.street] : [at.written];
  return lines.filter((line) => line && line !== at.head);
}
