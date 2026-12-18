// Money and counts in the customer's words. Syrian pounds, whole liras, Arabic digits as the other apps write them.
export const money = (n: number) => Number(n).toLocaleString("ar-SY", { maximumFractionDigits: 0 }) + " ل.س";

/** Arabic plural by count: «منتج واحد», «منتجان», «3 منتجات», «11 منتجاً». */
export function plural(n: number, one: string, two: string, few: string, many: string) {
  const figure = n.toLocaleString("ar-SY");
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  return rest >= 3 && rest <= 10 ? `${figure} ${few}` : `${figure} ${many}`;
}

export const piecesText = (n: number) => plural(n, "قطعة واحدة", "قطعتان", "قطع", "قطعة");
export const productsText = (n: number) => plural(n, "منتج واحد", "منتجان", "منتجات", "منتجاً");

/** Latin figures and the percent sign as the store writes them: «خصم 10%» → «خصم ١٠٪». */
export const arDigits = (text: string) => text.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]).replace(/%/g, "٪");
