export const walletFilters = {
  all: "الكل", sales: "أرباح المبيعات", rewards: "المكافآت", deductions: "الخصومات",
  returns: "المرتجعات", withdrawals: "طلبات القبض", deposits: "الإيداعات",
} as const;
export type WalletFilter = keyof typeof walletFilters;
type LedgerKind = Exclude<WalletFilter, "all"> | "other";

const entries: Record<string, [LedgerKind, string]> = {
  order_profit: ["sales", "ربح طلب مسلّم"],
  order_return: ["returns", "عكس ربح طلب مرتجع"],
  admin_reward: ["rewards", "مكافأة من الإدارة"],
  team_reward_in: ["rewards", "مكافأة من المشرفة"],
  team_reward_out: ["rewards", "مكافأة فريق"],
  admin_deduction: ["deductions", "حسم من الإدارة"],
  withdrawal_release: ["withdrawals", "إعادة مبلغ طلب قبض"],
  deposit: ["deposits", "إيداع"],
  admin_deposit: ["deposits", "إيداع من الإدارة"],
};
const paymentStates: Record<string, string> = { pending: "قيد المراجعة", paid: "تم الصرف", rejected: "مرفوض" };

export type WalletStatement = {
  balance: number;
  held: number;
  settings: { enabled: boolean; min: number; note: string };
  entries: { id: number; kind: string; amount: number; order_no?: number | null; reason?: string | null; at: string }[];
  withdrawals: { id: string; amount: number; status: string; requested_at: string; decided_at?: string | null; note?: string | null }[];
};
export type WalletRecord = { id: string; family: LedgerKind; label: string; reference?: string; amount: number; at: string; detail?: string | null; state?: string; status?: string; requested?: string };

export function walletRecords(statement: WalletStatement, filter: WalletFilter): WalletRecord[] {
  const ledger = statement.entries.filter((e) => e.kind !== "withdrawal").map((e): WalletRecord => {
    const [family, label] = entries[e.kind] ?? ["other", "حركة رصيد"];
    // The order number is its own line: inside the title it wrapped mid-reference on narrow phones.
    return { id: String(e.id), family, label, reference: e.order_no ? `طلب ${e.order_no}` : undefined,
      amount: e.amount, at: e.at, detail: e.reason };
  });
  const requests: WalletRecord[] = statement.withdrawals.map((w) => ({
    id: w.id, family: "withdrawals", label: "طلب قبض", state: paymentStates[w.status] ?? "الحالة غير متاحة",
    amount: w.amount, at: w.decided_at ?? w.requested_at, requested: w.requested_at, status: w.status, detail: w.note,
  }));
  return [...ledger, ...requests].filter((row) => filter === "all" || row.family === filter)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
