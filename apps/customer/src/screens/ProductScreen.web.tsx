import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { OfferNudgeLine, OfferSavingsMeter, OfferTerms } from "@naturecare/ui/src/OfferPitch";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { feeText } from "../AreaSheet";
import { lineKey, maxQty } from "../cart";
import { catalogOf, shipsTo, titleOf, type Entry } from "../catalog";
import { arDigits, damascusDate, damascusTime, piecesText, storeTitle } from "../format";
import { cardPrice, offerProgress, optionPrice, productOffers } from "../model";
import { NudgeMarks, OfferMark } from "../offerView";
import { leavePicture } from "../sharedPicture";
import { useDetails } from "../useDetails";
import { useShelfActions } from "../useShelfActions";
import { CartIcon, Grid, Heart, Money, Price, Qty, Variants } from "../v3/Catalog";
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

function Detail({ store, id, entry, option: requested, back, cart, moves, area, openArea, openCart, openProduct, openList, ask, restore, marks }: ProductScreenProps & { entry: Entry }) {
  const theme = useUITheme(), reduced = useReduceMotion();
  const { product, phase, retry } = useDetails(store.store.code, entry.product);
  const { parts, brand, brandKey } = entry;
  const frame = useRef<HTMLDivElement>(null), choices = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const going = () => leavePicture(id, frame.current);
    window.addEventListener("popstate", going);
    return () => window.removeEventListener("popstate", going);
  }, [id]);
  const leave = () => { leavePicture(id, frame.current); back(); };
  const saved = marks.isSaved.has(id);
  const mine = cart.cart.lines.filter((l) => l.product_id === id);
  const only = product.options.length === 1 && product.options[0].available ? product.options[0].id : undefined;
  const [picked, setPicked] = useState<string>();
  const [asked, setAsked] = useState(false);
  const [wanted, setWanted] = useState(1);
  const optionId = picked ?? requested ?? marks.options?.[id] ?? mine[0]?.option_id ?? only;
  const option = product.options.find((o) => o.id === optionId);
  const chooses = product.options.length > 0 && !option;
  const price = optionPrice(store, product, option);
  const before = option?.price ?? cardPrice(store, product).was;
  const available = product.available && option?.available !== false && price != null;
  const key = lineKey({ product_id: id, option_id: option?.id ?? null });
  const line = chooses ? undefined : mine.find((l) => lineKey(l) === key);
  const others = mine.filter((l) => l !== line).reduce((sum, l) => sum + l.qty, 0);
  const count = mine.filter((l) => !cart.soldOut.includes(lineKey(l))).reduce((sum, l) => sum + l.qty, 0);
  const progress = offerProgress(store, product, line ? count : count + wanted);
  const icons = NudgeMarks({ color: theme.goldInk, done: theme.success });
  const offers = productOffers(store, product);
  const { now, chosen } = area;
  const far = !shipsTo(product, chosen?.provinceName);
  const pick = (choice: string) => {
    if (!product.options.some((o) => o.id === choice && o.available)) return;
    setPicked(choice);
    setWanted(1);
    setAsked(false);
    if (saved) marks.rememberOption(id, choice);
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
      : <><Qty value={line?.qty ?? wanted} remove={!!line} max={maxQty(product)} name={parts.short} test="product-qty"
          set={(qty) => line ? moves.set(key, qty, id) : setWanted(qty)} />
        {line ? <button className="primary" onClick={openCart} data-testid="product-view-cart">عرض السلّة <I name="bag" size={20} /></button>
          : <button className="primary" data-testid="product-add" style={{ minWidth: 0, flexWrap: "wrap", gap: 5, paddingInline: 9 }}
            onClick={(event) => { if (moves.add(id, option?.id ?? null, wanted, event.currentTarget)) setWanted(1); }}>
            <span>{option ? "أضف " + option.value : "أضف للسلّة"}</span><Money value={(price ?? 0) * wanted} />
          </button>}</>}
  </div>;
  return <Page name="product" restore={restore} scrollKey={store.store.code + "|p|" + id} foot={foot}>
    <div className="sticky">
      <Header title={storeTitle(store.store.display_name)} back={leave} product>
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
        <h1 data-testid="product-name">{arDigits(titleOf(product.name)?.title ?? parts.short)}</h1>
        <div className="split priceTitle">
          <Price test="product-price" value={price} from={chooses} was={before} />
          {parts.size && <span className="sizeLabel">{arDigits(parts.size)}</span>}
          {!!offers[0] && <b className="sale" data-testid="product-offer-badge">{offers[0].label}</b>}
        </div>
        {available && offers.length > 0 && <OfferSavingsMeter amount={progress.saving} numerals="arabic" label="توفيرك مع العرض" reserve testID="product-offer-saving" />}
        {offers.length > 0 && <View style={{ gap: 8 }} testID="product-offers">
          {offers.map((o, i) => <OfferTerms key={o.key} tone={o.tone} lines={0} saving={[o.saving, o.ends_at ? "حتى " + damascusDate(o.ends_at) + "، " + damascusTime(o.ends_at) : o.source === "own" ? "بلا تاريخ انتهاء" : undefined].filter(Boolean).join(" · ") || undefined}
            text={(i === 0 && o === offers[0]) || !o.terms ? o.terms || o.label : o.terms.startsWith(o.label) ? o.terms : o.label + " · " + o.terms}
            icon={<OfferMark icon={o.icon} size={14} color={o.tone === "brand" ? theme.brand : theme.goldInk} />}
            testID={o.source === "own" || o.source === "company" ? "product-offer-" + o.source : "product-deal-" + o.source} />)}
        </View>}
        {available && !!progress.nudge && <OfferNudgeLine text={progress.nudge.text} reached={progress.nudge.reached} icon={icons.icon} doneIcon={icons.doneIcon} testID="product-offer-nudge" />}
        {parts.place && <p className="small" style={{ color: far ? "#913e26" : undefined }}>{far ? "لا يصل إلى " + chosen?.provinceName + " · " : ""}{parts.place}</p>}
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
        {phase === "loading" ? <small role="status" data-testid="product-details-loading">جارٍ تحميل تفاصيل المنتج…</small>
          : phase === "failed" ? <div data-testid="product-details-failed" className="split">تعذّر تحميل التفاصيل<button className="textlink" onClick={retry}>أعد المحاولة</button></div>
          : empty && !ask ? <small>لا تتوفر تفاصيل إضافية لهذا المنتج حالياً.</small>
          : texts.map(([key, title, text]) => text?.trim() && <details key={key} data-testid={"details-" + key}><summary>{title}<I name="down" size={18} /></summary><p>{text}</p></details>)}
        {product.name.trim() !== parts.short && <small data-testid="product-full-name">الاسم الكامل · {arDigits(product.name)}</small>}
      </div>
    </div>
    {!!similar.length && <div data-testid="product-similar">
      <Title title="قد يعجبك أيضاً" open={product.category_id ? () => openList({ cat: product.category_id! }) : undefined} />
      <Grid store={store} marks={marks} actions={actions} cart={cart} entries={similar} />
    </div>}
  </Page>;
}
