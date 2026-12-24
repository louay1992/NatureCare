// No percentage shortcuts, pickup minimum or pickup fee. Preview only, never a ledger entry.
export function depositPreview(balance: number, raw: string) {
  const amount = Number(raw);
  const valid = /^\d{1,10}(?:\.\d{0,2})?$/.test(raw) && amount >= 0.01 && amount <= 9_999_999_999.99;
  const projected = (Math.round(balance * 100) + (valid ? Math.round(amount * 100) : 0)) / 100;
  return { valid, amount, projected, label: valid ? "المتاح بعد اعتماد الإيداع" : "رصيدك المتاح" };
}
