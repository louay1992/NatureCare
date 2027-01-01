import React, { useEffect, useRef } from "react";
import { earned, type LineOfferView } from "../lineOffers";
import { arDigits, damascusDate, damascusTime, money } from "../format";
import type { ProductOffer, StoreProduct } from "../model";
import { I } from "./I";

function Gift() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 12v9h16v-9M2 7h20v5H2zM12 7v14M12 7C1 7 6 -4 12 7C18 -4 23 7 12 7Z" />
    </svg>
  );
}
function useVisible() {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => node.classList.toggle("inView", e.isIntersecting));
    io.observe(node);
    return () => io.disconnect();
  }, []);
  return el;
}
export function OfferBadge({ offer, test }: { offer: ProductOffer; test: string }) {
  const ref = useVisible();
  const free = offer.nudge && offer.nudge.kind !== "half";
  return (
    <span ref={ref} className={"flag ncDealBadge" + (free ? " gift" : "")} data-testid={test}>
      {free ? <Gift /> : <I name={offer.source === "delivery" ? "truck" : "tag"} size={14} />}
      {offer.nudge?.kind === "bundle" ? (
        <span>
          <bdi dir="ltr">{arDigits(offer.nudge.buy_qty + " + " + offer.nudge.get_qty)}</bdi> هدية
        </span>
      ) : (
        offer.label
      )}
    </span>
  );
}
const pieces = (n: number) => (n === 1 ? "قطعة" : n === 2 ? "قطعتان" : arDigits(String(n)) + (n <= 10 ? " قطع" : " قطعة"));
export function Benefit({
  o,
  qty,
  p,
  cart,
  detail,
  compact,
  test,
}: {
  o: LineOfferView;
  qty: number;
  p: StoreProduct;
  cart?: boolean;
  detail?: boolean;
  compact?:boolean;
  test?: string;
}) {
  const ref = useVisible();
  const rule = o.nudge,
    half = rule?.kind === "half";
  const { goal, filled, reached, next, possible, saving, won } = earned(o, qty);
  const amount = qty > 0 ? saving : (o.perPiece ?? 0);
  const caption = rule
    ? reached
      ? half
        ? "استفدت من الخصم"
        : "حصلت على " + (reached === 1 ? "هدية" : reached === 2 ? "هديتين" : arDigits(String(reached)) + (reached <= 10 ? " هدايا" : " هدية"))
      : qty && next
        ? "باقي " + pieces(next.missing) + "!"
        : o.label
    : o.label;
  if(compact) return <span ref={ref} className={"glass-benefit"+(won?" earned":"")} title={o.terms||o.label} data-testid={test}>
    {rule&&possible&&goal>0&&<span className="glass-meter" role="progressbar" aria-label="تقدّم العرض" aria-valuenow={filled} aria-valuemax={goal}>
      {Array.from({length:Math.min(goal,6)},(_,i)=><i key={i} style={{backgroundSize:Math.min(1,Math.max(0,(filled/goal)*Math.min(goal,6)-i))*100+"% 100%"}}/>)}
    </span>}
    <span>{qty||!rule||half||rule.buy_qty!==2||rule.get_qty!==1?caption:"هدية مع كل قطعتين"}</span>
  </span>;
  return (
    <span ref={ref} className={"ncBenefit" + (rule && !half ? " present" : "") + (won ? " earned" : "")} data-testid={test}>
      <strong>
        {won ? "✓ " : ""}
        {caption}
      </strong>
      <span>{o.terms || o.label}</span>
      {rule && !possible ? <small>{o.deferred ? "تُراجع قيمة الخصم عند تأكيد الطلب" : qty > (o.limit ?? Infinity) ? "عدّل الكمية للاستفادة من العرض" : "لا تكفي الكمية المتاحة لتفعيل العرض"}</small> : amount > 0 ? (
        <small>
          {rule && !half ? "قيمة الهدايا " : qty ? "وفّرت " : "وفّر "}
          {money(amount)}
        </small>
      ) : o.saving ? (
        <small>{o.saving}</small>
      ) : null}
      {!!rule && possible && goal > 0 && (
        <span className="steps" role="progressbar" aria-label="تقدّم العرض" aria-valuenow={filled} aria-valuemax={goal}>
          {Array.from({ length: Math.min(goal, 12) }, (_, i) => (
            <i key={i} style={{ backgroundSize: Math.min(1, Math.max(0, (filled / goal) * Math.min(goal, 12) - i)) * 100 + "% 100%" }} />
          ))}
          {half ? <I name="tag" size={16} /> : <Gift />}
        </span>
      )}
      {reached > 0 && next && <small>باقي {pieces(next.missing)} للعرض التالي</small>}
      {cart && reached > 0 && rule && rule.kind !== "half" && (
        <span className="zeroGift" data-testid="cart-gift" key={"gift-" + reached}>
          <Gift />
          <b>
            {arDigits(String(reached))} × {rule.kind === "gift" ? rule.gift_name : p.name}
          </b>
          <b>{money(0)}</b>
          <small>هدية • تُثبّت عند تأكيد الطلب</small>
        </span>
      )}
      {o.ends_at ? (
        <time dateTime={o.ends_at}>
          حتى {damascusDate(o.ends_at)}، {damascusTime(o.ends_at)}
        </time>
      ) : (
        o.source === "own" && !cart && <small>بلا تاريخ انتهاء</small>
      )}
      {(detail || cart) && reached > 0 && (
        <span key={"burst-" + reached} className="studioBurst" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => (
            <i key={i} style={{ transform: "rotate(" + 40 * i + "deg)" }} />
          ))}
        </span>
      )}
    </span>
  );
}
