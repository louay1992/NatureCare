// The four badge meanings of the app (owner decision, 1 December 2026, design standard §3.6): done, attention (needs
// follow-up or is waiting), problem and information. Every status badge in the marketer app takes its meaning from
// here, so one order status, one pickup state or one queued send always reads the same way on every screen.
export type Meaning = "done" | "attention" | "problem" | "info";

const orderMeanings: Record<string, Meaning> = {
  new: "attention",
  assigned: "info",
  in_delivery: "info",
  no_answer: "attention",
  closed: "attention",
  other: "attention",
  delivered: "done",
  cancelled: "problem",
  returned: "problem",
};
export function orderMeaning(status: unknown): Meaning {
  return typeof status === "string" && Object.hasOwn(orderMeanings, status) ? orderMeanings[status] : "info";
}

/** A pickup (withdrawal) request: waiting is attention, paid is done, refused is a problem, her own cancel is info. */
export function pickupMeaning(status: unknown, cancelledByOwner = false): Meaning {
  if (cancelledByOwner) return "info";
  return status === "paid" ? "done" : status === "rejected" ? "problem" : status === "pending" ? "attention" : "info";
}

/** A postponed delivery waits for a new appointment. */
export const postponedMeaning: Meaning = "attention";

export const meaningWords: Record<Meaning, string> = {
  done: "منجز",
  attention: "يحتاج متابعة",
  problem: "مشكلة",
  info: "معلومة",
};
