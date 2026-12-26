import React, { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReduceMotion } from "@naturecare/ui/src/theme";
import { useToast } from "@naturecare/ui/src/Toast";
import { useArea } from "../area";
import { cartCount, maxQty } from "../cart";
import { reaches, type Entry } from "../catalog";
import { arDigits, damascusDate, damascusTime, piecesText } from "../format";
import type { ViewNode } from "../identity";
import { logoArt } from "../logoArt";
import type { MarksApi } from "../marks";
import { cardPrice, optionPrice, pictureOf, productOffers, type OpenStore, type StoreProduct } from "../model";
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
  return <img alt={alt} loading={eager ? "eager" : "lazy"} className={[className, ok && uri !== loaded && "waitingImage"].filter(Boolean).join(" ")} onLoad={() => { if (ok) setLoaded(uri); }} draggable={false} data-testid={ok ? undefined : "picture-placeholder"} src={ok ? uri : wholeMark}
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
  value: number; max: number; set: (qty: number) => void; test: string; remove?: boolean; name: string;
}) {
  const drop = value === 1 && remove;
  return <div className="qty" data-testid={test}>
    <button className="ico" data-testid={test + "-plus"} disabled={value >= max} aria-label={"زيادة كمية " + name} onClick={() => set(value + 1)}><I name="plus" size={19} /></button>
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
  store: OpenStore; entry: Entry; width?: number; qty: number; saved: boolean; actions: CardActions; first?: boolean;
  savedOption?: string; position?: number; single?: "pin" | "promo"; note?: string; openCart?: () => void;
};
const tints = ["#f3f6eb", "#fcf3f0", "#eff6fa", "#fbefec", "#f5f4ed", "#edf3f9", "#fbf3e7", "#f4f3f1"];
export const ProductCard = memo(function ProductCard({ store, entry, width, qty, saved, actions, first, savedOption, position, single, note, openCart }: CardProps) {
  const { product: p, parts } = entry;
  const { id } = p, name = arDigits(parts.short);
  const ref = useRef<HTMLDivElement>(null);
  const option = p.options.find((o) => o.id === savedOption);
  const uri = pictureOf(p, option);
  const reduced = useReduceMotion();
  useLayoutEffect(() => { arrivePicture(id, ref.current, uri, reduced); }, [id, uri, reduced]);
  const open = () => { leavePicture(id, ref.current); actions.open(id); };
  const province = useArea(store.store.code).chosen?.provinceName;
  const far = province && reaches(parts.place, province) === false;
  const toast = useToast();
  const blocked = () => toast.show({ title: "هذا المنتج لا يصل إلى " + province, meaning: "info" });
  const price = cardPrice(store, p);
  const mix = p.options.length > 0;
  const offers = productOffers(store, p);
  const offer = offers[0];
  const available = p.available && price.price != null;
  const controls = <Heart on={saved} name={name} test={"save-" + id} toggle={() => actions.save(id, option?.id)} />;
  const ask = actions.ask && <button className="askProduct" data-testid={"ask-" + id} onClick={() => actions.ask?.(id, option?.id)}
    aria-label={"اسأل عن " + name}><I name="chat" size={19} />اسأل</button>;
  const terms = offers.length > 0 && <span className="offerTerms" data-testid={"terms-" + id}>
    {offers.map((o, index) => <span key={o.key}>
      {(single || index > 0) && <b data-testid={index ? undefined : "offer-of-tile-" + id}>{o.label} · </b>}
      {o.terms || o.label}
      {o.saving && <small>{o.saving}</small>}
      {o.source === "own" && !o.ends_at && <small>بلا تاريخ انتهاء</small>}
      {o.ends_at && <time dateTime={o.ends_at}>حتى {damascusDate(o.ends_at)}، {damascusTime(o.ends_at)}</time>}
    </span>)}
  </span>;
  const action = single && qty && openCart ? <button className="subtle" aria-label="السلة" onClick={openCart}><I name="bag" />{n(qty)}</button>
    : !mix && qty ? <Qty name={name} test={"card-qty-" + id} value={qty} max={available ? maxQty(p) : qty} remove set={(q) => actions.set(id, q)} />
    : !available ? <span className="sold" data-testid={"add-" + id}>نفد</span>
    : <button data-testid={"add-" + id} className={mix ? "add choose" : "add"} style={far ? { background: "#815443" } : undefined}
      aria-label={far ? "لا يصل إلى " + province : mix ? "اختر " + (p.option_name ?? "الخيار") + " من " + name : "أضف " + name + " إلى السلة"}
      onClick={(event) => far ? blocked() : mix ? actions.choose(id) : actions.add(id, event.currentTarget)}>
      {far ? <I name="pin" /> : mix ? (qty ? "اختيار · " + n(qty) : "اختيار") : <><I name="plus" size={18} />أضف</>}</button>;
  const value = <Price value={option && option.available ? optionPrice(store, p, option) : price.price} was={!option ? price.was : option.price} from={!option && mix} />;
  const buttons = <div className={"productButtons" + (!mix && qty ? " counted" : "")}>{action}{ask}</div>;
  if (single) return <div className="wideItem">
    <button className="mainline" role="link" onClick={open} data-testid={(single === "pin" ? "pin-" : "tile-") + id}>
      {single !== "promo" && <Picture uri={uri} />}<span className="grow">{note && <small style={{ display: "block" }}>«{note}»</small>}
        {name} {parts.size && arDigits(parts.size)}<span className="sub">{value}</span>{parts.place && <small>{parts.place}</small>}</span>
    </button><div className="controls">{controls}</div>{terms}{buttons}
  </div>;
  return <article className="card" data-id={id} data-testid={"tile-" + id} style={width ? { width } : undefined}>
    <div className="photoWrap" data-testid={"card-" + id}>
      <div ref={ref} className="photo" style={{ "--tint": tints[(position ?? entry.index) % tints.length], opacity: available ? 1 : 0.6 } as React.CSSProperties}><Picture uri={uri} eager={first} /></div>
      {controls}{offer && <span className="flag" style={{ maxWidth: "calc(100% - 50px)" }} data-testid={"offer-of-tile-" + id}>{offer.label}</span>}
    </div>
    <div className="meta"><bdi>{entry.brand ?? entry.type ?? store.categories.find((c) => c.id === p.category_id)?.name}</bdi>
      <bdi>{parts.size && arDigits(parts.size)}</bdi></div>
    <button role="link" onClick={open} aria-label={p.name} className="productName">{name}</button>
    {option && <small>{option.value}{!option.available && " · نفد"}</small>}
    {parts.place && <small style={{ color: far ? "#913e26" : undefined }}>{far ? "لا يصل إلى " + province : parts.place}</small>}
    <div className={"productfoot" + (qty || mix ? " has" : "")}>{value}{terms}{buttons}</div>
  </article>;
});

export type Shop = { store: OpenStore; cart: CartApi; marks: MarksApi; actions: CardActions };
export function Grid({ entries, store, cart, marks, actions, test, offset = 0 }: Shop & { entries: Entry[]; test?: string; offset?: number }) {
  const counts = useInCart(cart);
  return <div className="grid" data-testid={test}>{entries.map((entry, i) => <ProductCard key={entry.product.id} entry={entry} store={store} qty={counts.get(entry.product.id) ?? 0}
    saved={marks.isSaved.has(entry.product.id)} savedOption={marks.options?.[entry.product.id]} actions={actions} first={i < 2 && offset === 0} position={offset + i} />)}</div>;
}
