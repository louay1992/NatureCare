// «عدّل المنتجات»: quantities and removals keep their saved prices; an added product on a marketer order takes her price and saved profit, or
// waits for her approval. The server re-checks prices, stock and status.
// The page collects the changes (owner, 2 December 2026); the review lists each one before ← after with its own undo, then the reason, and
// only there are they saved. Leaving with changes asks first.
// «أزل الهدية» (owner, 7 December 2026; server 20261207110000) is one more change: every free piece of the order is marked, reviewed and
// undone like the others, and leaves with the save (p_drop_gifts); the paid lines keep their price and the offer's condition no longer binds them.
import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Image, ScrollView, View } from "react-native";
import { Bill, BillTotal, DealLineTag, DiscountTag, Facts, Field, FreeLineTag, Ground, IconTile, L, LeafButton, Note, OfferLineTag, OfferPrice, PageScroll, PaperPage, Quantity, RoundButton, Row, Rows, basketEditNote, changesCount, leaf, perOrderLabel, useLeaf } from "@naturecare/ui";
import { countAr, PIECES, PRODUCTS } from "../domain/arabic";
import { orderPhoto } from "../domain/field-stop";
import { ascii, money } from "../domain/model";
import { addedOfferPrice, editQtyMax, followItems, freeItemNote, isFreeItem, itemFree, itemOffer, productOffer } from "../domain/offers";
import { addedUnitPrice, editChangeList, editLines, editProblem, editSummary, undoEditLine, type EditLine } from "../domain/operations";
import { changeSays } from "../domain/order-windows";
import { HIDDEN } from "../domain/stand";
import type { CatalogProduct, Item, Order, PendingEdit, Stock } from "../domain/types";
import { api } from "../services/api";
import { ListLoading } from "./Loading";
import { UiContext } from "./primitives";
import { Sheet } from "./Sheet";
import { Foot, ReadOnly, SaveButton, useSave, useShut, who } from "./WindowParts";

const MOST = 40;
export function EditItemsForm({ order, currency, readonly, stock, pending, onSave, onWithdraw, onClose }: {
  order: Order; currency: string; readonly: boolean; /** His store, for the pictures of the pieces. */ stock?: Stock[];
  /** What already waits for the marketer's price on this order, and taking it back. */ pending?: PendingEdit; onWithdraw?: (id: string) => Promise<unknown>;
  onSave: (items: { product_id: string; qty: number }[], note: string, dropGifts: boolean) => Promise<void>; onClose: () => void;
}) {
  const c = useLeaf(), save = useSave(), page = useShut(), scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), { prefs } = useContext(UiContext), hidden = prefs.hideBalance, marketer = order.order_source === "marketer_app";
  const [draft, setDraft] = useState<EditLine[]>(() => editLines(order)), [catalog, setCatalog] = useState<CatalogProduct[] | null>(null), [error, setError] = useState(""), [again, setAgain] = useState(0);
  const [looking, setLooking] = useState(false), [query, setQuery] = useState(""), [note, setNote] = useState(""), [dropGifts, setDropGifts] = useState(false), [over, setOver] = useState<"" | "review" | "leave">("");
  // The catalogue for this order loads with the page: a live offer's limits cap «+» on its lines (editQtyMax).
  useEffect(() => {
    if (readonly) return;
    let live = true;
    api.catalog(order.id).then((v) => { if (live) { setCatalog(v); setError(""); } }).catch((e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [order.id, readonly, again]);
  const sold = useMemo(() => editLines(order), [order]), own = useMemo(() => new Map(sold.map((l) => [l.product_id, l.qty])), [sold]), byId = useMemo(() => new Map((catalog || []).map((p) => [p.id, p])), [catalog]);
  const capOf = (id: string) => editQtyMax(byId.get(id), own.get(id) ?? 0);
  const summary = useMemo(() => editSummary(order, draft), [order, draft]), changes = useMemo(() => editChangeList(order, draft, dropGifts), [order, draft, dropGifts]), problem = editProblem(draft);
  // With the gifts removed no offer condition binds the paid lines any more.
  const minOf = (l: EditLine) => (dropGifts ? undefined : l.min);
  // A line sold on an offer keeps its tag (as sold): a discount, or the paid pieces and the product that bring a gift.
  const tags = useMemo(() => {
    const offers = new Map<string, NonNullable<ReturnType<typeof itemOffer>>>(), free = new Map<string, NonNullable<ReturnType<typeof itemFree>>>();
    for (const i of order.order_items) {
      const o = itemOffer(i), f = itemFree(i);
      if (i.product_id && o) offers.set(i.product_id, o);
      if (i.product_id && f && f.role !== "free") free.set(i.product_id, f);
    }
    return { offers, free };
  }, [order]);
  // The free pieces, the reduced pieces of a half-price offer and a bundle's lines are read here and never sent: the server makes them follow the paid quantity.
  const gifts = useMemo(() => order.order_items.filter(isFreeItem), [order]), follow = useMemo(() => followItems(order), [order]);
  const picture = (id?: string | null) => {
    const item = order.order_items.find((i) => i.product_id === id), found = item && orderPhoto(item, stock?.find((row) => row.product_id === id));
    const uri = found && !found.mismatch ? found.uri : byId.get(id ?? "")?.image;
    return uri ? { uri } : undefined;
  };
  const touch = (work: () => void) => { save.clear(); work(); };
  const set = (id: string, qty: number) => touch(() => {
    const cap = capOf(id), next = cap == null ? qty : Math.min(qty, cap);
    setDraft((d) => {
      const back = d.some((l) => l.product_id === id) ? d : undoEditLine(order, d, "line:" + id);
      return next <= 0 ? back.filter((l) => l.product_id !== id) : back.map((l) => (l.product_id === id ? { ...l, qty: Math.max(next, back === d ? 0 : minOf(l) ?? 0) } : l));
    });
  });
  const add = (p: CatalogProduct) => touch(() => {
    setDraft((d) => {
      const line = d.find((l) => l.product_id === p.id), was = sold.find((l) => l.product_id === p.id);
      if (line) return d.map((l) => (l === line ? { ...l, qty: Math.min(l.qty + 1, capOf(p.id) ?? Infinity) } : l));
      return [...d, was ?? { product_id: p.id, name: p.name, qty: 1, unit_price: addedUnitPrice(order, p), existing: false }];
    });
    setLooking(false);
    setQuery("");
  });
  const undo = (key: string) => touch(() => {
    const next = key === "gifts" ? draft : undoEditLine(order, draft, key), drop = key === "gifts" ? false : dropGifts;
    setDraft(next);
    setDropGifts(drop);
    if (!editChangeList(order, next, drop).length) setOver("");
  });
  const q = ascii(query.trim()).toLowerCase(), found = (catalog || []).filter((p) => !q || p.name.toLowerCase().includes(q) || (p.code || "").includes(q)), open = looking || !!q;
  const say = (n: number) => (hidden ? HIDDEN : money(n, "")), full = (n: number) => (hidden ? HIDDEN : money(n, currency));
  const was = Number(order.total), after = summary.recount ? "يحسبه النظام عند الحفظ" : full(summary.total);
  const lines = [...sold.map((l) => draft.find((d) => d.product_id === l.product_id) ?? { ...l, qty: 0 }), ...draft.filter((l) => !own.has(l.product_id))];
  const busy = !!save.run;
  return <>
    <Sheet edge="leaf" title="عدّل المنتجات" testID="edit-page" onClose={onClose} closeRef={page.ref} closeDisabled={busy} holdClose={() => { if (!changes.length) return false; setOver("leave"); return true; }}>
      <PaperPage title="عدّل المنتجات" sub={who(order)} foot={
        <LeafButton testID="edit-review-open" soft={!changes.length || !!problem} disabled={readonly} label={problem ? "ألغِ الطلب إن لم يبق فيه منتج" : changes.length ? `راجع التعديل، ${changesCount(changes.length)}` : "لا تغييرات بعد"} hint={problem ?? undefined}
          onPress={() => { if (changes.length && !problem) setOver("review"); else scroll.current?.scrollTo({ y: 0, animated: true }); }} />
      }>
        <PageScroll ref={scroll} gap={12}>
          {readonly && <ReadOnly>بلا اتصال: تعديل المنتجات ينتظر عودته.</ReadOnly>}
          {marketer && <L size={14} color={c.muted}>أسعار المسوّقة ثابتة. ما تضيفه يُسعَّر بربحها المحفوظ، أو ينتظر موافقتها.</L>}
          {!!pending && <Note icon="hourglass" tone="warn" title="بانتظار تسعير المسوّقة" testID="edit-waiting" action={onWithdraw && <SaveButton save={save} id="withdraw" kind="ivory" icon="undo" label="اسحب طلب التسعير" doneLabel="سُحب" disabled={readonly} act={() => onWithdraw(pending.id)} />}>
            {`${pending.items.map((i) => `${i.name} ×${i.qty}`).join("، ")}. لا تضف منتجاً آخر يحتاج تسعيرها قبل ردها.`}</Note>}
          {!!save.error && !over && <Note icon="info" tone="bad" alert>{save.error}</Note>}
          <Ground style={{ paddingVertical: 6 }}>
            {lines.map((l) => <Line key={l.product_id} line={l} image={picture(l.product_id)} price={l.unit_price == null ? null : say(l.unit_price)} min={minOf(l)} max={capOf(l.product_id)} onQty={(n) => set(l.product_id, n)}
              tag={l.existing && (tags.offers.has(l.product_id) ? <OfferLineTag offer={tags.offers.get(l.product_id)!} /> : tags.free.has(l.product_id) ? <FreeLineTag offer={tags.free.get(l.product_id)!} /> : null)} />)}
            {gifts.length > 0 && <View testID="edit-free-lines">{gifts.map((i) => <Follows key={i.id} item={i} image={picture(i.product_id)} testID={"edit-free-" + i.id} gone={dropGifts} note={dropGifts ? "تُزال عند الحفظ وتعود إلى المخزون" : `هدية، ${itemFree(i)?.kind === "basket" ? "تتبع قيمة السلة" : "تُحسب مع القطع المدفوعة"}`} why={freeItemNote(order, i)} />)}</View>}
            {follow.length > 0 && <View testID="edit-deal-lines">{follow.map((i) => <Follows key={i.id} item={i} image={picture(i.product_id)} testID={"edit-deal-" + i.id} note="تُحسب مع كمية المنتج عند الحفظ" tag={<DealLineTag offer={i.offer} />} />)}</View>}
          </Ground>
          {gifts.length > 0 && <View style={{ gap: 6 }}>
            {dropGifts ? <L size={14} color={c.muted} testID="edit-gifts-note" accessibilityLiveRegion="polite">تُزال كل القطع المجانية عند حفظ التعديل، وتبقى المنتجات المدفوعة بسعرها، ويعود المجاني إلى المخزون.</L>
              : gifts.filter((i) => itemFree(i)?.kind === "basket").slice(0, 1).map((i) => <L key="basket" size={14} color={c.muted} testID="edit-basket-note">{basketEditNote(itemFree(i)?.min_total, (n) => money(n, currency), "him")}</L>)}
            <LeafButton kind="text" icon={dropGifts ? "undo" : "gift"} label={dropGifts ? "أعد الهدية" : "أزل الهدية لأن الزبون لا يريدها"} disabled={readonly} testID="edit-drop-gifts" onPress={() => touch(() => setDropGifts((v) => !v))} />
          </View>}
          <Field testID="edit-add" name="أضف منتجاً" accessibilityLabel="ابحث عن منتج لإضافته" placeholder="أضف منتجاً: ابحث بالاسم" value={query} editable={!readonly} onChangeText={setQuery} onFocus={() => setLooking(true)}
            end={open ? <RoundButton icon="x" quiet box={false} label="أغلق البحث" onPress={() => { setLooking(false); setQuery(""); }} /> : undefined} />
          {open && !readonly && (error ? <Note icon="info" tone="bad" alert action={<LeafButton kind="second" icon="refresh" label="حاول ثانية" onPress={() => { setError(""); setAgain((n) => n + 1); }} />}>{error}</Note>
            : catalog === null ? <ListLoading label="نجهّز المنتجات" count={3} lines={1} />
            : !found.length ? <L color={c.muted}>لا منتج بهذا الاسم. جرّب كلمة أقصر.</L>
            : <Rows label="منتجات تضيفها">{found.slice(0, MOST).map((p) => <Found key={p.id} order={order} product={p} say={(n) => (hidden ? HIDDEN : money(n, currency))} onPress={() => add(p)} />)}
              {found.length > MOST && <L size={14} color={c.muted}>{`و${countAr(found.length - MOST, PRODUCTS)} غيرها. اكتب الاسم لتصل إليه.`}</L>}</Rows>)}
          <Bill facts={[{ label: "الإجمالي قبل", value: say(was) }]} foot={summary.recount ? <L weight={700}>الإجمالي بعد التعديل يحسبه النظام عند الحفظ</L> : <BillTotal label="الإجمالي بعد" value={full(summary.total)} size={19} />} />
          {summary.recount && <L size={14} color={c.muted} testID="edit-order-offer-note">{order.offer && typeof order.offer === "object" ? "على الطلب عرض الإدارة: يبقى ما دامت المنتجات تبلغ حدّه بأسعار اللوحة، ويسقط تحته، ولا يُضاف عرض بالتعديل." : "على الطلب قطع بنصف السعر أو باقة، يعيد النظام حسابها مع الكميات الجديدة."}</L>}
          {summary.pending > 0 && <L size={14} color={c.muted}>{`${summary.pending === 1 ? "منتج واحد ينتظر" : `${countAr(summary.pending, PRODUCTS)} تنتظر`} موافقة المسوّقة على ربحها، ولا يدخل الإجمالي قبل موافقتها.`}</L>}
          {!!problem && <L weight={700} color={c.red}>{problem}</L>}
          {changes.length > 0 && <LeafButton kind="text" icon="undo" label="أعد الطلب كما كان" onPress={() => touch(() => { setDraft(editLines(order)); setDropGifts(false); })} />}
        </PageScroll>
      </PaperPage>
    </Sheet>
    {over === "review" && <Sheet title="راجع التعديل" detail={who(order)} testID="edit-review" holdHeight onClose={() => setOver("")} closeDisabled={busy} footer={
      <View style={{ gap: 8 }}>
        {!!save.error && <Note icon="info" tone="bad" alert><L testID="edit-error">{save.error}</L></Note>}
        <SaveButton save={save} id="save" testID="edit-save" icon="check" label="احفظ التعديل" doneLabel="حُفظ" soft={!changes.length} disabled={readonly || !!problem} act={() => onSave(draft.map((l) => ({ product_id: l.product_id, qty: l.qty })), note, dropGifts)} />
        <LeafButton kind="text" label="ارجع إلى التعديل" disabled={busy} onPress={() => { save.clear(); setOver(""); }} />
      </View>
    }>
      <Ground style={{ paddingVertical: 4 }}>
        {changes.map((x) => <Row key={x.key} title={x.label} note={x.key === "gifts" ? x.before : undefined} end={<View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6 }}><L weight={700}>{changeSays(x)}</L><RoundButton icon="undo" quiet label={"تراجع عن تغيير " + x.label} disabled={busy} onPress={() => undo(x.key)} /></View>} />)}
      </Ground>
      <Facts items={[{ label: "المطلوب", value: summary.recount ? after : hidden ? HIDDEN : `${money(was, "")} ← ${full(summary.total)}`, words: true, total: true }]} />
      {summary.pending > 0 && <Note icon="hourglass" tone="warn">ما ينتظر موافقة المسوّقة لا يدخل المطلوب الآن. يبقى المطلوب الحالي مرجع التسليم حتى قرارها.</Note>}
      <Field label="السبب" optional name="سبب التعديل" placeholder="مثلاً: طلب قطعة أخرى" value={note} maxLength={500} editable={!busy} onChangeText={setNote} />
    </Sheet>}
    {over === "leave" && <Sheet title="لم تحفظ تعديلك" detail={who(order)} testID="edit-leave" onClose={() => setOver("")} footer={
      <Foot>
        {!problem && <LeafButton label="راجع التعديل" onPress={() => setOver("review")} />}
        <LeafButton kind="dangerQuiet" label="اخرج دون حفظ" onPress={() => { setOver(""); page.shut(); }} />
        <LeafButton kind="text" label="ابقَ في التعديل" onPress={() => setOver("")} />
      </Foot>
    }><L>{`${changesCount(changes.length)} لم ${changes.length === 1 ? "يُحفظ" : "تُحفظ"}. الطلب كما هو على الخادم.`}</L></Sheet>}
  </>;
}

/** A sold line: its picture, its name, its price, and how many. At none it stays in its place until the save, one press from coming back. */
function Line({ line, image, price, min, max, tag, onQty }: { line: EditLine; image?: { uri: string }; price: string | null; min?: number; max: number | null; tag?: React.ReactNode; onQty: (qty: number) => void }) {
  const c = useLeaf(), gone = line.qty === 0, bound = min != null && min > 1 && !gone;
  return (
    <View testID={"edit-line-" + line.product_id} style={{ flexDirection: "row-reverse", gap: 13, paddingHorizontal: 14, paddingVertical: 10 }}>
      {image ? <Image source={image} accessibilityIgnoresInvertColors style={[{ width: 48, height: 48, backgroundColor: c.tint, opacity: gone ? 0.45 : 1 }, leaf("tile")]} /> : <IconTile icon="box" bare />}
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <L weight={600} color={gone ? c.muted : undefined} style={gone ? { textDecorationLine: "line-through" } : undefined}>{line.name}</L>
        {tag ? <View style={{ alignItems: "flex-end" }}>{tag}</View> : null}
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          {gone ? <L size={14} color={c.red}>يُزال عند الحفظ</L> : price == null ? <L size={14} color={c.warn}>بانتظار تسعير المسوّقة</L> : <L weight={700}>{price}</L>}
          <Quantity label={line.name} value={line.qty} min={bound ? min : 0} max={max ?? undefined} onChange={onQty} />
        </View>
        {bound && line.qty <= min && <View>
          <L size={13} color={c.muted} testID={"edit-offer-min-" + line.product_id}>{`شرط العرض ${countAr(min, PIECES)} على الأقل. لإزالة العرض أزل المنتج كله أو أزل الهدية.`}</L>
          <LeafButton kind="text" size="small" label="أزل المنتج كله" name={"إزالة " + line.name} onPress={() => onQty(0)} style={{ alignSelf: "flex-end" }} />
        </View>}
        {max != null && line.qty >= max && <L size={13} color={c.warn} testID={"edit-offer-limit-" + line.product_id}>{`حد العرض: ${perOrderLabel(max)}`}</L>}
      </View>
    </View>
  );
}
/** A piece that follows the paid ones: read here, never set. */
function Follows({ item, image, note, why, tag, gone, testID }: { item: Item; image?: { uri: string }; note: string; why?: string; tag?: React.ReactNode; gone?: boolean; testID: string }) {
  const c = useLeaf();
  return <Row testID={testID} image={image} icon={image ? undefined : "gift"} title={item.products?.name || "منتج"} titleColor={gone ? c.muted : undefined} note={[note, why].filter(Boolean).join("، ")} noteColor={gone ? c.red : undefined} end={`×${Number(item.qty)}`}>{tag ? <View style={{ alignItems: "flex-end", marginTop: 6 }}>{tag}</View> : null}</Row>;
}
/** A product he may add, with what it costs on this order and what his store holds of it. */
function Found({ order, product: p, say, onPress }: { order: Order; product: CatalogProduct; say: (n: number) => string; onPress: () => void }) {
  const c = useLeaf(), price = addedUnitPrice(order, p), deal = productOffer(p), on = deal ? addedOfferPrice(order, p) : null, left = p.available > 0 ? `في مستودعك ${p.available}` : "نفد من مستودعك";
  return (
    <Row testID={"add-" + p.id} label={"إضافة " + p.name} image={p.image ? { uri: p.image } : undefined} icon={p.image ? undefined : "box"} title={p.name} chevron={false} onPress={onPress} end={<IconPlus />}
      note={[deal && price != null ? "" : price == null ? "يحتاج موافقة المسوّقة على ربحها" : say(price), left].filter(Boolean).join("، ")}>
      {!!deal && <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 4 }}>
        {on?.unit != null && <OfferPrice size="compact" color={c.text} amount={say(on.unit)} drawKey={`edit:${p.id}:${deal.offer.id}`} regular={on.regular == null ? undefined : money(on.regular, "")} />}
        <DiscountTag offer={deal.offer} size="small" />
      </View>}
      {!!on?.note && <L size={13} color={c.warn}>{on.note}</L>}
    </Row>
  );
}
const IconPlus = () => <IconTile icon="plus" bare />;

/** How many, for the pages that still ask for it by this name. */
export function Stepper({ value, onChange, label, max, min }: { value: number; onChange: (v: number) => void; label: string; max?: number; min?: number }) {
  return <Quantity value={value} onChange={onChange} label={label} max={max} min={min ?? 0} />;
}
