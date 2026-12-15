import type { WalletRecord } from "./walletRecords.ts";

export function walletFlow(row: WalletRecord) {
  if (row.kind === "telecom_hold") {
    if (row.status === "accept" || row.status === "refunded")
      return { direction: "out", tone: "danger", label: "خصم اتصالات", prefix: "−", icon: "out" } as const;
    return { direction: "held", tone: "warning", label: row.status === "reject" ? "حجز سابق" : "حجز مؤقت", prefix: "", icon: "held" } as const;
  }
  if (row.kind === "telecom_release") return { direction: "released", tone: "info", label: "فك الحجز", prefix: "+", icon: "release" } as const;
  if (row.kind === "telecom_refund") return { direction: "in", tone: "info", label: "استرداد", prefix: "+", icon: "return" } as const;
  if (row.kind === "personal_order_hold") return { direction: "held", tone: "warning", label: "حجز شراء من الرصيد", prefix: "", icon: "held" } as const;
  if (row.kind === "personal_order_release") return { direction: "released", tone: "info", label: "فك حجز شراء", prefix: "+", icon: "release" } as const;
  if (row.kind === "ad_campaign_hold") return { direction: "held", tone: "warning", label: "حجز ميزانية إعلان", prefix: "", icon: "held" } as const;
  if (row.kind === "ad_campaign_release") return { direction: "released", tone: "info", label: "فك حجز إعلان", prefix: "+", icon: "release" } as const;
  if (row.withdrawal) {
    if (row.withdrawal.cancelled_by_owner || ["rejected", "cancelled"].includes(row.status ?? ""))
      return { direction: "released", tone: "info", label: "فكّ الحجز", prefix: "", icon: "release" } as const;
    if (row.status === "paid") return { direction: "out", tone: "danger", label: "صرف من الرصيد", prefix: "−", icon: "out" } as const;
    return { direction: "held", tone: "warning", label: "مبلغ محجوز", prefix: "", icon: "held" } as const;
  }
  if (row.kind === "withdrawal_release") return { direction: "released", tone: "info", label: "إعادة للمتاح", prefix: "+", icon: "release" } as const;
  const icon = row.family === "rewards" ? "reward" : row.family === "returns" ? "return" : row.amount < 0 ? "out" : "in";
  if (row.amount < 0) return { direction: "out", tone: "danger", label: "خارج الحساب", prefix: "−", icon } as const;
  if (row.amount > 0) return { direction: "in", tone: "success", label: "داخل الحساب", prefix: "+", icon } as const;
  return { direction: "neutral", tone: "soft", label: "دون تغيير بالرصيد", prefix: "", icon: "neutral" } as const;
}
