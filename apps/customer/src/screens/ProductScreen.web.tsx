import { WatchButton } from "../WatchButton.web";
import { openCompare, openAlternatives } from "../glass/CompareFlow";
import { marked } from "../marks";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Benefit,OfferBadge } from "../v3/Benefits";
import { OfferSavingsMeter } from "@naturecare/ui/src/OfferPitch";
import { useReduceMotion } from "@naturecare/ui/src/theme";
import { feeText } from "../AreaSheet";
import { lineKey, orderLimit } from "../cart";
import { catalogOf, shipsTo, titleOf, type Entry } from "../catalog";
import { arDigits, piecesText, storeTitle } from "../format";
import { cardPrice, optionPrice } from "../model";
import { earned, lineOffers } from "../lineOffers";

import { leavePicture } from "../sharedPicture";
import { useDetails } from "../useDetails";
import { useShelfActions } from "../useShelfActions";
import { CartIcon, displayCaption, Grid, Heart, Money, Price, Qty, Variants } from "../v3/Catalog";
import { I } from "../v3/I";
import { Header, Title } from "../v3/Listing";
import { Photos } from "../v3/Photos";
import { Page } from "../v3/Page";
import { similarTo } from "../v3/variants";
import type { ProductScreenProps } from "./ProductScreen";

export function ProductScreen(props: ProductScreenProps) {
  const { store, id, back } = props;
  const entry = catalogOf(store.products).byId.get(id);
  if (!entry) return <Page name="product">
    <Header title={storeTitle(store.store.display_name)} back={back} product />
    <div className="zero" data-testid="product-gone"><div><I name="leaf" size={38} /></div><h2>لم يعد هذا المنتج في المعرض</h2>
      <button className="primary" onClick={back}>تصفّح بقية المنتجات</button></div>
  </Page>;
  return <Detail key={id + "|" + (props.option ?? "")} {...props} entry={entry} />;
}

function Detail({ store, refreshStore, id, entry, option: requested, back, cart, moves, area, openArea, openCart, openProduct, openList, ask, restore, marks }: ProductScreenProps & { entry: Entry }) {
  const reduced = useReduceMotion();
  const { product, phase, retry, stale } = useDetails(store.store.code, entry.product, refreshStore);
  const { parts, brand, brandKey } = entry;
  const frame = useRef<HTMLDivElement>(null), choices = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const going = () => leavePicture(id, frame.current);
    window.addEventListener("popstate", going);
    return () => window.removeEventListener("popstate", going);
  }, [id]);
  const leave = () => { leavePicture(id, frame.current); back(); };

  const mine = cart.cart.lines.filter((l) => l.product_id === id);
  const only = product.options.length === 1 && product.options[0].available ? product.options[0].id : undefined;
  const [picked, setPicked] = useState<string>();
  const [asked, setAsked] = useState(false);
  const [wanted, setWanted] = useState(1);
  const optionId = picked ?? requested ?? marks.options?.[id] ?? mine[0]?.option_id ?? only;
  const option = product.options.find((o) => o.id === optionId);
  const saved = marked(marks,id,option?.id);
  const chooses = product.options.length > 0 && !option;
  const price = optionPrice(store, product, option);
  const before = option?.price ?? cardPrice(store, product).was;
  const available = product.available && option?.available !== false && price != null;
  const key = lineKey({ product_id: id, option_id: option?.id ?? null });
  const line = chooses ? undefined : mine.find((l) => lineKey(l) === key);
  const others = mine.filter((l) => l !== line).reduce((sum, l) => sum + l.qty, 0);
  const { now, chosen } = area;
  const max = orderLimit(product, option?.id);
  const checkedHere = !!chosen && chosen.area === store.stockArea && product.order_limit != null;
  const caption = arDigits(displayCaption(parts.short) ?? titleOf(product.name)?.title ?? parts.short);
  const qty = line?.qty ?? wanted;
  const over = qty > max && max > 0;
  const eligible = available && !chooses && !over && !cart.soldOut.includes(key);
  const offers = lineOffers(store, product, option?.id, now?.fulfillment === "shipping");
  const selectedQty = eligible ? qty : 0;
  const saving = offers.reduce((sum, o) => sum + earned(o, selectedQty).saving, 0);
  const multi = offers.find(o => o.source === "multibuy");
  const multibuy = multi && earned(multi, selectedQty);
  const ordinary = store.stockTerms?.[option?.id ?? product.id]?.multibuy?.ordinary;
  const payable = multibuy?.reached && ordinary != null
    ? ordinary * qty - multibuy.saving : (price ?? 0) * qty;
  const far = !shipsTo(product, chosen?.provinceName);
  const pick = (choice: string) => {
    if (!product.options.some((o) => o.id === choice && o.available)) return;
    setPicked(choice);
    setWanted(1);
    setAsked(false);

  };
  const question = () => ask?.(id, option?.id);
  const similar = useMemo(() => similarTo(store.products, entry), [store.products, entry]);
  const actions = useShelfActions({ moves, open: openProduct, choose: openProduct, ask, save: marks.toggle });
  const texts = [
    ["about", "عن المنتج", product.description], ["ingredients", "المكوّنات", product.ingredients],
    ["usage", "طريقة الاستخدام", product.usage], ["warnings", "تنبيهات", product.warnings],
  ] as const;
  const empty = phase === "ready" && !product.summary?.trim() && !texts.some(([, , text]) => !!text?.trim());
  const foot = <div className="row" data-testid="product-bar">
    {far ? <button className="primary wide" disabled={!openArea} onClick={openArea}><I name="pin" />لا يصل إلى {chosen?.name}{openArea && " · غيّر العنوان"}</button>
      : !available ? <button className="primary wide" disabled={!ask} onClick={question}>{ask ? "اسأل عن التوفّر" : "نفد حالياً"}</button>
      : chooses ? <button className="primary wide" data-testid="product-add" onClick={() => {
        setAsked(true);
        choices.current?.scrollIntoView({ block: "center", behavior: reduced ? "instant" : "smooth" });
      }}>اختر {product.option_name ?? "الخيار"}</button>
      : <><Qty value={qty} remove={!!line} max={max} name={parts.short} test="product-qty"
          set={(qty) => line ? moves.set(key, qty, id) : setWanted(qty)} />
        {line ? <button className="primary" onClick={openCart} data-testid="product-view-cart">عرض السلّة <I name="bag" size={20} /></button>
          : <button className="primary" data-testid="product-add" disabled={over} style={{ minWidth: 0, flexWrap: "wrap", gap: 5, paddingInline: 9 }}
            onClick={(event) => { if (moves.add(id, option?.id ?? null, wanted, event.currentTarget)) setWanted(1); }}>
            <span>{option ? "أضف " + option.value : "أضف للسلّة"}</span><Money value={payable} />
          </button>}</>}
  </div>;
  return <Page name="product" restore={restore} scrollKey={store.store.code + "|p|" + id} foot={foot}>
    <div className="sticky">
      <Header title="تفاصيل المنتج" back={leave} product>
        <Heart on={saved} name={parts.short} test="product-save" toggle={() => marks.toggle(id, option?.id)} />
        <CartIcon cart={cart} open={openCart} product />
      </Header>
    </div>
    <div className="detail">
      <Photos product={product} selected={option?.id} pick={pick} frame={frame} name={parts.short} />
      <div className="spec">
        <div className="split">
          {brand && brandKey ? <button className="maker" onClick={() => openList({ brand: brandKey })} data-testid="product-brand"><bdi>{brand}</bdi></button>
            : <bdi className="maker">{store.categories.find((c) => c.id === product.category_id)?.name ?? entry.type}</bdi>}
          <span className={"stock" + (!available ? " no" : "")}>{available ? "متوفر" : "نفد حالياً"}</span>
        </div>
        <h1 data-testid="product-name">{caption}</h1>
        {arDigits(product.name.trim()) !== caption && <small data-testid="product-full-name"><bdi>{arDigits(product.name)}</bdi></small>}
        {checkedHere && eligible && max > 0 && <small data-testid="area-order-limit">يمكنك طلب ما يصل إلى {piecesText(max)} في {chosen.name}</small>}
        <div className="split priceTitle">
          <Price test="product-price" value={price} from={chooses} was={before} />
          {parts.size && <span className="sizeLabel">{arDigits(parts.size)}</span>}
          {!!offers[0] && <OfferBadge offer={offers[0]} test="product-offer-badge"/>}
        </div>
        {over && <p role="alert" data-testid="product-over-limit">المتاح الآن {piecesText(max)} · <button className="textlink" onClick={() => line ? moves.set(key, max, id) : setWanted(max)}>اعتماد الكمية المتاحة</button></p>}
        {eligible && offers.length > 0 && <OfferSavingsMeter amount={Math.round(saving)} numerals="arabic" label="توفيرك مع العرض" reserve testID="product-offer-saving" />}
        {!!offers.length&&<div className="studioBenefits" data-testid="product-offers">
          {offers.map(o=><Benefit key={o.key} o={o} p={product} qty={eligible || over ? qty : 0} detail
            test={o.source==="own"||o.source==="company"?"product-offer-"+o.source:"product-deal-"+o.source}/>)}
        </div>}
        {parts.place && <p className="small" style={{ color: far ? "#913e26" : undefined }}>{far ? "لا يصل إلى " + chosen?.provinceName + " · " : ""}{parts.place}</p>}
          <div className="glass-tools">
            <button type="button" data-testid="product-compare" onClick={() => openCompare(store.store.code,id,option?.id)}><I name="compare" size={18} />قارن في سلّتي</button>
            <button type="button" data-testid="product-alternatives" onClick={() => openAlternatives(store.store.code,id,option?.id)}><I name="leaf" size={18} />البدائل والتوفّر</button>
          </div>
        {!!product.options.length && <div ref={choices} data-testid="product-options">
          <Variants product={product} store={store} selected={option?.id} pick={pick} />
          <small aria-live="polite" data-testid="option-said" style={{ color: asked && chooses ? "#913e26" : undefined }}>
            {option ? "اختيارك · " + option.value : asked ? "اختر واحداً لتضيفه" : "اختر واحداً"}</small>
        </div>}
        {others > 0 && <small data-testid="product-in-cart">في السلة خيارات أخرى منه · {piecesText(others)}</small>}
        {product.summary && <p>{arDigits(product.summary)}</p>}
        {ask && <button className="subtle wide" onClick={question} data-testid="product-ask"><I name="chat" size={20} />
          {empty ? "اسأل " + store.store.display_name + " عن تفاصيل المنتج" : "اسأل " + store.store.display_name + " عن المنتج"}</button>}
        {openArea && <button className="areaLine" data-testid="product-delivery" onClick={openArea}>
          <I name="pin" size={21} /><span className="grow">{chosen ? chosen.provinceName + " · " + chosen.name : "أضف عنوان التوصيل لمعرفة الأجرة"}</span>
          {chosen && now && <small>{feeText(now)}</small>}<I name="left" size={16} />
        </button>}
        {(!chosen || now?.served) && <WatchButton store={store} product={product} area={chosen} option={option?.id} chooseArea={openArea} />}
        {stale && <div role="alert">هذه آخر تفاصيل محفوظة. تعذّر تحديث التحذيرات. <button className="textlink" onClick={retry}>أعد المحاولة</button></div>}
      {phase === "loading" ? <small role="status" data-testid="product-details-loading">جارٍ تحميل تفاصيل المنتج…</small>
          : phase === "failed" ? <div data-testid="product-details-failed" className="split">تعذّر التحقّق من أحدث التفاصيل والتحذيرات. <button className="textlink" onClick={retry}>أعد المحاولة</button></div>
          : empty && !ask ? <small>لا تتوفر تفاصيل إضافية لهذا المنتج حالياً.</small>
          : texts.map(([key, title, text]) => text?.trim() && <details key={key} data-testid={"details-" + key}><summary>{title}<I name="down" size={18} /></summary><p>{text}</p></details>)}
      </div>
    </div>
    {!!similar.length && <div data-testid="product-similar">
      <Title title="قد يعجبك أيضاً" open={product.category_id ? () => openList({ cat: product.category_id! }) : undefined} />
      <Grid store={store} marks={marks} actions={actions} cart={cart} entries={similar} />
    </div>}
  </Page>;
}
