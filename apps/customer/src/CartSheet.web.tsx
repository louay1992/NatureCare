import { CartReviewDialog } from "./glass/CartReview.web";
import { quoteCart } from "./cartQuote";
import { openCompare, openBudget, openAlternatives } from "./glass/CompareFlow";
import { Benefit } from "./v3/Benefits";
// The same cart, offers, availability and checkout as native. Web renders the V3 structure and motion.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cartCount, changeText, lineKey, orderLimit, type CartLine } from "./cart";
import { cartSummary, planSwitch, switchAction, type SwitchPlan } from "./cartOptions";
import { CartCost, EmptyBasket, Money, useLineMotion, useRemovalMotion } from "./cartMotion.web";
import type { CartSheetProps } from "./CartSheet";
import { catalogOf, nameParts, shipsTo, type Catalog } from "./catalog";
import { config } from "./config";
import { arDigits, money, piecesText } from "./format";
import { sectionEntries } from "./home";
import type { ViewNode } from "./identity";
import { pictureOf, type StoreProduct } from "./model";
import { Picture, ProductCard } from "./v3/Catalog";
import { lineOffers } from "./lineOffers";
import { ThresholdBar } from "./ThresholdBar";
import { useDialogFocus } from "./useDialogFocus";
import { I } from "./v3/I";
import { Page } from "./v3/Page";

type Summary = ReturnType<typeof cartSummary>;

export function CartSheet(props: CartSheetProps) {
  return props.open ? <Basket {...props} /> : null;
}

function Basket(props: CartSheetProps) {
  const { close, store, cart, moves, undo, area, openArea, checkout, openSaved, browse, signed, door } = props;
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(true, close, panel as unknown as React.RefObject<ViewNode | null>);
  const [picking, setPicking] = useState<string>();
  const [review, setReview] = useState<{short:boolean; last?:ReturnType<typeof quoteCart>}>();
  const prior = useRef<{cart:typeof cart.cart; area:string; quote:ReturnType<typeof quoteCart>} | null>(null);
  const [switched, setSwitched] = useState<{ plan: SwitchPlan; store: typeof store }>();
  useEffect(() => {
    if (!switched) return;
    const timeout = setTimeout(() => setSwitched(undefined), 6000);
    return () => clearTimeout(timeout);
  }, [switched]);
  const recent = switched?.store.products === store.products && switched.store.offers === store.offers
    && switched.plan.after === cart.cart ? switched.plan : null;
  const count = cartCount(cart.cart), catalog = useMemo(() => catalogOf(store.products), [store.products]);
  const province = area?.chosen?.provinceName;
  const shipping = area?.now?.fulfillment==="shipping", listedFee=area?.now?.fee;
  const summary = useMemo(() => cartSummary(cart.cart, cart.soldOut, store, province,listedFee,shipping), [cart.cart, cart.soldOut, store, province,listedFee,shipping]);
  const { blocked, total } = summary;
  const free = !shipping && summary.free && (!area?.chosen || !!area.now?.served);
  const giftValue=summary.gifts.reduce((total,g)=>{
    const gift=g.productId?summary.products.get(g.productId):undefined;
    const price=gift?.options.find(o=>o.id===g.optionId)?.price ?? gift?.price;
    return total+(price??0)*g.qty;
  },0);
  const unserved = !!area?.gone || area?.now?.served === false;
  const fee = unserved ? null : free ? 0 : area?.now?.served ? area.now.fee : null;
  const surcharge = door?.enabled && !shipping && !unserved ? door.fee : 0;
  const amount = summary.last.size ? Math.round((total + (fee ?? 0) + surcharge) * 100) / 100 : 0;
  const needArea = blocked.size > 0 || unserved;
  const zone = area?.chosen?.area;
  useEffect(() => {
    if (!zone || store.stockArea !== zone || listedFee == null || unserved || area?.failed) return;
    const quote = quoteCart(store, cart.cart, listedFee, surcharge, Date.now(), shipping);
    if (quote.valid && !quote.pending) prior.current = {cart:cart.cart,area:zone,quote};
  },[cart.cart,store,zone,listedFee,unserved,area?.failed,surcharge,shipping]);
  const inspect = () => {
    const old = prior.current;
    setReview({short:true,last:old && old.cart === cart.cart && old.area === zone ? old.quote : undefined});
  };
  const active = cart.cart.lines.find((l) => lineKey(l) === picking);
  const target = active && summary.products.get(active.product_id);
  const removing = useRemovalMotion();
  const focusRow = (key: string) => {
    requestAnimationFrame(() => {
      const row = [...panel.current?.querySelectorAll<HTMLElement>(".nc-line") ?? []].find((el) => el.dataset.key === key);
      (row?.querySelector<HTMLButtonElement>(".nc-option") ?? panel.current)?.focus({ preventScroll: true });
    });
  };
  const submitLabel = signed ? "اختيار العنوان" : "متابعة الطلب";
  const back = recent ? () => {
    cart.dispatch(switchAction(recent, true));
    setSwitched(undefined);
    focusRow(lineKey(recent.from));
  } : undo?.back;
  return <div dir="rtl" className="nc-cartPanel" data-testid="cart-sheet" ref={panel} tabIndex={-1} role="region" aria-label="السلة">
    <Page name="cart" testID="cart-lines" className={count ? "nc-filled" : ""}>
      <div className="sticky"><div className="bar">
        <button className="ico" aria-label="رجوع" data-testid="cart-close" onClick={close}><I name="right" /></button>
        <h1>سلّتي</h1>{count > 0 && <span className="nc-number">{piecesText(count)}</span>}
        <span className="grow" />
        {openSaved && <button className="ico light" aria-label="المفضّلة" onClick={openSaved}><I name="heart" /></button>}
      </div></div>
      {cart.changes.length > 0 && <section data-testid="cart-changes" className="nc-news">
        <b>تغيّر في السلة منذ آخر زيارة</b>
        {cart.changes.map((c) => <p key={c.key + c.kind}>{changeText({ ...c, name: nameParts(c.name).short }, money)}</p>)}
        <button className="textlink" onClick={cart.dismissChanges}>فهمت</button>
      </section>}
      {!count ? <Empty props={props} catalog={catalog} /> : <div className="nc-check">
        <div>
          <div className="nc-lines">{cart.cart.lines.map((line, index) => {
            const key = lineKey(line);
            return <Line key={key} line={line} index={index} catalog={catalog} props={props} summary={summary} inspect={inspect}
              pick={() => setPicking(key)} remove={(row) => {
                removing(row);
                if (moves) moves.remove(key);
                else cart.dispatch({ type: "remove", key });
              }} />;
          })}</div>
          <div className="glass-tools">
            <button type="button" onClick={() => openCompare(store.store.code)} data-testid="cart-compare"><I name="compare" size={18} />قارن في سلّتي</button>
            <button type="button" onClick={() => openBudget(store.store.code)} data-testid="cart-budget"><I name="leaf" size={18} />بدّل ضمن ميزانيتي</button>
          </div>
          <button className="nc-more" onClick={() => setReview({short:false})} data-testid="cart-missed-open"><I name="plus" size={17}/> نسيت قطعة؟</button>
          <button className="nc-more" onClick={browse ?? close}><I name="plus" size={17} /> إضافة منتجات أخرى</button>
        </div>
        <div>
          <ThresholdBar progress={summary.threshold} />
          <Destination props={props} fee={fee} free={free} unserved={unserved} />
          <section className="nc-bill">
            <h2>ملخّص الطلب</h2>
            <div className="invoice">
              <div className="split">{blocked.size ? "المنتجات المتاحة" : "قيمة المنتجات"} <Money value={summary.subtotal} testID={fee != null ? "cart-total" : undefined} /></div>
              {summary.discount>0&&<div className="split offer" data-testid="cart-offer-discount">خصم العروض والعتبة <Money value={summary.discount}/></div>}
              {summary.gifts.map((g,i)=><div key={i} className="split offer" data-testid="included-gift"><span>هدية · {g.name}</span><b>× {arDigits(String(g.qty))}</b></div>)}
              {summary.saved > 0 && <div className="split offer" data-testid="cart-offer-saving">توفيرك التقديري مع العروض <Money value={summary.saved} /></div>}
              {giftValue>0&&<div className="split offer" data-testid="cart-gift-value">قيمة الهدايا التقديرية <Money value={giftValue}/></div>}
              <div className="split">{area?.now?.fulfillment === "shipping" ? "أجرة الشحن" : "أجرة التوصيل"}
                {fee == null ? <small>{unserved ? "المنطقة غير مخدّمة" : "حسب المنطقة"}</small> : fee ? <Money value={fee} /> : <b>مجاني</b>}
              </div>
              {surcharge > 0 && <div className="split">إلى باب المنزل <Money value={surcharge} /></div>}
              <div className="split bill"><b>{fee == null ? "المجموع قبل التوصيل" : "الإجمالي التقديري"}</b><Money value={amount} /></div>
            </div>
          </section>
          <p className="nc-hint" data-testid="cart-delivery-note"><I name="info" size={17} />
            {free && !unserved ? "التوصيل مجاني مع منتجات العرض في سلتك، والسعر النهائي يُحسب عند تأكيد الطلب." : "يُراجع السعر والتوفّر قبل تأكيد الطلب."}
          </p>
        </div>
      </div>}
      {review && <CartReviewDialog props={props} short={review.short} last={review.last} close={() => setReview(undefined)}/>}
      {active && target && <Options props={props} line={active} product={target} close={() => setPicking(undefined)} apply={(plan) => {
        cart.dispatch(switchAction(plan));
        setSwitched({ plan, store });
        setPicking(undefined);
        focusRow(lineKey(plan.to));
      }} />}
    </Page>
    {(count > 0 || recent || undo) && <div className="v3 nc-cartFootWrap nc-aboveTabs" dir="rtl">
      <div id="foot">
        {(recent || undo) && <div className="row nc-undo" data-testid={recent ? "cart-option-undo" : "cart-undo"}>
          <span className="grow" role="status">{recent
            ? (recent.existingQty ? "دمجنا الكميتين · " : "غيّرنا الخيار · ") + recent.to.option + " · " + piecesText(recent.to.qty)
            : undo?.text}</span>
          <button className="textlink" onClick={back} data-testid={recent ? "cart-option-undo-back" : "cart-undo-back"}>تراجع</button>
        </div>}
        {count > 0 && (checkout ? <div className="row nc-foot">
          <CartCost total={amount} feeKnown={fee != null} />
          {needArea ? <button className="primary wide" data-testid="cart-change-address" disabled={!openArea} onClick={openArea}>تغيير العنوان</button>
            : <button className="primary wide" data-testid="cart-checkout" disabled={!summary.last.size} onClick={checkout}>
              {config.ordersOpen || signed ? submitLabel : "متابعة الطلب التجريبي"}
            </button>}
        </div> : <div className="nc-trial" data-testid="cart-orders-closed">{store.store.code==="PREVIEW"
          ? "سلّة تجريبية لهذه المعاينة فقط. لا تُرسل طلبات." : "استقبال الطلبات غير مفتوح بعد. السلة محفوظة على هذا الجهاز."}</div>)}
      </div>
    </div>}
  </div>;
}

function Destination({ props, fee, free, unserved }: { props: CartSheetProps; fee: number | null; free: boolean; unserved: boolean }) {
  const { area, signed, openArea, addressLabel, addressText, door } = props;
  const place = area?.chosen, ship = area?.now?.fulfillment === "shipping";
  const price = unserved ? "المنطقة غير مخدّمة" : free ? "مجاني مع منتجات العرض" : fee == null
    ? "يُحدَّد عند تأكيد الطلب" : fee === 0 ? "مجاني" : money(fee);
  return <section className="nc-where ad-where">
    <button className="nc-dest" onClick={openArea} disabled={!openArea} data-testid="cart-area">
      <span className="nc-mark"><I name="pin" size={21} /></span>
      <span className="grow"><b>{addressLabel || "عنوان التوصيل"}</b>
        <small>{place ? [place.provinceName, place.name].filter(Boolean).join("، ") : signed ? "اختر عنواناً محفوظاً أو أضف عنواناً" : "حدّد المحافظة والمنطقة والعنوان التفصيلي"}</small>
        {addressText && <span className="ad-detail">{addressText}</span>}
        {(place || free) && <span data-testid="cart-delivery-fee" className={unserved ? "ad-warn" : "ad-fee"}>
          {ship ? "الشحن " + (area?.now?.shipping_company || "") + " · استلام من الفرع · " : "التوصيل "}{fee != null && fee > 0 && "تقديري · "}{price}
        </span>}
      </span>
      {openArea && <span className="nc-edit">{place ? "تغيير" : "اختيار"}</span>}
    </button>
    {door && !unserved && !ship && <button className="door" role="checkbox" aria-checked={door.enabled} onClick={door.toggle} data-testid="cart-door">
      <span className={"check" + (door.enabled ? " yes" : "")}><I name="tick" size={16} /></span>
      إلى باب المنزل<span>+ <Money value={door.fee} /></span>
    </button>}
  </section>;
}

function Empty({ props, catalog }: { props: CartSheetProps; catalog: Catalog }) {
  const { browse, close, openSaved, cards, recentIds, store, area } = props;
  const available = (id: string) => {
    const product = catalog.byId.get(id)?.product;
    return product?.available && shipsTo(product, area?.chosen?.provinceName);
  };
  const saved = [...cards?.isSaved ?? []].filter(available);
  const recent = [...new Set(recentIds)].filter(available);
  const top = ["picks", "popular", "all"].flatMap((key) => sectionEntries(store, catalog, key)?.entries.map((e) => e.product.id) ?? []);
  const fromSaved = saved.length >= 2, fromRecent = !saved.length && recent.length >= 2;
  const ids = fromSaved ? saved : fromRecent ? recent : [...new Set([...saved, ...recent, ...top])].filter(available);
  const label = fromSaved ? "من مفضّلتك" : fromRecent ? "شاهدتها مؤخراً" : "قد يعجبك أيضاً";
  return <>
    <section className="nc-empty" data-testid="cart-empty">
      <EmptyBasket />
      <h2>سلّتك فارغة</h2>
      <p>اختر ما يُعجبك من {store.store.display_name} لتجده هنا.</p>
      <button className="primary" data-testid="cart-browse" onClick={browse ?? close}><I name="bag" size={20} /> ابدأ التسوّق</button>
    </section>
    {cards && ids.length > 0 && <section className="nc-shelf" data-testid="cart-suggestions">
      <div className="title"><h2>{label}</h2><button className="textlink" onClick={(fromSaved && openSaved) || (fromRecent && props.openRecent) || browse || close}>
        عرض الكل<I name="left" size={16} />
      </button></div>
      <div className="grid">{ids.slice(0, 4).map((id, i) =>
        <ProductCard key={id} store={store} entry={catalog.byId.get(id)!} qty={0} position={i}
          saved={cards.isSaved.has(id)} savedOption={cards.options?.[id]} actions={cards.actions} />)}
      </div>
    </section>}
  </>;
}

function Line({ line, index, props, catalog, summary, pick, remove, inspect }: {
  line: CartLine; index: number; props: CartSheetProps; catalog: Catalog; summary: Summary;
  inspect: () => void; pick: () => void; remove: (row: HTMLElement | null) => void;
}) {
  const { moves, cart, cards, openProduct, store, area, openArea } = props;
  const key = lineKey(line), id = line.product_id, product = summary.products.get(id);
  const entry = catalog.byId.get(id), parts = entry?.parts ?? nameParts(line.name), short = arDigits(parts.short);
  const blocked = summary.blocked.has(key), unavailable = cart.soldOut.includes(key), saved = cards?.isSaved.has(id);
  const open = () => openProduct(id, line.option_id ?? undefined);
  const max = product ? orderLimit(product, line.option_id) : 20, qty = line.qty;
  const set = (next: number) => moves ? moves.set(key, next, id) : cart.dispatch({ type: "set", key, qty: next, max });
  const row = useLineMotion(qty, line.price * qty);
  const drop = () => remove(row.current);
  const shade = ["#f5f6ef", "#fbf3ef", "#eff6f6"][index % 3];
  const meta = parts.size || entry?.brand || entry?.type || product?.unit;
  // Each option qualifies independently, including the limits on gifted pieces.
  const offers = product && !blocked && !unavailable
    ? lineOffers(store, product, line.option_id, area?.now?.fulfillment === "shipping") : [];
  return <article ref={row} data-key={key} className="bagLine nc-line" data-testid={"cart-line-" + key}
    style={{ "--delay": Math.min(4, index) * 52 + "ms" } as React.CSSProperties}>
    <div className="nc-visual">
      <button className="nc-img" onClick={open} aria-label={"فتح " + short} style={{ background: shade }}><Picture uri={line.image} /></button>
      {cards && <button className={"ico fav" + (saved ? " on" : "")} aria-pressed={!!saved} aria-label={saved ? "إزالة من المفضلة" : "حفظ في المفضلة"}
        onClick={() => cards.actions.save(id, line.option_id ?? undefined)}><I name="heart" size={20} /></button>}
    </div>
    <div className="nc-info">
      <div className="nc-name">
        <button onClick={open}>{short}</button>
        <button aria-label={"إزالة " + short} onClick={drop} data-testid={"cart-remove-" + key} className="ico nc-remove"><I name="remove" size={19} /></button>
      </div>
      <div className="nc-detail">
        {line.option && (product && product.options.length > 1
          ? <button className="nc-option" onClick={pick} aria-haspopup="dialog" data-testid={"cart-option-" + key}>
            {arDigits(line.option)}<I name="down" size={13} /></button>
          : <span>{arDigits(line.option)} · </span>)}
        {meta && <span>{arDigits(meta)}</span>}
        {!unavailable && !blocked && <span data-testid={"cart-unit-" + key}>{meta && " · "}{money(line.price)} للقطعة</span>}
        {parts.place && !blocked && <small className="nc-market">{parts.place}</small>}
      </div>
      {product && (blocked || unavailable) && <button className="textlink" onClick={() => openAlternatives(store.store.code,id,line.option_id ?? undefined)}>البدائل والتوفّر</button>}
      {blocked ? <div className="nc-blocked" data-testid={"cart-blocked-" + key}>
        <b>{!product ? "لم يعد هذا المنتج في المتجر" : max>0 && qty>max ? "طلبت "+piecesText(qty)+" · المتاح الآن "+piecesText(max) : "غير متاح لهذا العنوان حالياً"}</b>
        {product && qty>max && <button className="textlink" data-testid={"cart-short-review-"+key} onClick={inspect}>مراجعة الكمية والمجموع</button>}
        <span>لم نُضِف سعره إلى المجموع.</span>
        {openArea && product && <button onClick={openArea} className="textlink">تغيير العنوان</button>}
        <button className="textlink" onClick={drop}>إزالة من السلة</button>
      </div> : unavailable ? <span className="nc-offer">نفد حالياً · لا يدخل في الطلب</span> : <>
        <div className="nc-linefoot">
          <div className="qty" data-testid={"cart-qty-" + key}>
            <button className="ico" aria-label={qty >= max ? "أقصى عدد من " + short + " " + arDigits(String(max)) : "زد عدد " + short} onClick={() => set(qty + 1)} disabled={qty >= max}
              aria-disabled={qty >= max} data-testid={"cart-qty-" + key + "-plus"}><I name="plus" size={19} /></button>
            <b aria-live="polite" data-testid={"cart-qty-" + key + "-value"}>{arDigits(String(qty))}</b>
            <button className="ico" aria-label={(qty <= 1 ? "أقل عدد من " : "أنقص عدد ") + short} onClick={() => set(qty - 1)} disabled={qty <= 1}
              aria-disabled={qty <= 1} data-testid={"cart-qty-" + key + "-minus"}><I name="minus" size={18} /></button>
          </div>
          <strong className="price" data-testid={"cart-sum-" + key}><Money value={line.price * qty} /></strong>
        </div>
        {qty >= max && <small>{store.stockArea ? "هذه أقصى كمية متاحة لهذا العنوان." : "هذا أقصى عدد في الطلب الواحد."}</small>}
        {!!offers.length&&product&&<span className="studioBenefits" role="status" data-testid={"cart-offer-"+key}>
           {offers.map(o=><Benefit key={o.key} o={o} qty={qty} p={product} cart/>)}
        </span>}
      </>}
    </div>
  </article>;
}

function Options({ props, line, product, apply, close }: {
  props: CartSheetProps; line: CartLine; product: StoreProduct;
  apply: (plan: SwitchPlan) => void; close: () => void;
}) {
  const { store, cart } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(line.option_id);
  const key = lineKey(line), title = "تغيير " + (product.option_name || "الخيار");
  useLayoutEffect(() => {
    const panel = ref.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  useDialogFocus(true, close, ref as unknown as React.RefObject<ViewNode | null>);
  const result = selected && selected !== line.option_id ? planSwitch(cart.cart, store, key, selected) : null;
  const plan = result && "plan" in result ? result.plan : null;
  const fee = props.area?.now?.fee ?? 0, ship = props.area?.now?.fulfillment === "shipping";
  const estimate = (value: typeof cart.cart) => cartSummary(value, cart.soldOut, store, props.area?.chosen?.provinceName, fee, ship);
  const current = plan && estimate(plan.before), after = plan && estimate(plan.after);
  const conflicts = !!(after && plan && after.blocked.has(lineKey(plan.to)));
  const delta = current && after ? after.total + (after.free ? 0 : fee) - current.total - (current.free ? 0 : fee) : 0;
  return <dialog ref={ref} aria-label={title} className="nc-variants" data-testid="cart-options" onCancel={close}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const r = event.currentTarget.getBoundingClientRect();
      if (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right) close();
    }}>
    <header className="row"><h2>{title}</h2><button className="ico light" onClick={close} aria-label="إغلاق"><I name="x" /></button></header>
    <div className="variant">
      <h3>{nameParts(product.name).short}</h3>
      <div className="pills">{product.options.map((o) => <button key={o.id} onClick={() => setSelected(o.id)}
        className={"choice" + (selected === o.id ? " chosen" : "")} data-testid={"cart-switch-" + o.id}
        aria-pressed={selected === o.id} disabled={!o.available} aria-disabled={!o.available}>
        <Picture uri={pictureOf(product, o)} />{arDigits(o.value)}{!o.available && " · نفد"}{selected === o.id && <I name="tick" size={16} />}
      </button>)}</div>
    </div>
    <div role="status" className="nc-previewChange" data-testid="cart-switch-preview">
      {conflicts ? <b>لا تكفي الكمية المتاحة للخيار والهدايا في السلة.</b> : plan ? <>
        <strong>{plan.to.option} · {piecesText(plan.to.qty)} · {money(plan.to.qty * plan.to.price)}</strong>
        {!!plan.existingQty && <span>سندمج الكميتين في سلّتك
          {" "}<bdi dir="ltr">{arDigits(plan.existingQty + " + " + plan.from.qty + " = " + plan.to.qty)}</bdi></span>}
        <span>{delta === 0 ? "الإجمالي لن يتغيّر" : (delta > 0 ? "يزيد الإجمالي " : "ينخفض الإجمالي ") + money(Math.abs(delta))}</span>
      </> : result && "error" in result ? <b>{result.error === "limit"
        ? "الكمية المجمّعة " + piecesText(result.qty) + "، والحدّ " + piecesText(result.max) + ". خفّض الكمية أولاً."
        : "هذا الخيار غير متاح حالياً"}</b> : <span>اختر ما يناسبك لمراجعة الكمية والسعر قبل التغيير.</span>}
    </div>
    <div className="dialogfoot">
      <button className="primary wide" disabled={!plan || conflicts} aria-disabled={!plan || conflicts} data-testid="cart-switch-confirm"
        onClick={() => plan && !conflicts && apply(plan)}>{plan?.existingQty ? "دمج الكميتين" : "تأكيد التغيير"}</button>
    </div>
  </dialog>;
}
