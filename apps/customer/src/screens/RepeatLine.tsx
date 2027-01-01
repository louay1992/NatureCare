import { visibleImage } from "../v3/imageLoading";
import React from "react";
import { arDigits, money, piecesText } from "../format";
import { changeLook, missingWords, piecesAt, type ReorderLine } from "../reorder";
import type { useRepeatSelection } from "../useRepeatSelection";
import { I } from "../v3/I";

type Plan = ReturnType<ReturnType<typeof useRepeatSelection>["line"]>;
/** A server-backed comparison, plus an independent choice of quantity for this precise SKU. */
export function RepeatLine({ line, plan, frozen = false }: { line: ReorderLine; plan?: Plan; frozen?: boolean }) {
  const id = line.option_id ?? line.product_id;
  const gone = line.change === "missing";
  const qty = plan?.qty ?? 0;
  const current = plan?.quoted;
  const look = changeLook(current ?? line);
  const old = piecesAt(line.qty, line.then_unit_price);
  const today = current && current.now_unit_price != null ? piecesAt(qty, current.now_unit_price) : null;
  const spoken = [line.name, piecesText(line.qty), `كان ${money(line.then_line_total)}`,
    gone ? missingWords(line) : !qty ? "غير محدّد" : current ? `اليوم ${money(current.now_line_total ?? 0)}` : "بانتظار التسعير",
    gone || !current ? null : look.label].filter(Boolean).join("، ");
  const name = line.name || "منتج";
  const unavailable = plan?.soldOut && gone && line.reason !== "short" ? "نفد حالياً" : look.label;
  return <section className="v3 nc-order-detail nc-repeat" dir="rtl">
    <div className="ord-line" data-testid={"reorder-line-" + id} role="group" aria-label={gone ? [name, unavailable].join("، ") : spoken}>
      <img ref={visibleImage} loading="lazy" decoding="async" width={50} height={53} src={plan?.image || line.image || "/v3/logo0.webp"} alt="" onError={e => { if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp"; }} />
      <div className="grow">
        <b>{arDigits(name)}</b>
        {plan?.option && !name.includes(plan.option) && <small>{plan.optionName || "الخيار"} · {arDigits(plan.option)}</small>}
        <small>كان {old}</small>
        {!!today && <strong>اليوم {today}</strong>}
        {qty > 1 && current?.now_line_total != null && <small>المجموع {money(current.now_line_total)}</small>}
        {(gone || current) && <span className="nc-change" data-kind={look.icon}>
          <I name={gone ? "info" : "tag"} size={15} />{unavailable}
        </span>}
      </div>
    </div>
    {!!plan?.existing && <p className="ord-note" data-testid={"repeat-existing-" + id}>
      <I name="bag" size={17} />في سلتك {piecesText(plan.existing)}. {plan.atLimit ? "بلغت الحدّ الأقصى." : "عند تعديل السلة نحتفظ بالكمية الأكبر."}
    </p>}
    {plan && !gone && <div className="nc-repeat-tools">
      <button className="nc-include" aria-label={`اختيار ${name}`} aria-pressed={qty > 0} disabled={frozen}
        data-testid={"repeat-toggle-" + id} onClick={() => plan.set(qty ? 0 : plan.suggested)}>
        <span>{qty > 0 && <I name="tick" size={16} />}</span>{qty ? "محدّد" : "اختيار"}
      </button>
      <div className="qty" data-testid={"repeat-qty-" + id}>
        <button disabled={frozen || qty >= plan.max} onClick={() => plan.set(qty + 1)}
          aria-label={`زد عدد ${name}`} data-testid={"repeat-plus-" + id}><I name="plus" size={18} /></button>
        <b aria-live="polite">{arDigits(String(qty))}</b>
        <button disabled={frozen || !qty} onClick={() => plan.set(qty - 1)}
          aria-label={`أنقص عدد ${name}`} data-testid={"repeat-minus-" + id}><I name="minus" size={18} /></button>
      </div>
    </div>}
    {plan?.knownLimit && !gone && qty >= plan.max && <small>الحدّ الأقصى لهذا المنتج {piecesText(plan.max)}.</small>}
  </section>;
}
