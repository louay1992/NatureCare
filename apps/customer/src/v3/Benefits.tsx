import React, { useEffect, useRef } from "react";
import { freePieces, freeNext } from "../../../../packages/naturecare-ui/src/freeOffer";
import { dealPieces, dealNext, type DealOffer } from "../../../../packages/naturecare-ui/src/deals";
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
const pieces = (n: number) => (n === 1 ? "قطعة" : n === 2 ? "قطعتان" : arDigits(String(n)) + " قطع");
export function Benefit({
  o,
  qty,
  p,
  cart,
  detail,
  test,
}: {
  o: ProductOffer;
  qty: number;
  p: StoreProduct;
  cart?: boolean;
  detail?: boolean;
  test?: string;
}) {
  const ref = useVisible();
  const rule = o.nudge,
    half = rule?.kind === "half";
  const deal: DealOffer | null = half
    ? { id: o.key, title: o.label, description: o.terms, ends_at: o.ends_at ?? null, max_per_order: null, remaining: null, ...rule }
    : null;
  const reached = rule ? (deal ? dealPieces(deal, qty) : freePieces(rule, qty)) : 0;
  const next = rule ? (deal ? dealNext(deal, qty) : freeNext(rule, qty)) : null;
  const goal = rule ? rule.buy_qty + (half ? rule.get_qty : 0) : 0;
  const filled = next ? goal - next.missing : reached ? goal : 0;
  const amount = (o.perPiece ?? 0) * Math.max(1, qty) + reached * (o.perFree ?? 0);
  const caption = rule
    ? reached
      ? half
        ? "استفدت من الخصم"
        : "حصلت على " + (reached === 1 ? "هدية" : arDigits(String(reached)) + " هدايا")
      : qty && next
        ? "باقي " + pieces(next.missing) + "!"
        : o.label
    : o.label;
  const won = !!(reached || (!rule && qty));
  return (
    <span ref={ref} className={"ncBenefit" + (rule && !half ? " present" : "") + (won ? " earned" : "")} data-testid={test}>
      <strong>
        {won ? "✓ " : ""}
        {caption}
      </strong>
      <span>{o.terms || o.label}</span>
      {amount > 0 ? (
        <small>
          {rule && !half ? "قيمة الهدايا " : qty ? "وفّرت " : "وفّر "}
          {money(amount)}
        </small>
      ) : o.saving ? (
        <small>{o.saving}</small>
      ) : null}
      {!!rule && goal > 0 && (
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
