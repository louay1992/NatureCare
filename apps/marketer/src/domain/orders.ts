// Monetary amounts in this preview are whole SYP. Production rounding is undecided.
export type Product = {
  id: string;
  name: string;
  subtitle: string;
  category: string;
  base: number;
  maxPercent: number;
  suggestedProfit: number;
  available: boolean;
  tone: string;
  kind: "bottle" | "jar" | "box";
  tag?: string;
};
export type Line = {
  productId: string;
  name: string;
  base: number;
  maxPercent: number;
  profit: number;
  quantity: number;
};
export type Region = {
  id: string;
  provinceId: string;
  name: string;
  fee: number;
  driver: string | null;
};
export type Customer = {
  name: string;
  phone: string;
  provinceId: string;
  regionId: string;
  address: string;
  note: string;
};
export type Status =
  "assigned" | "awaiting_assignment" | "delivering" | "delivered";
export type Order = {
  id: string;
  requestId: string;
  createdAt: string;
  customer: Customer;
  lines: Line[];
  fee: number;
  driver: string | null;
  status: Status;
  demo: true;
};
export const statusText: Record<Status, string> = {
  assigned: "تم اعتماد الطلب",
  awaiting_assignment: "بانتظار الإسناد",
  delivering: "قيد التوصيل",
  delivered: "تم التسليم",
};
export function digits(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, (c) =>
    String(c.charCodeAt(0) - (c <= "٩" ? 1632 : 1776)),
  );
}
export function amount(value: string): number {
  const normalized = digits(value).trim();
  if (!/^\d+$/.test(normalized)) throw Error("أدخلي مبلغًا صحيحًا دون كسور");
  const n = Number(normalized);
  if (!Number.isSafeInteger(n)) throw Error("المبلغ أكبر من الحد المسموح");
  return n;
}
export function validateLine(line: Line) {
  if (
    !Number.isSafeInteger(line.quantity) ||
    line.quantity < 1 ||
    line.quantity > 99
  )
    throw Error("الكمية من 1 إلى 99");
  if (
    ![line.base, line.profit, line.maxPercent].every(Number.isSafeInteger) ||
    line.base < 0 ||
    line.maxPercent < 0 ||
    line.profit < 0
  )
    throw Error("قيمة الربح أو السعر غير صالحة");
  if (line.profit * 100 > line.base * line.maxPercent)
    throw Error("مبلغ الربح يتجاوز الحد المسموح للمنتج");
}
export function snapshot(
  product: Product,
  quantity: number,
  profit: number,
): Line {
  if (!product.available) throw Error("المنتج غير متاح حاليًا");
  const line = {
    productId: product.id,
    name: product.name,
    base: product.base,
    maxPercent: product.maxPercent,
    profit,
    quantity,
  };
  validateLine(line);
  return line;
}
export function totals(lines: readonly Line[], fee = 0) {
  if (!Number.isSafeInteger(fee) || fee < 0)
    throw Error("أجرة التوصيل غير صالحة");
  let products = 0,
    profit = 0,
    pieces = 0;
  for (const line of lines) {
    validateLine(line);
    products += (line.base + line.profit) * line.quantity;
    profit += line.profit * line.quantity;
    pieces += line.quantity;
  }
  if (![products, profit, products + fee].every(Number.isSafeInteger))
    throw Error("تجاوز المبلغ المسموح");
  return { products, profit, pieces, total: products + fee };
}
export function validateCustomer(
  customer: Customer,
  regions: readonly Region[],
) {
  if (customer.name.trim().length < 3) throw Error("أدخلي اسم الزبون الكامل");
  if (!/^09\d{8}$/.test(digits(customer.phone)))
    throw Error("رقم الموبايل يجب أن يبدأ بـ 09 ويتكون من 10 أرقام");
  const region = regions.find(
    (r) => r.id === customer.regionId && r.provinceId === customer.provinceId,
  );
  if (!region) throw Error("اختاري منطقة تابعة للمحافظة المحددة");
  if (customer.address.trim().length < 8)
    throw Error("أضيفي عنوانًا واضحًا من 8 أحرف على الأقل");
  if (
    customer.name.length > 100 ||
    customer.address.length > 500 ||
    customer.note.length > 500
  )
    throw Error("النص أطول من الحد المسموح");
  return region;
}
export function createDemoOrder(
  existing: readonly Order[],
  input: {
    requestId: string;
    id: string;
    createdAt: string;
    customer: Customer;
    lines: Line[];
  },
  regions: readonly Region[],
): Order {
  const previous = existing.find((o) => o.requestId === input.requestId);
  if (previous) return previous;
  if (!input.requestId || !input.lines.length) throw Error("السلة فارغة");
  totals(input.lines);
  const region = validateCustomer(input.customer, regions);
  return {
    ...input,
    customer: { ...input.customer, phone: digits(input.customer.phone) },
    lines: input.lines.map((l) => ({ ...l })),
    fee: region.fee,
    driver: region.driver,
    status: region.driver ? "assigned" : "awaiting_assignment",
    demo: true,
  };
}
export const money = (n: number) =>
  `${new Intl.NumberFormat("en-US").format(n)} ل.س`;
