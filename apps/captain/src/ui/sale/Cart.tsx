// The cart: first the amount he says to the customer, then what is in it, what the offers bring, and what is for him alone. While its answer
// is on the way, or never came, nothing in it changes.
import React, { useRef, useState } from "react";
import { Image, View, useWindowDimensions, type ImageSourcePropType, type ScrollView } from "react-native";
import {
  Bill, Chip, Facts, Field, L, LeafButton, LeafPage, Note, PANEL, PageTool, PaperPage, Row, RoundButton, Rows, basketBlockedText, basketDroppedText, isBig, leaf, offerQtyLimit, orderOfferBenefit, perOrderLabel, remainingHint, useLeaf, useLetters,
  type BasketTier, type OrderTier,
} from "@naturecare/ui";
import { countAr, PIECES } from "../../domain/arabic";
import { amount, money } from "../../domain/model";
import { cartSavings, privateQtyMax, productOffer, saleBasket, saleLine, saleOrderNext, saleOrderOffer } from "../../domain/offers";
import { cartProblem, cartTotals, type CartLine } from "../../domain/operations";
import { cartNotes, freeWords } from "../../domain/sales";
import { CustomerView } from "./CustomerView";
import { Lead, Mine, OverPage, Pill, UnitRow, Window, pictureOf } from "./parts";
import { Nothing } from "./Gallery";

export type Sending = "idle" | "busy" | "checking" | "lost";
export type CartProps = {
  lines: CartLine[]; tiers: readonly BasketTier[]; orderTiers: readonly OrderTier[]; withProfit: boolean; currency: string; offline: boolean;
  /** Today's prices are being read, could not be, or moved since. */ prices: "ready" | "reading" | "moved" | "failed"; onReload: () => void;
  sending: Sending; refusal: string;
  note: string; setNote: (text: string) => void; giftId: string | null; setGiftId: (id: string | null) => void;
  closeRef: React.MutableRefObject<(() => void) | null>; onClose: () => void;
  onChange: (lines: CartLine[]) => void; onEmpty: () => void; onSubmit: (note: string, gift: string | null) => void; onProfit: () => void; say: (message: string) => void;
};

export function CartPage(props: CartProps) {
  const { lines, tiers, orderTiers, withProfit, currency, offline, prices, onReload, sending, refusal, note, setNote, giftId, setGiftId, closeRef, onClose, onChange, onEmpty, onSubmit, onProfit, say } = props;
  const c = useLeaf(), scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [show, setShow] = useState(false), [mine, setMine] = useState(false), [gifts, setGifts] = useState(false), [gain, setGain] = useState(""), [dropped, setDropped] = useState("");
  const locked = sending !== "idle", busy = sending === "busy" || sending === "checking";
  // The gift is for a sale without offers, and only his choice adds it. A choice the cart no longer reaches is dropped, and said.
  const basket = saleBasket(lines, tiers), choices = basket?.gifts ?? [], gift = giftId ? choices.find((g) => g.product_id === giftId) ?? null : null;
  if (giftId && !gift && !locked) { setGiftId(null); setDropped(basketDroppedText(basket, "him")); }
  const totals = cartTotals(lines, withProfit), notes = cartNotes(lines, withProfit), problem = cartProblem(lines, withProfit), saved = cartSavings(lines);
  const tier = saleOrderOffer(lines, orderTiers, gift?.tier_id ?? null), next = saleOrderNext(lines, orderTiers, gift?.tier_id ?? null), off = tier?.discount ?? 0, total = totals.total - off;
  const pieces = lines.reduce((n, l) => n + l.qty, 0), cash = (n: number) => money(n, currency);
  const update = (id: string, patch: Partial<CartLine>) => onChange(lines.map((l) => (l.product.id === id ? { ...l, ...patch } : l)).filter((l) => l.qty > 0));
  const mend = (id: string, fix: ReturnType<typeof cartNotes>[number]["fix"]) => {
    if ("price" in fix) onChange(lines.map((l) => { if (l.product.id !== id) return l; const { was: _, ...rest } = l; return rest; }));
    else if ("profit" in fix) setGain(id);
    else update(id, { qty: fix.qty });
  };
  const why = offline ? "سلتك محفوظة. سجّلها حين يعود الاتصال" : prices === "reading" ? "نقرأ أسعار اليوم، انتظر لحظة" : prices !== "ready" ? "حدّث الأسعار أولاً" : notes[0]?.title ?? problem ?? "";
  const send = () => {
    if (!locked && why) { scroll.current?.scrollTo({ y: 0, animated: true }); say(why); return; }
    onSubmit(note, gift?.product_id ?? null);
  };
  const discount = tier ? orderOfferBenefit({ kind: tier.tier.kind, value: tier.tier.value, free_delivery: false }, cash) : "";
  const leaveNote = "انتظر نتيجة البيع";

  if (!lines.length) return (
    <OverPage onClose={onClose} closeRef={closeRef} testID="cart-page">
      <PaperPage title="سلة البيع"><Nothing icon="cart" title="السلة فارغة" note="اختر من مخزونك ما يريده الزبون." action={<LeafButton kind="second" label="اختر المنتجات" onPress={() => closeRef.current?.()} />} /></PaperPage>
    </OverPage>
  );
  const focus = lines.find((l) => l.product.id === gain);
  return (
    <OverPage onClose={onClose} closeRef={closeRef} locked={busy} onLocked={() => say(leaveNote)} onLeaf testID="cart-page">
      <LeafPage ground scrollRef={scroll} title="سلة البيع" sub={countAr(pieces, PIECES)}
        tools={[<PageTool key="eye" testID="sale-quote" icon="eye" label="اعرضها للزبون" onPress={() => { if (why && !offline && !locked) say(why); else setShow(true); }} />, !locked && <PageTool key="empty" testID="cart-empty" icon="trash" label="أفرغ السلة" onPress={onEmpty} />].filter(Boolean)}
        lead={<Lead testID="cart-total" label="المبلغ من الزبون" value={total} currency={currency} quick />}
        foot={
          <View testID="cart-footer" style={{ gap: 8 }}>
            {sending === "lost" || sending === "checking" ? <LeafButton testID="cart-check" kind="gold" icon="replyWait" label={sending === "checking" ? "جارٍ التحقق" : "تحقّق من النتيجة"} busy={sending === "checking"} disabled={offline} onPress={send} />
              : <LeafButton testID="cart-submit" icon="check" name={"سجّل البيع بمبلغ " + cash(total)} label={sending === "busy" ? "يُسجَّل البيع" : offline ? "البيع يحتاج اتصالاً" : prices === "reading" ? "نقرأ أسعار اليوم" : "سجّل البيع بمبلغ " + cash(total)}
                busy={sending === "busy"} soft={!!why} hint={why || undefined} onPress={send} />}
          </View>
        }>
        <View style={{ gap: 12 }}>
          {(sending === "lost" || sending === "checking") && <Note testID="cart-lost" alert icon="replyWait" tone="warn" title="النتيجة غير مؤكدة">انقطع الردّ بعد الإرسال. قد تكون العملية سُجّلت، فلا تكررها.</Note>}
          {!!refusal && !locked && <Note testID="cart-refused" alert icon="info" tone="bad" title="لم تُحفظ العملية">{refusal.replace(/[.\s]+$/, "") + ". بياناتك هنا كما هي."}</Note>}
          {!locked && prices === "moved" && <Note testID="cart-moved" icon="info" tone="warn" title="تغيّر المخزون" action={<LeafButton kind="text" size="small" label="حدّث السلة" onPress={onReload} />}>راجع الأسعار والكميات قبل تسجيل البيع.</Note>}
          {!locked && prices === "failed" && !offline && <Note icon="info" tone="bad" title="تعذّر تحديث الأسعار" action={<LeafButton kind="text" size="small" label="أعد المحاولة" onPress={onReload} />}>سلتك كما هي.</Note>}
          {!locked && prices === "ready" && notes.map((n) => (
            <Note key={n.id} testID={"cart-note-" + n.id} alert icon="info" tone="warn" title={n.title} action={<LeafButton kind="text" size="small" label={n.fix.label} onPress={() => mend(n.id, n.fix)} />}>
              {n.from != null ? `${cash(n.from)} صار ${cash(n.to ?? 0)}` : undefined}
            </Note>
          ))}
          {!!dropped && !locked && <Note testID="cart-basket-gift-dropped" icon="gift" tone="warn">{dropped}</Note>}
          <Bill>
            <View style={{ paddingVertical: 6 }}>{lines.map((l) => <Line key={l.product.id} line={l} withProfit={withProfit} currency={currency} locked={locked} onChange={(qty) => update(l.product.id, { qty })} />)}</View>
            {gift && (
              <UnitRow testID="cart-basket-gift" image={pictureOf(gift.image, gift.name)} figure={gift.get_qty} title={gift.name} note="هدية السلة، بلا ثمن" noteColor={c.green}
                end={locked ? undefined : <RoundButton icon="x" quiet label="أزل الهدية" onPress={() => setGiftId(null)} />} />
            )}
            {off > 0 && (
              <View testID="cart-order-discount" accessible accessibilityLabel={`${discount} على السلة: ${cash(off)}`} style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 52, paddingHorizontal: 16 }}>
                <L style={{ flex: 1 }}>{discount} على السلة</L><L weight={700} color={c.green}>{"−" + cash(off)}</L>
              </View>
            )}
          </Bill>
          {!locked && <LeafButton testID="cart-more" kind="text" icon="plus" label="أضف منتجاً آخر" onPress={() => closeRef.current?.()} />}
          {!locked && !gift && choices.length > 0 && <Rows><Row testID="cart-basket-offer" icon="gift" tone="warn" title="اختر هدية للزبون" note="قيمة السلة تستحق هدية واحدة" onPress={() => { setDropped(""); setGifts(true); }} /></Rows>}
          {!locked && !gift && !!basket?.next && !basket.blocked.length && <Hint testID="cart-basket">{choices.length ? `بقي ${cash(basket.next.missing)} لهدية مجانية أكبر` : `بقي ${cash(basket.next.missing)} ليحصل الزبون على هدية`}</Hint>}
          {!locked && !!basket?.blocked.length && <Hint testID="cart-basket-blocked">{basketBlockedText(basket.blocked)}</Hint>}
          {!locked && !!next && <Hint testID="cart-order-next">{`بقي ${cash(next.missing)} لـ${orderOfferBenefit(next, cash)} على السلة`}</Hint>}
          <Mine testID="cart-mine" open={mine} onToggle={() => setMine(!mine)} note={withProfit ? `ما عليك للإدارة، وربحك${totals.profit ? "" : ". لم تضف ربحاً بعد"}` : "ما عليك للإدارة"}
            facts={[{ label: "عليك للإدارة" + (off || saved ? " بعد العرض" : ""), value: cash(totals.owed - off), testID: "cart-owed" }, withProfit && { label: "ربحك", value: cash(totals.profit), testID: "cart-gain" }, saved > 0 && { label: "وفّر الزبون بالعرض", value: cash(saved), testID: "cart-savings" }]}>
            {!withProfit ? <Row icon="edit" title="أضف ربحك إلى السعر" note="تبيع الآن بسعر الإدارة" disabled={locked} onPress={onProfit} />
              : lines.map((l) => <Row key={l.product.id} testID={"cart-gain-" + l.product.id} icon="edit" title={l.product.name} note={l.profit ? `ربحك ${cash(l.profit)} في القطعة` : "بلا ربح، المس لتضيفه"} label={"ربحك لـ " + l.product.name} disabled={locked} onPress={() => setGain(l.product.id)} />)}
          </Mine>
          {!locked && <Field label="ملاحظة، اختياري" name="ملاحظة الطلب" testID="cart-note" placeholder="مثلاً: يستلمها مساءً" value={note} onChangeText={setNote} maxLength={500} />}
        </View>
      </LeafPage>
      {focus && <GainWindow key={focus.product.id} line={focus} currency={currency} onClose={() => setGain("")} onSave={(profit) => { update(focus.product.id, { profit, manual: true }); setGain(""); }} />}
      {gifts && (
        <Window title="اختر هدية للزبون" detail="هدية واحدة بلا ثمن، ولا تغيّر سعره" onClose={() => setGifts(false)} testID="cart-basket-gifts">
          <Rows role="radiogroup">
            {choices.map((g) => <Row key={g.product_id} testID={"cart-basket-gifts-" + g.product_id} image={pictureOf(g.image, g.name)} title={g.name} note={g.get_qty > 1 ? countAr(g.get_qty, PIECES) : "قطعة واحدة"} mark="radio" on={giftId === g.product_id} onPress={() => { setGiftId(g.product_id); setDropped(""); setGifts(false); }} />)}
          </Rows>
        </Window>
      )}
      {show && <CustomerView lines={lines} withProfit={withProfit} currency={currency} gift={gift} discount={off} total={total} onClose={() => setShow(false)} />}
    </OverPage>
  );
}

function Hint({ children, testID }: { children: string; testID?: string }) {
  const c = useLeaf();
  return <L testID={testID} center size={14} color={c.muted} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 8 }}>{children}</L>;
}

/** One product of the cart. Its name keeps the whole width; the amount and the count share the line under it. */
function Line({ line: { product: p, qty, profit }, withProfit, currency, locked, onChange }: { line: CartLine; withProfit: boolean; currency: string; locked: boolean; onChange: (qty: number) => void }) {
  const c = useLeaf(), { width } = useWindowDimensions(), big = isBig(useLetters()), under = !locked && (width <= 376 || (big && width <= 400));
  const sale = saleLine(p, qty, withProfit ? profit : 0), each = sale.unit + (Number.isFinite(sale.profit) ? sale.profit : 0), most = privateQtyMax(p), deal = sale.bundle ? undefined : productOffer(p);
  // The offer's own limit is said when it is what stops him.
  const cap = deal ? offerQtyLimit({ max_order_qty: p.max_order_qty || null, offer: deal.offer }) : null;
  const limit = cap && cap.max < p.available && cap.by !== "product" && qty >= cap.max ? (cap.by === "offer" ? perOrderLabel(cap.max) : remainingHint(cap.max) ?? "") : "";
  const small = [qty > 1 ? `${qty} × ${money(each, "")}` : "", deal?.regular != null ? `بدل ${money((deal.regular + each - sale.unit) * qty, "")}` : ""].filter(Boolean).join("، ");
  const pill = locked ? <L size={16} weight={700} color={c.primary} >{"\u200F×" + qty}</L> : <Pill testID={"cart-count-" + p.id} name={p.name} value={qty} max={most} onAdd={() => onChange(Math.min(qty + 1, most))} onChange={onChange} />;
  return (
    <View testID={"cart-line-" + p.id} style={{ flexDirection: "row-reverse", gap: 12, paddingTop: 7, paddingBottom: 5, paddingHorizontal: 14, minHeight: 80 }}>
      <View style={[{ width: 50, height: 50, overflow: "hidden", backgroundColor: c.tint }, leaf("tile")]}><Image source={pictureOf(p.image, p.name, p.category) as ImageSourcePropType} accessible={false} accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%" }} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <L weight={600} style={{ lineHeight: undefined }}>{p.name}</L>
        <View style={{ flexDirection: under ? "column" : "row-reverse", alignItems: under ? "stretch" : "center", gap: under ? 6 : 12, marginTop: 3, minHeight: 50 }}>
          <View accessible style={under ? undefined : { flex: 1, minWidth: 0 }}>
            <L testID={"cart-amount-" + p.id} size={16} weight={700}>{money(each * qty, "")}</L>
            {!!small && <L size={13} color={c.muted} style={{ lineHeight: undefined }}>{small}</L>}
          </View>
          {under ? <View style={{ flexDirection: "row" }}>{pill}</View> : pill}
        </View>
        {sale.offer && sale.pieces > 0 && <L testID={"cart-free-line-" + p.id} size={14} weight={700} color={c.warn} accessibilityLiveRegion="polite" style={{ marginTop: 4 }}>{freeWords({ kind: sale.offer.kind, pieces: sale.pieces, qty, name: sale.offer.gift_name })}</L>}
        {!!sale.hint && !locked && <L testID={"cart-free-hint-" + p.id} size={13} color={c.warn} style={{ marginTop: 4 }}>{sale.hint}</L>}
        {!!sale.limit && <L testID={"cart-free-limit-" + p.id} size={13} color={c.warn} style={{ marginTop: 2 }}>{sale.limit}</L>}
        {!!limit && <L testID={"cart-offer-limit-" + p.id} size={13} color={c.warn} style={{ marginTop: 2 }}>{limit}</L>}
      </View>
    </View>
  );
}

/** His profit in one piece of a product. The price for the customer follows as he writes. */
function GainWindow({ line, currency, onClose, onSave }: { line: CartLine; currency: string; onClose: () => void; onSave: (profit: number) => void }) {
  const { product: p, qty } = line, c = useLeaf(), close = useRef<(() => void) | null>(null), [text, setText] = useState(line.profit && Number.isFinite(line.profit) ? String(line.profit) : "");
  const unit = saleLine(p, qty, 0).unit, value = text.trim() ? amount(text) : 0, wrong = value === null;
  const part = (percent: number) => Math.floor((unit * percent) / 100);
  const choices = [{ value: 0, label: "بلا ربح" }, { value: part(5), label: "\u20665%\u2069" }, { value: part(10), label: "\u206610%\u2069" }].filter((x, n, all) => all.findIndex((y) => y.value === x.value) === n);
  return (
    <Window title="ربحك في القطعة" detail={p.name} onClose={onClose} closeRef={close} testID="cart-gain-window"
      footer={<LeafButton testID="cart-gain-save" icon="check" label="اعتمد هذا الربح" soft={wrong} onPress={() => { if (value !== null) onSave(value); }} />}>
      <View style={{ gap: 14 }}>
        <Field label="ربحك" name={"ربحك لـ " + p.name} testID={"cart-profit-" + p.id} figures unit={currency} keyboardType="decimal-pad" value={text} onChangeText={setText} error={wrong ? "اكتب رقماً من غير حروف." : undefined} />
        <View accessibilityRole="radiogroup" accessibilityLabel="اختيارات الربح" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 9 }}>
          {choices.map((x) => <Chip key={x.value} role="radio" label={x.label} on={value === x.value} onPress={() => setText(x.value ? String(x.value) : "")} />)}
        </View>
        <View style={{ backgroundColor: c.wash, borderRadius: PANEL, paddingHorizontal: 18, paddingVertical: 9 }}>
          <Facts items={[{ label: "سعر الإدارة", value: money(unit, currency) }, { label: "السعر للزبون", value: money(unit + (value ?? 0), currency), total: true, testID: "cart-gain-price" }]} />
        </View>
      </View>
    </Window>
  );
}
