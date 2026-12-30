// Arabic counts that agree with the number (owner's review, 8 December 2026): «قطعة واحدة», «قطعتان», «3 قطع»,
// «11 قطعة», never «1 طلب» or «2 منتجات». Digits stay Latin, as everywhere in the apps.
export interface CountForms {
  /** «قطعة واحدة» */ one: string;
  /** «قطعتان» */ two: string;
  /** 3 to 10: «قطع» */ few: string;
  /** 11 and up, and 0: «قطعة» */ many: string;
}
export const PIECES: CountForms = { one: "قطعة واحدة", two: "قطعتان", few: "قطع", many: "قطعة" };
export const ORDERS: CountForms = { one: "طلب واحد", two: "طلبان", few: "طلبات", many: "طلبًا" };
export const NEW_ORDERS: CountForms = { one: "طلب جديد واحد", two: "طلبان جديدان", few: "طلبات جديدة", many: "طلبًا جديدًا" };
export const PRODUCTS: CountForms = { one: "منتج واحد", two: "منتجان", few: "منتجات", many: "منتجًا" };

/** The count with its noun. The last two digits decide past 100 (103 منتجات, 111 قطعة). */
export function countAr(n: number, forms: CountForms) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v === 1) return forms.one;
  if (v === 2) return forms.two;
  const tail = v % 100;
  return `${v} ${tail >= 3 && tail <= 10 ? forms.few : forms.many}`;
}
