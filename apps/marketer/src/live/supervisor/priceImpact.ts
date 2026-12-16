// «أثر تسعيري على الزبون» (docs/customer-app-plan.ar.md §5.3): the review of a new margin says what her members'
// customers will pay on their published showcases, warns of a rise above the administration's limit, and names the
// products (or options) that leave a showcase because the published profit no longer fits under the new ceiling.
// Profits a member saved but has not published yet are named apart: they reach customers only with her next publish.
// The numbers are the server's.
import { formatAmount, formatMoney } from "../../design/format.ts";
import type { PriceImpact, PriceImpactRow, PricingBook } from "./pricing.ts";

const span = (range: { min: number; max: number }, hidden: boolean) =>
  hidden ? "••••" : range.min === range.max ? formatMoney(range.min) : `${formatMoney(range.min)} – ${formatMoney(range.max)}`;

export type ImpactLine = {
  id: string; name: string; from: string; to: string; note: string; tone: "warning" | "danger" | "soft"; row: PriceImpactRow;
};

export function impactView(impact: PriceImpact, book: Pick<PricingBook, "products">, hidden: boolean) {
  const names = new Map(book.products.map((p) => [p.id, p.name]));
  const { summary, warn } = impact;
  const headline = !summary.products ? "لا يتغيّر سعر أي زبون في المعارض المنشورة لفريقكِ على هذه المنتجات."
    : `يتغيّر سعر الزبون في المعارض المنشورة لفريقكِ · منتجات ${summary.products} · مسوّقات ${summary.members}`;
  const rising = summary.rising > 0
    ? `يرتفع سعر الزبون أكثر من ${formatAmount(warn)}٪ · منتجات ${summary.rising}. راجعي الهامش قبل التأكيد.` : "";
  const withdrawn = summary.withdrawn > 0
    ? `تخرج من المعارض حتى يُعاد تسعيرها، لأن ربح المسوّقة يتجاوز السقف الجديد · منتجات ${summary.withdrawn} · مسوّقات ${summary.withdrawn_members}`
    : "";
  const later = impact.draft.summary;
  const pending = later.products > 0
    ? [`أرباح محفوظة لم تُنشر بعد يتغيّر سعرها مع النشر التالي · منتجات ${later.products} · مسوّقات ${later.members}`,
      later.withdrawn > 0 ? `يخرج منها ${later.withdrawn} عند النشر` : ""].filter(Boolean).join(" · ")
    : "";
  const lines: ImpactLine[] = impact.products.map((row) => {
    const out = row.withdrawn > 0;
    const rise = row.rise == null ? "" : row.rise > 0 ? `يرتفع ${formatAmount(row.rise)}٪`
      // In words, not a sign: «+8.62٪» and «-4.46٪» lose their sign to the right-to-left line.
      : row.rise < 0 ? `ينخفض ${formatAmount(-row.rise)}٪` : "دون فرق";
    const note = [out ? `يخرج من معارض ${row.withdrawn} من ${row.members}` : `في معارض ${row.members}`,
      row.partial > 0 ? `يخرج خيار منه في ${row.partial === 1 ? "معرض 1" : `معارض ${row.partial}`}` : "",
      rise && !hidden ? rise : ""].filter(Boolean).join(" · ");
    return { id: row.id, name: names.get(row.id) ?? "منتج", from: span(row.customer_before, hidden),
      to: row.customer_after ? span(row.customer_after, hidden) : "يخرج من المعارض", note,
      tone: out ? "danger" : row.warn ? "warning" : "soft", row };
  });
  return { headline, rising, withdrawn, pending, lines, quiet: !summary.products };
}
