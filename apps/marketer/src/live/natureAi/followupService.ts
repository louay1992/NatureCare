import { service, rpc } from "../api";
import { savedProfits } from "../account";
import { decode, type Snapshot } from "../storefront/guidedPricing";
import { loadProgramme } from "../programme";
import { availabilityService } from "../storefront/availabilityService";
import { ReviewProblem } from "./review";
import type { SaleRecord } from "./followup";
import type { Lab } from "./SalesAssistant";

export const followupService = {
  async today(lab: Lab, id?: string) {
    const rows = await rpc<SaleRecord[]>("nature_ai_orders", {
      p_scope: lab.sellerScope(),
      p_order: id ?? null,
    });
    const pricing = rows.flatMap((o) => (o.pricing?.status === "pending" ? [o.pricing] : []));
    return { rows, pricing, followups: rows.flatMap((o) => (o.callback ? [o.callback] : [])) };
  },
  async record(id: string, lab: Lab) {
    const [latest, events, slot, changes] = await Promise.all([
      this.today(lab, id),
      service.orderEvents(id),
      service.orderFollowup(id),
      service.orderRevisions(id),
    ]);
    const order = latest.rows.find((o) => o.id === id);
    if (!order) throw new ReviewProblem("ما لقيت الطلب بالسجل المسموح. افتحي الطلبات وراجعي الحالة.");
    const pricing = latest.pricing.find((p) => p.order_id === id);
    const gains = pricing ? await savedProfits() : {};
    const task = latest.followups?.find((t) => t.order_id === id);
    return {
      order,
      events: [...events].reverse().sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
      slot,
      changes,
      pricing,
      task,
      gains,
    };
  },
  pricing: () => rpc<Snapshot>("seller_pricing_workspace").then(decode),
  rewards: loadProgramme,
  async watch(lab: Lab, id: string, province: string, area: string, qty: number) {
    const stock = await availabilityService.check(province, area, [{ product_id: id, qty }]);
    if (!stock) throw new ReviewProblem("ما قدرنا نفحص توفّر هالخيار هلّق.");
    if (stock.items[0]?.state === "immediate") return "هالكمية متاحة حالياً. ما سجّلت تنبيه.";
    const r = await rpc<{ state: string; until?: string }>("nature_ai_watch", {
      p_product: id,
      p_province: province,
      p_area: area,
      p_qty: qty,
      p_scope: lab.sellerScope(),
    });
    if (r.state === "immediate") return "صار متاح هلّق. ما سجّلت تنبيه.";
    if (r.state === "existing") return "في متابعة سابقة لهالمنتج بالمحافظة. راجعيها قبل ما تغيّريها.";
    if (r.state !== "watching" || !r.until) throw Error();
    return (
      "تمت المتابعة لغاية " +
      new Date(r.until).toLocaleDateString("ar-SY", { timeZone: "Asia/Damascus" }) +
      "، بدون حجز."
    );
  },
};
export type Today = Awaited<ReturnType<typeof followupService.today>>;
export type RecordView = Awaited<ReturnType<typeof followupService.record>>;
