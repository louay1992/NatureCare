// Damascus time helpers shared by the club centre, the goal wizard and the home cards editor. The club itself lives in
// console-club-centre.js (the «NatureCare Plus» page); this file used to hold its modal.
import { fieldStamp } from "./console-model.js";

export const damascusInput = fieldStamp;
export function damascusTime(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw Error("يلزم إدخال تاريخ ووقت صالحين.");
  const asUtc = new Date(value + ":00Z");
  const offset = Date.parse(damascusInput(asUtc.toISOString()) + ":00Z") - asUtc.getTime();
  const date = new Date(asUtc.getTime() - offset);
  if (damascusInput(date.toISOString()) !== value) throw Error("التوقيت المحدد غير متاح في دمشق.");
  return date.toISOString();
}
