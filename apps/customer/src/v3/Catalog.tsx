import { marked, choicesFor } from "../glass/marks";
import { openCompare, openAlternatives, useCompared } from "../glass/CompareFlow";
import { searchOption } from "../find";
import { Sheet } from "../Sheet";
import { visibleImage } from "./imageLoading";
import { Benefit, OfferBadge } from "./Benefits";
import React, { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReduceMotion } from "@naturecare/ui/src/theme";
import { useToast } from "@naturecare/ui/src/Toast";
import { useArea } from "../area";
import { cartCount, orderLimit } from "../cart";
import { earned, lineOffers } from "../lineOffers";
import { fold, shipsTo, type Entry } from "../catalog";
import { arDigits, piecesText } from "../format";
import type { ViewNode } from "../identity";
import { logoArt } from "../logoArt";
import type { MarksApi } from "../marks";
import { cardPrice, optionPrice, pictureOf, type OpenStore, type StoreProduct } from "../model";
import { useLandedCount, usePetal } from "../Petal";
import type { CardActions } from "../ProductCard";
import { arrivePicture, leavePicture } from "../sharedPicture";
import type { CartApi } from "../useCart";
import { useInCart } from "../useShelfActions";
import { I } from "./I";

export const n = (value: number) => arDigits(value.toLocaleString("en-US").replace(/,/g, "٬"));
// The product fallback must remain available offline, independent of the catalog and image server.
const wholeMark = typeof logoArt.mark === "object" && "uri" in logoArt.mark ? logoArt.mark.uri : undefined;
export function Picture({ uri, alt = "", eager = false, className }: { uri?: string; alt?: string; eager?: boolean; className?: string }) {
  const [failed, setFailed] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  const ok = uri && uri !== failed;
  useEffect(() => {
    if (!failed) return;
    const retry = () => setFailed(undefined);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [failed]);
  return <img ref={visibleImage} alt={alt} loading={eager ? "eager" : "lazy"} className={[className, ok && uri !== loaded && "waitingImage"].filter(Boolean).join(" ")} onLoad={() => { if (ok) setLoaded(uri); }} draggable={false} data-testid={ok ? undefined : "picture-placeholder"} src={ok ? uri : wholeMark}
    decoding="async" onError={() => { if (ok) setFailed(uri); }} style={ok ? undefined : { objectFit: "contain", padding: "20%" }} />;
}
export function Money({ value }: { value: number }) {
  return <span className="money"><bdi>{n(value)}</bdi> <small>ل.س</small></span>;
}
export function Price({ value, was, from, test }: { value: number | null; was?: number | null; from?: boolean; test?: string }) {
  return <span data-testid={test} className="price">{value == null ? <small>غير متاح الآن</small> :
    <>{from && <small>من</small>}<Money value={value} />{was != null && was > value && <s>{n(was)}</s>}</>}</span>;
}
export function Qty({ value, max, set, test, remove = false, name }: {
  value: number; max: number; set: (qty: number, from?: unknown) => void; test: string; remove?: boolean; name: string;
}) {
  const drop = value === 1 && remove;
  return <div className="qty" data-testid={test}>
    <button className="ico" data-testid={test + "-plus"} disabled={value >= max} aria-label={"زيادة كمية " + name} onClick={event => set(value + 1,event.currentTarget)}><I name="plus" size={19} /></button>
    <b data-testid={test + "-value"} aria-live="polite">{n(value)}</b>
    <button className="ico" data-testid={test + "-minus"} disabled={value === 1 && !remove} aria-label={(drop ? "إزالة " : "إنقاص كمية ") + name} onClick={() => set(value - 1)}><I name={drop ? "remove" : "minus"} size={18} /></button>
  </div>;
}
export function CartIcon({ cart, open, product }: { cart?: CartApi; open?: () => void; product?: boolean }) {
  const { bag } = usePetal();
  const button = useRef<HTMLButtonElement>(null);
  const count = useLandedCount(cart ? cartCount(cart.cart) : 0);
  useEffect(() => open ? bag(button as unknown as React.RefObject<ViewNode | null>) : undefined, [bag, open]);
  return open ? <button ref={button} className="ico light" data-testid={product ? "product-cart" : "list-cart"} aria-label={count ? "السلة، " + piecesText(count) : "السلة"} onClick={open}>
    <I name="bag" size={23} />{!!count && <i className="badge" data-testid={product ? "product-cart-count" : "list-cart-count"}>{n(count)}</i>}
  </button> : null;
}
export function Heart({ on, toggle, name, test }: { on: boolean; toggle: () => void; name: string; test: string }) {
  return <button aria-pressed={on} aria-label={(on ? "أزل من المفضلة " : "احفظ ") + name} className={"ico fav" + (on ? " on" : "")} data-testid={test} onClick={toggle}>
    <I name="heart" size={20} /></button>;
}
export function Variants({ store, product, selected, pick, sheet }: {
  store: OpenStore; product: StoreProduct; selected?: string; pick: (id: string) => void; sheet?: boolean;
}) {
  return <div className="variant"><h3>{product.option_name ?? "الخيار"}</h3>
    <div className="pills" role="radiogroup" aria-label={product.option_name ?? "الخيار"}>{product.options.map((o) => {
      const current = o.id === selected, off = !o.available || optionPrice(store, product, o) == null;
      return <button key={o.id} role="radio" aria-checked={current} disabled={off} onClick={() => pick(o.id)} data-testid={(sheet ? "choose-" : "option-") + o.id}
        className={"choice" + (current ? " chosen" : "")}>
        <Picture uri={pictureOf(product, o)} />{o.value}{off ? " · نفد" : ""}{current && <I name="tick" size={16} />}
      </button>;
    })}</div></div>;
}
type CardProps = {
  store: OpenStore; entry: Entry; width?: number; qty: number; saved: boolean; actions: CardActions;
  savedOption?: string; optionQty?: number; position?: number; single?: "pin" | "promo"; note?: string; openCart?: () => void;
};
// Approved Glass 5 display copy only. The catalog and the accessible link retain the full product name.
// Match complete names, never a product index or the first words of a different formula.
const captions = new Map<string,string>([
  ["إيسنس سيليماكس للتحكم بالدهون واللمعان بالنياسيناميد", "إيسنس سيليماكس"],
  ["امبول سنتيلا آسياتيكا المركز بنسبة 100%", "أمبول سنتيلا المركّز"],
  ["أمبول سنتيلا الوردي", "أمبول الملح الوردي"],
  ["ستيك واقي شمس بالسنتيلا", "ستيك الحماية من الشمس"],
  ["شامبو صبغة الشعر", "شامبو الصبغة ديكسي"],
  ["كريم هارت ليف لترميم البشرة", "كريم أنوا المرمّم"],
  ["امبول السانتيلا و احماض الهيلورنيك اسيد", "أمبول الهيالورونيك"],
  ["باقة الكولاجين الفاخرة", "باقة الكولاجين"],
  ["سيروم بيرتش للترطيب المكثّف", "سيروم بيرتش للترطيب"],
  ["زيت MIELLE", "زيت ميال للشعر"],
  ["جوارب الجل القطنية للعناية المتقدمة بالقدمين (جودة عالية)", "جوارب الجل للقدمين"],
  ["باودر إخفاء الشيب وتعبئة فراغات الشعر والحاجب", "باودر تغطية الجذور"],
  ["غسول الوجه الرغوي اليومي بجذر عرق السوس", "غسول روز بيري"],
  ["زوتريم بلاس ظروف", "زوتريم بلاس"],
  ["تونر حمض الجليكوليك اورديناري", "تونر حمض الجليكوليك"],
].map(([full,short]) => [fold(full),short] as const));
export const displayCaption = (short: string) => captions.get(fold(short));
const tints = ["#f3f6eb", "#fcf3f0", "#eff6fa", "#fbefec", "#f5f4ed", "#edf3f9", "#fbf3e7", "#f4f3f1"];
export const ProductCard = memo(function ProductCard({ store, entry, width, qty, saved, actions, savedOption, optionQty, position, single, note, openCart }: CardProps) {
  const { product: p, parts } = entry;
  const { id } = p, name = arDigits(displayCaption(parts.short) ?? parts.short);
  const brand = entry.brand ?? entry.type ?? store.categories.find(c => c.id === p.category_id)?.name;
  const size = parts.size && arDigits(parts.size);
  const compared = useCompared(store.store.code,id,savedOption);
  const [discovered, setDiscovered] = useState(false);
  const hint = position === 0 && !discovered && !compared;
  const control = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const transfer = useRef(false);
  useLayoutEffect(() => {
    if(!transfer.current) return;
    transfer.current=false;
    const el=control.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    if(el && (document.activeElement===document.body || control.current?.contains(document.activeElement)))el.focus({preventScroll:true});
  },[qty]);
  const ref = useRef<HTMLDivElement>(null);
  const option = p.options.find((o) => o.id === savedOption);
  const uri = pictureOf(p, option);
  const reduced = useReduceMotion();
  useLayoutEffect(() => { arrivePicture(id, ref.current, uri, reduced); }, [id, uri, reduced]);
  const open = () => { leavePicture(id, ref.current); actions.open(id,option?.id); };
  const area = useArea(store.store.code);
  const province = area.chosen?.provinceName;
  const far = province && !shipsTo(p, province);
  const toast = useToast();
  const blocked = () => toast.show({ title: "هذا المنتج لا يصل إلى " + province, meaning: "info" });
  const price = cardPrice(store, p);
  const mix = p.options.length > 0;
  const amount = option ? optionPrice(store,p,option) : price.price;
  const available = amount != null && (option ? orderLimit(p,option.id)>0 :
    mix ? p.options.some(o => orderLimit(p,o.id)>0) : orderLimit(p)>0);
  const units = mix ? option ? optionQty ?? 0 : 0 : qty;
  const offers = available ? lineOffers(store,p,option?.id,area.now?.fulfillment === "shipping")
    .filter(o => !o.nudge || o.deferred || (!option && mix
      ? p.options.some(choice => earned({...o,limit:orderLimit(p,choice.id)},0).possible)
      : earned(o,0).possible)) : [];
  const offer = offers[0];
  const controls = <Heart on={saved} name={name} test={"save-" + id} toggle={() => actions.save(id, option?.id)} />;
  const ask = actions.ask && <button className="askProduct" data-testid={"ask-" + id} onClick={() => actions.ask?.(id, option?.id)}
    aria-label={"اسأل عن " + name}><I name="chat" size={19} />اسأل</button>;
  const terms = offers.length > 0 && <span className="offerTerms" data-testid={"terms-" + id}>
    {offers.map((o,index)=><Benefit key={o.key} o={o} p={p} qty={units} compact={!single} test={single&&!index?"offer-of-tile-"+id:undefined}/>)}
  </span>;
  const action = single && qty && openCart ? <button className="subtle" aria-label="السلة" onClick={openCart}><I name="bag" />{n(qty)}</button>
    : !mix && qty ? <Qty name={name} test={"card-qty-" + id} value={qty} max={available ? orderLimit(p,option?.id) : qty} remove set={(q,from) => { transfer.current=q===0 && !!control.current?.contains(document.activeElement); actions.set(id,q,from); }} />
    : !available ? <button className="sold" onClick={open} aria-label={"خيارات توفّر " + name} title="خيارات التوفّر">
      <span data-testid={"add-" + id}>نفد</span></button>
    : <button data-testid={"add-" + id} className={mix ? "add choose" : "add"} style={far ? { background: "#815443" } : undefined}
      aria-label={far ? "لا يصل إلى " + province : mix ? "اختر " + (p.option_name ?? "الخيار") + " من " + name : "أضف " + name + " إلى السلة"}
      onClick={(event) => {
        if(far)return blocked();
        if(mix)return option?open():actions.choose(id);
        transfer.current=event.detail===0;
        actions.add(id,event.currentTarget);
      }}>
      {far ? <I name="pin" /> : mix ? single ? "اختيار" : <I name="down" size={19}/> :
        <><I name="plus" size={18} />{single && "أضف"}</>}</button>;
  const value = <Price value={amount} was={!option ? price.was : option.price} from={!option && mix} />;
  const buttons = <div ref={control} className={"productButtons" + (!mix && qty ? " counted" : "")}>{action}{single && ask}</div>;
  if (single) return <div className="wideItem">
    <button className="mainline" role="link" onClick={open} data-testid={(single === "pin" ? "pin-" : "tile-") + id}>
      {single !== "promo" && <Picture uri={uri} />}<span className="grow">{note && <small style={{ display: "block" }}>«{note}»</small>}
        <b>{name}</b><small className="cardMaker"><bdi>{brand}</bdi>{size && <bdi>{size}</bdi>}</small><span className="sub">{value}</span>{parts.place && <small>{parts.place}</small>}</span>
    </button><div className="controls">{controls}</div>{terms}{buttons}
  </div>;
  return <article className="card glass-card" data-id={id} data-testid={"tile-" + id} style={width ? { width } : undefined}>
    <div className="photoWrap" data-testid={"card-" + id}>
      <div ref={ref} className="photo" style={{ "--tint": tints[(position ?? entry.index) % tints.length], opacity: available ? 1 : 0.6 } as React.CSSProperties}><Picture uri={uri} /></div>
      <button className="glass-photo-link" onClick={open} aria-label={"تفاصيل "+name} tabIndex={-1} />
      <button className={"glass-more"+(compared ? " active":"")} type="button" title={compared ? "في المقارنة" : "قارن أو اسأل عن المنتج"}
        onClick={()=>{setDiscovered(true);setMore(true)}} aria-haspopup="dialog" aria-label={"خيارات "+name+"، قارن أو اسأل"} data-testid={"options-"+id}>
        <span className={hint ? "cardCompare" : undefined}>{compared ? <I name="compare" size={19}/> : <svg width="21" height="15" viewBox="0 0 22 14" fill="currentColor" aria-hidden="true">{[4,11,18].map(x => <circle key={x} cx={x} cy="7" r="1.9"/>)}</svg>}{hint && "قارن"}</span>
      </button>
      {more && <Sheet open close={()=>setMore(false)} title={name} testID="card-actions">
        <div dir="rtl" className="v3"><div className="glass-actions">
          {actions.ask&&<button data-testid={"ask-"+id} onClick={()=>{setMore(false);actions.ask?.(id,option?.id)}}><I name="chat"/>اسأل عن المنتج</button>}
          <button onClick={()=>{setMore(false);openCompare(store.store.code,id,option?.id)}}><I name="compare"/>قارن في سلّتي</button>
          <button onClick={()=>{setMore(false);openAlternatives(store.store.code,id,option?.id)}}><I name="leaf"/>البدائل والتوفّر</button>
          <button onClick={()=>{setMore(false);open()}}><I name="grid"/>تفاصيل المنتج</button>
        </div></div></Sheet>}
      {controls}{offer && <OfferBadge offer={offer} test={"offer-of-tile-"+id}/>}
    </div>
    <button role="link" onClick={open} aria-label={p.name + (option ? " · " + option.value : "")}
      title={p.name} className="productName">{name}</button>
    <div className="meta"><bdi>{brand}</bdi>{size && <bdi>{size}</bdi>}</div>
    {mix && <small>{option?.value || (p.option_name ? "اختر " + p.option_name : "اختر الخيار")}
      {(option ? units : qty)>0 && " · بالسلّة " + n(option ? units : qty)}</small>}
    <span className="glass-status" role="status" aria-live="polite" aria-atomic="true">{name} {option?.value} · {n(option ? units : qty)}</span>
    <div className={"productfoot" + (qty && !mix ? " has" : "")}>{value}{terms}{buttons}</div>
  </article>;
});

export type Shop = { store: OpenStore; cart: CartApi; marks: MarksApi; actions: CardActions };
export function Grid({ entries, store, cart, marks, actions, test, offset = 0, query="",favorites }: Shop & { entries: Entry[]; test?: string; offset?: number;query?:string;favorites?:boolean }) {
  const counts = useInCart(cart);
  return <div className="grid" data-testid={test}>{entries.flatMap((entry,i)=>{
    const {id}=entry.product, hinted=searchOption(entry,query);
    const selected=choicesFor(marks,id).filter(k=>entry.product.options.some(o=>o.id===k));
    const options=favorites && selected.length ? selected.filter(k=>!hinted||hinted===k) : [hinted??selected[0]];
    return options.map(option=><ProductCard key={id+":"+(option??"")} entry={entry} store={store} qty={counts.get(id) ?? 0}
      saved={marked(marks,id,option)} savedOption={option}
      optionQty={option ? cart.cart.lines.find(l => l.product_id===id && l.option_id===option)?.qty : undefined} actions={actions} position={offset+i}/>);
  })}</div>;
}
