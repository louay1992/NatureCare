// Persist identifiers, never prices, image bytes, signed URLs or profit.
export type Banner = {
  id: string;
  title: string;
  brand: string;
  button: string;
  plain?: boolean;
  hide?: boolean;
  type: "product" | "category" | "set";
  dest: string;
  image: "centella" | "oil" | "upload";
  path?: string;
  x: number;
  y: number;
  start?: string;
  end?: string;
};
export type Block = {
  id: string;
  title: string;
  style: string;
  hide?: boolean;
  custom?: boolean;
  category?: string;
  products?: string[];
};
export type Storefront = {
  ads: Banner[];
  sections: Block[];
  cats: { id: string; title: string; hide?: boolean }[];
  hidden?: string[];
};
export const damascusInstant = (at?: string) => (at ? Date.parse(at + ":00+03:00") : 0);
export function isShowing(a: Banner, now = Date.now()) {
  return !a.hide && (!a.start || damascusInstant(a.start) <= now) && (!a.end || damascusInstant(a.end) > now);
}
