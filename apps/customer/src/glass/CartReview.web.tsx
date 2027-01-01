import React, { useLayoutEffect, useRef, useState } from "react";
import { useToast } from "@naturecare/ui/src/Toast";
import { lineKey } from "../cart";
import type { CartSheetProps } from "../CartSheet";
import { nameParts } from "../catalog";
import { arDigits, money, piecesText } from "../format";
import { useLayer } from "../history";
import type { ViewNode } from "../identity";
import { useDialogFocus } from "../useDialogFocus";
import { Picture, Qty } from "../v3/Catalog";
import { I } from "../v3/I";
import { choices, delta, giftText, idOf, preview, rates, resolve, withDelivery, type Candidate, type Context, type Quote } from "./ComparePricing";
import { cartReview, reviewAgain, shortages, type Extra } from "./CartAdjustment.ts";

const style = `
.v3 dialog.nc-review5{overflow-y:auto;overflow-wrap:anywhere}
.v3 .nc-review5 input{border:1px solid var(--line);background:var(--faint);border-radius:16px;padding:10px 14px;width:100%;font-size:1rem;color:var(--ink);min-height:46px;margin:10px 0}
.v3 .nc-review5 .nc-reviewRow{display:grid;grid-template-columns:52px minmax(0,1fr) auto;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid var(--line)}
.v3 .nc-review5 .nc-reviewRow img{width:52px;height:64px;background:var(--faint);object-fit:contain;border-radius:14px}
.v3 .nc-review5 .nc-reviewRow small{display:block;color:var(--gray);font-size:.86rem}
.v3 .nc-review5 .nc-reviewRow .qty{grid-column:2/-1;justify-self:start}
.v3 .nc-review5 .nc-reviewRow strong{color:var(--g)}
.v3 .nc-review5 .nc-reviewCost{display:grid;gap:6px;grid-template-columns:1fr auto auto;align-items:center}
.v3 .nc-review5 .nc-reviewCost bdi{text-align:end}
.v3 .nc-review5 .dialogfoot{display:grid;gap:8px;position:sticky;bottom:0;background:#fff;padding-block:10px;z-index:1}
.v3 .nc-review5 .dialogfoot button,.v3 .nc-review5 .ico{min-height:44px;min-width:44px}
.v3 .nc-review5 .nc-previewChange{margin-block:10px}
`;

function Breakdown({ before, after, draft }: { before?:Quote; after:Quote; draft:boolean }) {
  const costs = [
    ["القطع", before?.subtotal,after.subtotal],["الخصم",before?.discount,after.discount],
    ...(!draft ? [["التوصيل",before?.delivery,after.delivery]] : []),
    ...(before?.extra || after.extra ? [["حتى الباب",before?.extra,after.extra]] : []),
    ["الإجمالي",before?.total,after.total],
  ] as [string,number | undefined,number][];
  return <section className="nc-previewChange" data-testid="review-bill" aria-live="polite">
    <strong>{draft ? "قبل التوصيل" : "مع التوصيل"}{before && " · " + delta(after.total-before.total)}</strong>
    <div className="nc-reviewCost" style={before ? undefined : {gridTemplateColumns:"1fr auto"}}>
      <b>ل.س</b>{before && <b>قبل</b>}<b>بعد</b>
      {costs.map(([label,was,now]) => <React.Fragment key={label}><span>{label}</span>
        {was != null && <bdi>{was.toLocaleString("ar-EG")}</bdi>}<bdi>{now.toLocaleString("ar-EG")}</bdi>
      </React.Fragment>)}
    </div>
    {before && !!before.gifts.length && <small>الهدايا قبل التعديل · {giftText(before)}</small>}
    <small>بعد التعديل · {giftText(after)}</small>
  </section>;
}

export function CartReviewDialog({ props, short, close, last }: {
  props:CartSheetProps; short:boolean; close:() => void; last?:Quote;
}) {
  const {store,area,cart,door} = props;
  const shipping = area?.now?.fulfillment === "shipping";
  const c:Context = { store,cart:cart.cart,area:area?.chosen?.area ?? null,
    fee:area?.now?.served && !area.failed && !area.gone ? area.now.fee : null,
    shipping,door:door?.enabled && !shipping ? door.fee : 0 };
  const draft = preview(c);
  const toast = useToast();
  const ref = useRef<HTMLDialogElement>(null);
  const used = useRef(false);
  const [query,search] = useState("");
  const [limit,more] = useState(6);
  const [extras,setExtras] = useState<Extra[]>([]);
  const [changed,warn] = useState(false);
  const ready = cart.loaded && (draft || withDelivery(c));
  const changes = short ? shortages(c) : [];
  const inputs = short ? "short" : extras;
  const proposal = ready ? cartReview(c,inputs) : null;
  const selected = extras.map(extra => resolve(store,extra));
  const prices = selected.length === 2 && selected[0] && selected[1] ? rates([selected[0],selected[1]]) : null;
  const list = short || !ready ? [] : choices(store,cart.cart,query).filter(item =>
    item.price != null && item.limit > (cart.cart.lines.find(line => lineKey(line) === item.key)?.qty ?? 0));
  const visible = list.filter(item => !extras.some(extra => lineKey(extra) === item.key));
  const update = (item:Candidate,qty:number) => {
    warn(false);
    setExtras(rows => qty === 0 ? rows.filter(row => lineKey(row) !== item.key)
      : rows.some(row => lineKey(row) === item.key) ? rows.map(row => lineKey(row) === item.key ? {...row,qty} : row)
      : [...rows,{...idOf(item),qty}]);
  };
  useLayer(!draft,close);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  },[]);
  useDialogFocus(true,close,ref as unknown as React.RefObject<ViewNode | null>);
  function accept() {
    if (!proposal || used.current || !ready || (!draft && !window.navigator.onLine)) { warn(true); return; }
    const next = reviewAgain(c,inputs,proposal);
    if (!next) { warn(true); return; }
    used.current = true;
    cart.dispatch({type:"replace",expected:proposal.cart,cart:next});
    close();
    toast.show({title:short ? "عُدّلت الكمية. راجع السلّة قبل الطلب." : "أُضيفت القطع إلى سلّتك",meaning:"info",
      durationMs:6500,action:{label:"تراجع",onPress:() => cart.dispatch({
        type:"replace",expected:next,cart:{...proposal.cart,updated_at:Date.now()},
      })}});
  }
  const title = short ? "تغيّرت الكمية المتاحة" : "نسيت قطعة؟";
  return <dialog className="nc-review5" ref={ref} data-testid={short ? "cart-short" : "cart-missed"} aria-label={title} onCancel={close}>
    <style>{style}</style>
    <header className="row"><h2>{title}</h2><button className="ico light" onClick={close} aria-label="إغلاق"><I name="x"/></button></header>
    {!ready ? <p role="status">اختر منطقة التوصيل وانتظر التحقق من الكميات والأجرة.</p>
      : short ? <>
        <p>لم يُرسل الطلب بعد. راجع التعديل قبل اعتماده.</p>
        {!changes.length && <p role="status">تغيّر التوفّر. راجع السلّة مجدداً.</p>}
        {changes.map(({line,available}) => <div className="nc-reviewRow" key={lineKey(line)}>
          <Picture uri={line.image}/><div><b>{nameParts(line.name).short} {line.option}</b>
            <small>طلبت {piecesText(line.qty)} · {available ? "المتاح الآن " + piecesText(available) : "نفد، سيُزال من السلّة"}</small>
          </div><strong>{money(line.price * available)}</strong>
        </div>)}
      </> : <>
        <p>{draft ? "معاينة المتجر" : area?.chosen?.name} · راجع أثر الإضافة قبل تعديل السلّة.</p>
        {extras.map((extra,i) => {
          const item = selected[i];
          const key = lineKey(extra);
          if (!item || item.price == null) return <button key={key} className="textlink"
            onClick={() => setExtras(rows => rows.filter(row => lineKey(row)!==key))}>لم تعد القطعة متاحة · إزالة</button>;
          const already = cart.cart.lines.find(row => lineKey(row) === key)?.qty ?? 0;
          const max = Math.max(0,item.limit-already);
          return <div className="nc-reviewRow" key={key}>
            <Picture uri={item.image}/><div><b>{item.label}</b>
              <small data-testid="missed-unit">{arDigits(String(extra.qty))} × {money(item.price)} للقطعة</small>
              {prices && <small>{prices[i]}</small>}
              {extra.qty > max && <small role="alert">لا تتوفر هذه الكمية الإضافية.</small>}
            </div><strong data-testid="missed-total">{money(item.price*extra.qty)}</strong>
            <Qty test={"missed-qty-"+key} name={item.label} value={extra.qty} max={max} remove set={qty => update(item,qty)}/>
          </div>;
        })}
      </>}
    {proposal && <Breakdown before={short ? last : proposal.before} after={proposal.after} draft={draft}/>}
    {ready && !proposal && !!(extras.length || changes.length) && <p role="alert">تعذّر احتساب التعديل. راجع التوفّر والكميات والهدايا في السلّة.</p>}
    {ready && !short && <>
      <input type="search" placeholder="ابحث عن القطعة التي نسيتها" aria-label="ابحث عن قطعة" value={query}
        onChange={e => { search(e.target.value); more(6); }}/>
      {!visible.length && <p role="status">لا توجد قطعة أخرى مطابقة متاحة.</p>}
      {visible.slice(0,limit).map(item => <div className="nc-reviewRow" key={item.key}>
        <Picture uri={item.image}/><div><b>{item.label}</b><small>{money(item.price!)} للقطعة</small></div>
        <button className="ico light" aria-label={"إضافة " + item.label} onClick={() => update(item,1)}><I name="plus"/></button>
      </div>)}
      {visible.length > limit && <button className="textlink" onClick={() => more(limit+12)}>عرض المزيد</button>}
    </>}
    <div className="dialogfoot">
      {changed && <span role="alert">{!window.navigator.onLine ? "أعد الاتصال لمراجعة السعر." : "تغيّر العرض، راجع المجموع من جديد."}</span>}
      {proposal && <button className="primary wide" onClick={accept} data-testid="cart-review-accept">
        {short ? "اعتماد التعديل" : "إضافة إلى سلّتي"} · {money(proposal.after.total)}</button>}
      {!ready && props.openArea && <button className="primary wide" onClick={() => { close(); props.openArea?.(); }}>تحديد المنطقة</button>}
      <button className="textlink" onClick={close}>سأراجع السلّة</button>
    </div>
  </dialog>;
}
