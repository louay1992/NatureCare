// «حصتي» on an order row (NC355-14): `my_share` is the estimate from the price snapshots, `credited` what the ledger
// credited her for the order. An open order shows the estimate as expected; a delivered one what was credited; a
// cancelled or fully returned one nothing owed, with the reason. A server without `credited` keeps the estimate.
export type ShareSource = { status: string; my_share: number; credited?: number | null };
export type ShareLine = { label: string; amount: number | null; note?: string };

const OPEN_DONE = new Set(["delivered", "cancelled", "returned"]);

export function shareLine({ status, my_share, credited }: ShareSource): ShareLine {
  if (credited == null) return { label: "حصتي", amount: Number(my_share) };
  const earned = Number(credited);
  if (!OPEN_DONE.has(status)) return { label: "حصتي المتوقعة", amount: Number(my_share) };
  if (earned > 0) return { label: "حصتي", amount: earned };
  return { label: "حصتي", amount: null, note: status === "cancelled" ? "لا حصة: أُلغي الطلب" : "لا حصة: أُرجع الطلب" };
}
