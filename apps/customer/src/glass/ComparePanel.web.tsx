import React, { useEffect, useLayoutEffect, useRef } from "react";
import { cartCount, lineKey } from "../cart";
import { arDigits, money, piecesText } from "../format";
import type { ViewNode } from "../identity";
import { productOffers } from "../model";
import { usePetal } from "../Petal";
import { useDialogFocus } from "../useDialogFocus";
import { Picture } from "../v3/Catalog";
import { I } from "../v3/I";
import { BudgetPanel } from "./BudgetPanel.web";
import { useComparison, useCompareRequest, type CompareProps, type Comparison } from "./CompareFlow";
import { delta, giftText, rates, resolve, sizeLabel, type Proposal, type Quote } from "./ComparePricing";
import { marked } from "./marks";
import { comparisonStyles } from "./CompareStyles";
export { openAlternatives, openBudget, openCompare, useCompareVisible } from "./CompareFlow";

export function ComparePanel(props: CompareProps) {
  const req = useCompareRequest(props.store.store.code);
  return req ? <Window key={req.key} props={props} request={req}/> : null;
}

function Window({ props, request }: { props:CompareProps; request:Comparison["req"] }) {
  const c = useComparison(props,request);
  const ref = useRef<HTMLDivElement>(null);
  const cartIcon = useRef<HTMLButtonElement>(null);
  const { bag } = usePetal();
  useEffect(() => bag(cartIcon as unknown as React.RefObject<ViewNode | null>),[bag]);
  useDialogFocus(true,c.back,ref as unknown as React.RefObject<ViewNode | null>);
  const slot = c.slot;
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.scrollTop = 0;
    node.focus({preventScroll:true});

  },[slot]);
  useEffect(() => {
    const closeOnTab = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("#dock [role=tab]")) c.close();
    };
    document.addEventListener("click",closeOnTab,true);
    return () => document.removeEventListener("click",closeOnTab,true);
  },[c]);
  const count = cartCount(c.context.cart);
  return <div className="v3 ncCompare5" role="dialog" aria-label={c.title} dir="rtl" tabIndex={-1} ref={ref} data-testid="glass-compare">
    <style>{comparisonStyles}</style>
    <div className="pairBody">
      <div className="bar">
        <button className="ico" onClick={c.back} aria-label="رجوع"><I name="right"/></button>
        <h1>{c.title}</h1>
        <button ref={cartIcon} className="ico" onClick={c.cart} aria-label={"سلّتي · " + piecesText(count)}>
          <I name="bag"/>{count > 0 && <sup>{arDigits(String(count))}</sup>}
        </button>
      </div>
      {c.message && <div className="ncStatus" role="status">{c.message}
        {props.retryStock ? <button onClick={props.retryStock}>إعادة المحاولة</button> : !c.seller && !props.offline && c.location && <button onClick={c.location}>{props.area.failed ? "إعادة المحاولة" : c.destination}</button>}
      </div>}
      {c.error && <p className="ncStatus" role="alert">{c.error}</p>}
      {c.reversible && c.undo && <div className="ncStatus ncUndo" role="status">
        <span>{c.undo.plan.from ? "تمّ الاستبدال" : "أُضيف إلى سلّتك"} · {money(c.undo.plan.quote.total)}</span>
        <button onClick={c.revert}>تراجع</button></div>}
      {slot != null ? <Picker c={c} index={slot}/> : request.view === "compare" ? <Pair c={c}/> : <BudgetPanel c={c}/>}
    </div>
  </div>;
}

function Picker({ c, index }: { c: Comparison; index:number }) {
  return <div className="nc4picker">
    <input type="search" placeholder="ابحث بالاسم أو الخيار" aria-label="ابحث عن منتج للمقارنة" value={c.query}
      onChange={e => c.setQuery(e.target.value)}/>
    <small role="status">{c.options.length ? "اختر المنتج واللون المطلوبين" : "لا توجد نتائج. اختر منتجاً أو لوناً آخر."}</small>
    {c.options.slice(0,c.limit).map(item => <button key={item.key} aria-pressed={item.key === c.pair[index]?.key}
      onClick={() => c.choose(index,item)}>
      <Picture uri={item.image}/>
      <span><b>{item.label}</b><small>{[item.entry.brand,c.context.cart.lines.some(l => lineKey(l) === item.key) && "في سلّتك",
        item.limit < 1 && "غير متاح"].filter(Boolean).join(" · ")}</small></span>
      <bdi>{item.price == null ? "—" : money(item.price)}</bdi>
    </button>)}
    {c.limit < c.options.length && <button className="link" onClick={() => c.more(c.limit + 24)}>عرض المزيد</button>}
  </div>;
}

function Swap({ c }: { c: Comparison }) {
  const { source, item, both, swap } = c.decision!;
  const action = (title:string, plan:Proposal | null, style:string) =>
    <button className={style} onClick={e => plan && c.apply(plan,e.currentTarget)} disabled={!plan}>
      <span>{title}</span>{plan ? <>
        <bdi>{money(plan.quote.total)}</bdi><small>{delta(-plan.gain)}</small>
        {plan.quote.delivery !== c.origin.delivery && <small>التوصيل {money(plan.quote.delivery)}</small>}
        {plan.sameGifts ? c.origin.gifts.length > 0 && <small>تبقى الهدايا كما هي</small>
          : <small>الهدايا بعد التعديل · {giftText(plan.quote)}</small>}
      </> : <small>غير متاح</small>}
    </button>;
  return <section className="p5decision" tabIndex={-1} aria-label="خيارات السلّة">
    <header><svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
      <path d="M4 8h16l-4-4m4 12H4l4 4" strokeLinecap="round" strokeLinejoin="round"/></svg>
      <b>كيف تريد تعديل سلّتك؟</b></header>
    <p>في السلّة · {piecesText(source.qty)} من <b>{resolve(c.context.store,source)?.label}</b></p>
    <p>الجديد · {piecesText(c.qty)} من <b>{item.label}</b></p>
    {c.origin.gifts.length > 0 && <p>الهدايا الآن · {giftText(c.origin)}</p>}
    <div className="p5actions" aria-live="polite">{action("استبدل",swap,"p5swap")}{action("احتفظ بالاثنين",both,"p5keep")}</div>
    <footer>{source.qty > 1 && "الاستبدال يشمل كامل الكمية السابقة. "}
      {swap || both ? (c.seller ? "الإجمالي قبل التوصيل. يمكنك التراجع." : "الإجمالي يشمل التوصيل. يمكنك التراجع.")
        : "راجع الكمية أو منطقة التوصيل أولاً."}</footer>
  </section>;
}

function Pair({ c }: { c: Comparison }) {
  const { pair, rows, context, props, qty, decision } = c;
  const [a,b] = rows;
  const first = a?.plan?.quote.total, second = b?.plan?.quote.total;
  const diff = first != null && second != null ? first - second : null;
  const winner = !diff ? null : diff < 0 ? a.item : b.item;
  const amounts = rates(pair);
  const quantity = qty === 2 ? "قطعتين" : piecesText(qty);
  const limit = Math.max(1,...rows.map(row => row.item.limit));
  const unitDelta = a?.item.price != null && b?.item.price != null ? a.item.price - b.item.price : null;
  const reviewChoice = () => {
    const panel = document.querySelector<HTMLElement>(".ncCompare5 .p5decision");
    panel?.focus({preventScroll:true}); panel?.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  };
  return <div className="nc4compare">
    <div className="nc4where">
      <button className="nc4loc" onClick={c.location} disabled={c.seller || !c.location} aria-label={"تغيير منطقة التوصيل · " + c.destination}>
        <I name="pin" size={17}/>{c.destination}{!c.seller && <I name="down" size={14}/>}</button>
      <button className="nc4bag" onClick={c.cart}><small>سلّتي الآن</small>
        <b>{!context.cart.lines.length ? money(0) : !c.ready || !c.origin.valid ? "راجع السلّة" : money(c.origin.total)}</b>
        <I name="left" size={15}/></button>
    </div>
    {c.outside && <section className="nc4split"><b>{c.outside.label}</b><p>المقارنة تتّسع لخيارين. أيّهما تريد تبديله؟</p>
      <div className="p5actions">{pair.map((item,index) => <button key={item.key} onClick={() => c.choose(index,c.outside!)}>{item.label}</button>)}</div>
    </section>}
    {!a ? <section className="nc4split empty">
      <img src="/v3/basket.webp" alt=""/><h2>أيّهما أوفر لسلّتك؟</h2>
      <p>اختر منتجين أو لونين من العبوة نفسها. سنحسب أثر كلّ خيار على سلّتك.</p>
      <button className="primary" onClick={() => c.picker(0)}>اختر المنتج الأول</button>
    </section> : <>
      {decision ? <Swap c={c}/> : <div className="nc4verdict" aria-live="polite" aria-atomic>
        <div className="nc4kicker"><I name="leaf" size={18}/>
          {!b ? "احسب أثر الإضافة" : diff === null ? "تحقّق من التوفّر" : winner ? c.seller ? "الأوفر" : "الأوفر مع التوصيل"
            : c.seller ? "قبل التوصيل" : "بعد التوصيل"}</div>
        {!b ? <b>اختر منتجاً ثانياً للمقارنة.</b>
          : diff === null ? <b>راجع الكمية والتوصيل قبل الاختيار.</b>
          : winner ? <><b>{winner.label}</b><strong>{money(Math.abs(diff))}<em>فرق الإجمالي</em></strong></>
          : <b>الإجمالي متساوٍ للخيارين.</b>}
        {unitDelta != null && diff != null && <p>{unitDelta ? "فرق سعر القطعة " + money(Math.abs(unitDelta)) : "سعر القطعة متساوٍ"}</p>}
      </div>}
      <div className="nc4q"><div><b>كمية المقارنة</b><small>{decision ? "حدّد كمية الخيار الجديد" : "نحسب إضافة كلّ خيار وحده"}</small></div>
        <div className="ncControls">
          <button aria-label="زيادة كمية المقارنة" disabled={qty >= limit} onClick={() => c.changeQty(qty + 1)}><I name="plus"/></button>
          <b aria-live="polite">{arDigits(String(qty))}</b>
          <button aria-label="إنقاص كمية المقارنة" disabled={qty <= 1} onClick={() => c.changeQty(qty - 1)}><I name="minus"/></button>
        </div>
      </div>
      <div className="nc4pairs">
        {rows.map(({ item, plan, current },i) => {
          const product = item.entry.product, marks = props.marks, saved = marked(marks,item.product_id,item.option_id ?? undefined);
          const isTarget = decision?.item.key === item.key;
          return <section key={i} className={"nc4col"+(!decision && item === winner ? " isBest" : "")} aria-label={item.label}>
            <div className="between">
              <button className={"ico heart"+(saved ? " on" : "")} aria-label={"المفضّلة · " + item.label} aria-pressed={saved}
                onClick={() => marks.toggle(item.product_id,item.option_id ?? undefined)}><I name="heart" size={19}/></button>
              <button className="ico" aria-label={"إزالة " + item.label + " من المقارنة"} onClick={() => c.remove(i)}><I name="x"/></button>
            </div>
            <button className="nc4photo" onClick={() => c.detail(item)}><Picture uri={item.image} eager/><b>{item.label}</b></button>
            {product.options.length ? <select value={item.option_id ?? ""} aria-label={"خيار " + item.entry.parts.short + " · " + (i === 0 ? "الأول" : "الثاني")}
              onChange={e => {const next=resolve(context.store,{ product_id:item.product_id,option_id:e.target.value });if(next)c.choose(i,next);}}>
              {product.options.map(o => <option key={o.id} value={o.id} disabled={pair.some((p,j) => j !== i && p.product_id === item.product_id && p.option_id === o.id)}>{o.value}</option>)}
            </select> : <span className="nc4brand">{item.entry.brand}</span>}
            <div className="nc4unit"><small>القطعة</small><bdi>{item.price == null ? "—" : money(item.price)}</bdi>
              {amounts && <small className="p5rate">{amounts[i]}</small>}</div>
            <div className="nc4total">{plan ? <>
              <small>{c.seller ? "قبل التوصيل" : decision ? "بعد الإضافة والتوصيل" : "السلّة مع التوصيل"}</small>
              <bdi>{money(plan.quote.total)}</bdi><span>{delta(-plan.gain)}</span>
            </> : <span>{!c.ready ? "بانتظار التحقّق" : "راجع الكمية أو التوفّر"}</span>}</div>
            {isTarget ? <button className="nc4add p5review" onClick={reviewChoice} disabled={!decision.swap && !decision.both}>
              استبدال أم إضافة؟</button> :
              <button className="nc4add" disabled={!plan} onClick={e => plan && c.apply(plan,e.currentTarget)}>
                {plan ? <><I name="plus" size={16}/>أضف {quantity}</> : "غير متاح"}</button>}
            <small className="nc4stock">{current ? "في السلّة " + piecesText(current.qty) : !item.limit ? "غير متاح"
              : !c.ready ? "راجع المنطقة" : c.seller ? "متاح" : "متاح إلى " + c.destination}</small>
            <button className="nc4details" onClick={() => c.picker(i)}>تبديل المنتج <I name="left" size={15}/></button>
          </section>;
        })}
        {!b && <button className="nc4missing" onClick={() => c.picker(1)}><I name="plus" size={24}/>اختر الثاني</button>}
      </div>
      <Breakdown c={c}/>
    </>}
  </div>;
}

function Breakdown({ c }: { c:Comparison }) {
  const unit = rates(c.pair);
  const sums: [string,(q:Quote) => number][] = [["المنتجات",q=>q.subtotal],["الخصم",q=>q.discount]];
  if (!c.seller) sums.push(["التوصيل",q=>q.delivery]);
  if (c.context.door) sums.push(["الصعود",q=>q.extra]);
  sums.push(["الإجمالي",q=>q.total]);
  return <div className="nc4split">
    <h3>{c.decision ? "أثر إضافة كل خيار على حدة" : "كيف حُسب الإجمالي؟"}</h3>
    <div className="nc4grid">
      <small>بالليرة السورية</small>
      {c.rows.map(({item}) => <span key={item.key}><Picture uri={item.image} alt={item.label}/></span>)}
      {c.rows.length < 2 && <span/>}
      {sums.map(([title,value]) => <React.Fragment key={title}>
        <small className={title==="الإجمالي" ? "nc4sum" : ""}>{title}</small>
        {c.rows.map(({item,plan}) => <b key={item.key} className={title==="الإجمالي" ? "nc4sum" : ""}>
          {plan ? value(plan.quote).toLocaleString("ar-EG") : "—"}</b>)}
        {c.rows.length < 2 && <span/>}
      </React.Fragment>)}
    </div>
    <p>قيمة الهدايا خارج المبلغ المطلوب. لا تتغيّر السلّة قبل اختيارك.</p>
    {c.rows.map(({item,plan}) => <React.Fragment key={item.key}>
      {productOffers(c.context.store,item.entry.product).map(o => <p key={o.key}><b>{item.label}</b> · {o.terms}</p>)}
      {plan && !plan.sameGifts && <p>الهدايا بعد إضافة {item.label} · {giftText(plan.quote)}</p>}
    </React.Fragment>)}
    {c.pair.some(sizeLabel) && <div className="nc4vol p5measure">
      <h3>{unit ? "السعر بحسب الحجم أو الوزن" : "العبوة"}</h3>
      {c.pair.map((item,i) => <div key={item.key}><span>{item.label}</span><b>{sizeLabel(item) || "غير محدّد"}</b>
        {unit && <small>{unit[i]}</small>}</div>)}
      {unit && <p>بحسب سعر العبوة بعد الخصم وقبل التوصيل، دون احتساب الهدايا.</p>}
    </div>}
  </div>;
}
