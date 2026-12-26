// Edit an order's products: quantities and removals keep their saved prices; an added product on a marketer order
// takes her price and saved profit, or waits for her approval. The server re-checks prices, stock and status.
// Since 2 December 2026 (owner) the changes collect in the shared «N تغييرات · تجاهل · مراجعة» bar: «مراجعة» lists
// each product before ← after with its own undo, then the reason and «حفظ التعديل». Closing with changes asks first.
// «إزالة الهدية» (owner, 7 December 2026; server 20261207110000) is one more change of the same bar: every free piece of
// the order is marked «تُزال», reviewed and undone like the others, and leaves with the save (p_drop_gifts); the paid
// lines keep their price and the offer's condition no longer binds them.
import React, { useEffect, useMemo, useRef, useState } from "react";
import Reanimated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { EASE_IN_OUT, EASE_OUT } from "./easing";
import { Landing, ChangeRow, ChangesBar, DealLineTag, DiscountTag, FreeLine, FreeLineTag, OfferLineTag, OfferPrice, basketEditNote, changesCount, perOrderLabel } from "@naturecare/ui";
import { duration, ease, native, pressTo } from "@naturecare/ui/src/motion";
import { addedOfferPrice, editQtyMax, followItems, freeItemNote, isFreeItem, itemFree, itemOffer, productOffer } from "../domain/offers";
import { Animated, Image, Pressable, TextInput, View } from "react-native";
import { Button, Icon, Sheet, Text, useMotion, useTheme } from "./primitives";
import { api } from "../services/api";
import { money, ascii } from "../domain/model";
import { addedUnitPrice, editChangeList, editLines, editProblem, editSummary, undoEditLine, type EditLine } from "../domain/operations";
import type { CatalogProduct, Order } from "../domain/types";
import { ListLoading } from "./Loading";
import { useAnimatedValue } from "./animation";

// Fades are opacity only, so they play under reduced motion too; only movement (the rise, the glides) is skipped then.
const fadeIn = { ms: 150, gentle: true } as const;
const fadeOut = FadeOut.duration(150).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const glide = LinearTransition.duration(200).easing(EASE_IN_OUT);

export function EditItemsForm({
  order,
  currency,
  readonly,
  onSave,
  title,
  onClose,
}: {
  order: Order;
  currency: string;
  readonly: boolean;
  onSave: (items: { product_id: string; qty: number }[], note: string, dropGifts: boolean) => Promise<void>;
  title: string;
  onClose: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [draft, setDraft] = useState<EditLine[]>(() => editLines(order)),
    [catalog, setCatalog] = useState<CatalogProduct[] | null>(null),
    [picking, setPicking] = useState(false),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [note, setNote] = useState(""),
    [saving, setSaving] = useState(false),
    [step, setStep] = useState<"edit" | "review">("edit"),
    [dropGifts, setDropGifts] = useState(false),
    [leaving, setLeaving] = useState(false),
    // The server's refusal, in its own words, by the save button (an offer's condition, for one).
    [saveError, setSaveError] = useState("");
  // The catalogue for this order loads with the sheet: a live offer's limits cap «+» on its lines (editQtyMax).
  useEffect(() => {
    if (catalog || readonly) return;
    let live = true;
    api
      .catalog(order.id)
      .then((v) => live && setCatalog(v))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [catalog, order.id, readonly]);
  const own = useMemo(() => new Map(editLines(order).map((l) => [l.product_id, l.qty])), [order]);
  const byId = useMemo(() => new Map((catalog || []).map((p) => [p.id, p])), [catalog]);
  const capOf = (id: string) => editQtyMax(byId.get(id), own.get(id) ?? 0);
  const summary = useMemo(() => editSummary(order, draft), [order, draft]);
  const changes = useMemo(() => editChangeList(order, draft, dropGifts), [order, draft, dropGifts]);
  const discard = () => { setDraft(editLines(order)); setDropGifts(false); setStep("edit"); setLeaving(false); setSaveError(""); };
  const undo = (key: string) => {
    setSaveError("");
    if (key === "gifts") {
      setDropGifts(false);
      if (!editChangeList(order, draft).length) setStep("edit");
      return;
    }
    const next = undoEditLine(order, draft, key);
    setDraft(next);
    if (!editChangeList(order, next, dropGifts).length) setStep("edit");
  };
  // With the gifts removed no offer condition binds the paid lines any more.
  const minOf = (min?: number) => (dropGifts ? undefined : min);
  const problem = editProblem(draft);
  // A line already in the order that was sold on a time-limited discount keeps its offer's tag (as sold).
  const soldOffer = useMemo(() => {
    const byProduct = new Map<string, NonNullable<ReturnType<typeof itemOffer>>>();
    for (const i of order.order_items) { const o = itemOffer(i); if (o && i.product_id) byProduct.set(i.product_id, o); }
    return byProduct;
  }, [order]);
  // Free-piece offers (phase 5): the paid pieces and the product that brings a gift keep their tag; the free pieces are
  // shown read-only under the lines and never sent (the server makes them follow the paid quantity).
  const soldFree = useMemo(() => {
    const byProduct = new Map<string, NonNullable<ReturnType<typeof itemFree>>>();
    for (const i of order.order_items) { const o = itemFree(i); if (o && o.role !== "free" && i.product_id) byProduct.set(i.product_id, o); }
    return byProduct;
  }, [order]);
  const freeItems = useMemo(() => order.order_items.filter(isFreeItem), [order]);
  // The reduced pieces of a half-price offer and a bundle's lines (8 December 2026): read-only, they follow their product.
  const followLines = useMemo(() => followItems(order), [order]);
  const set = (id: string, qty: number) => {
    setLeaving(false);
    setSaveError("");
    const cap = capOf(id);
    const next = cap == null ? qty : Math.min(qty, cap);
    setDraft((d) => (next <= 0 ? d.filter((l) => l.product_id !== id) : d.map((l) => (l.product_id === id ? { ...l, qty: next } : l))));
  };
  const add = (p: CatalogProduct) => {
    setDraft((d) =>
      d.some((l) => l.product_id === p.id)
        ? d.map((l) => (l.product_id === p.id ? { ...l, qty: Math.min(l.qty + 1, capOf(p.id) ?? Infinity) } : l))
        : [...d, { product_id: p.id, name: p.name, qty: 1, unit_price: addedUnitPrice(order, p), existing: false }],
    );
    setPicking(false);
    setQuery("");
  };
  const shown = (catalog || []).filter((p) => {
    const q = ascii(query.trim()).toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || (p.code || "").includes(q);
  });
  const leaveNow = useRef<(() => void) | null>(null);
  const asking = leaving && changes.length > 0;
  const save = () => {
    setSaving(true);
    setSaveError("");
    void onSave(
      draft.map((l) => ({ product_id: l.product_id, qty: l.qty })),
      note,
      dropGifts,
    ).catch((e) => setSaveError((e as Error).message)).finally(() => setSaving(false));
  };
  // The bar, the review's buttons and the leave question sit in the sheet's footer, always in view. The question rises
  // in (220ms) and fades out (150ms); the steps cross-fade (150ms) and the sheet's frame carries the height change.
  const footer = asking ? (
    <Reanimated.View key="leave" exiting={fadeOut}><Landing from="below" ms={220} gentle testID="edit-leave" style={{ gap: 8 }}>
      <Text style={s.muted} accessibilityLiveRegion="polite">{`لم يُحفظ تعديلك بعد (${changesCount(changes.length)}). مراجعته وحفظه قبل الخروج؟`}</Text>
      <Button label="مراجعة التعديل" onPress={() => { setLeaving(false); setStep("review"); }} />
      <Button label="الخروج دون حفظ" outline onPress={() => leaveNow.current?.()} />
      <Pressable accessibilityRole="button" accessibilityLabel="متابعة التعديل" onPress={() => setLeaving(false)}
        style={({ pressed }) => ({ alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ color: colors.primary, fontWeight: "700", textDecorationLine: "underline" }}>متابعة التعديل</Text>
      </Pressable>
    </Landing></Reanimated.View>
  ) : step === "edit" ? (
    <Reanimated.View key="bar" exiting={fadeOut}>
      <ChangesBar count={changes.length} changes={changes} onUndo={undo} disabled={readonly} onDiscard={discard} onReview={() => setStep("review")}
        idle={<Text style={[s.muted, { textAlign: "center" }]}>غيّر الكميات أو أضف منتجاً، ثم راجع التعديل قبل حفظه.</Text>} />
    </Reanimated.View>
  ) : (
    <Reanimated.View key="save" exiting={fadeOut}><Landing {...fadeIn} style={{ gap: 8 }}>
      {!!saveError && <Reanimated.View exiting={fadeOut}><Landing {...fadeIn}>
        <Text style={{ color: colors.red, fontWeight: "700" }} testID="edit-error" accessibilityRole="alert" accessibilityLiveRegion="assertive">{saveError}</Text>
      </Landing></Reanimated.View>}
      <Button label="حفظ التعديل" icon="check" testID="edit-save" disabled={readonly || saving || !!problem || !changes.length} onPress={save} />
      <Button label="رجوع للتعديل" outline disabled={saving} onPress={() => { setSaveError(""); setStep("edit"); }} />
    </Landing></Reanimated.View>
  );
  return (
    <Sheet title={title} onClose={onClose} closeRef={leaveNow} holdHeight={step === "review"} holdClose={() => { if (!changes.length) return false; setLeaving(true); return true; }} footer={footer}>
      {step === "edit" ? (
        <Reanimated.View key="edit" exiting={fadeOut}><Landing {...fadeIn} style={{ gap: 12 }}>
          {draft.map((l) => (
            <View key={l.product_id} style={[s.card, { padding: 12, gap: 8 }]} testID={"edit-line-" + l.product_id}>
              <View style={s.row}>
                <Text style={{ fontWeight: "700", flex: 1 }}>{l.name}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"إزالة " + l.name}
                  onPress={() => set(l.product_id, 0)}
                  style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="x" size={20} color={colors.red} />
                </Pressable>
              </View>
              <View style={s.row}>
                <Stepper value={l.qty} onChange={(q) => set(l.product_id, q)} label={l.name} max={capOf(l.product_id) ?? undefined} min={minOf(l.min)} />
                <Text style={[s.muted, { flex: 1 }]}>
                  {l.unit_price == null ? "بانتظار تسعير المسوّقة" : money(l.unit_price, currency) + " للقطعة"}
                </Text>
              </View>
              {l.existing && soldOffer.has(l.product_id) && <OfferLineTag offer={soldOffer.get(l.product_id)!} style={{ alignSelf: "flex-end" }} />}
              {l.existing && soldFree.has(l.product_id) && <FreeLineTag offer={soldFree.get(l.product_id)!} style={{ alignSelf: "flex-end" }} />}
              {(() => {
                const least = minOf(l.min);
                return least != null && l.qty <= least ? <Text style={{ color: colors.muted, fontSize: 13 }} testID={"edit-offer-min-" + l.product_id}>
                  {`لا تنزل الكمية عن شرط العرض (${least === 2 ? "قطعتان" : least <= 10 ? least + " قطع" : least + " قطعة"} على الأقل)؛ لإزالة العرض أزل المنتج كله أو أزل الهدية.`}
                </Text> : null;
              })()}
              {(() => {
                const cap = capOf(l.product_id);
                return cap != null && l.qty >= cap
                  ? <Text style={{ color: colors.warning, fontSize: 13 }} testID={"edit-offer-limit-" + l.product_id}>{`حد العرض: ${perOrderLabel(cap)}`}</Text> : null;
              })()}
            </View>
          ))}
          {freeItems.length > 0 && (
            <View style={{ gap: 8 }} testID="edit-free-lines">
              {freeItems.map((i) => (
                <FreeLine key={i.id} name={i.products?.name || "منتج"} qty={Number(i.qty)} note={freeItemNote(order, i)} zero={money(0, currency)} testID={"edit-free-" + i.id}
                  removed={dropGifts} icon={(ink) => <Icon name="gift" size={17} color={ink} />} />
              ))}
              {dropGifts ? (
                <Reanimated.View key="gone" exiting={fadeOut}><Landing {...fadeIn}>
                  <Text style={s.muted} testID="edit-gifts-note" accessibilityLiveRegion="polite">
                    تُزال كل القطع المجانية عند حفظ التعديل، وتبقى المنتجات المدفوعة بسعرها، ويعود المجاني إلى المخزون.
                  </Text>
                </Landing></Reanimated.View>
              ) : (
                <Reanimated.View key="kept" exiting={fadeOut}><Landing {...fadeIn} style={{ gap: 8 }}>
                  {freeItems.some((i) => itemFree(i)?.kind !== "basket") &&
                    <Text style={s.muted}>القطع المجانية يعيد النظام حسابها مع كمية القطع المدفوعة عند الحفظ، ولا تُعدَّل وحدها. إزالة المنتج تزيل قطعه المجانية معه.</Text>}
                  {freeItems.filter((i) => itemFree(i)?.kind === "basket").slice(0, 1).map((i) =>
                    <Text key="basket" style={s.muted} testID="edit-basket-note">{basketEditNote(itemFree(i)?.min_total, (n) => money(n, currency), "him")}</Text>)}
                </Landing></Reanimated.View>
              )}
              <Button label={dropGifts ? "إعادة الهدية" : "إزالة الهدية"} icon={dropGifts ? "undo" : "gift"} outline disabled={readonly}
                testID="edit-drop-gifts"
                onPress={() => { setLeaving(false); setSaveError(""); setDropGifts((v) => !v); }} />
            </View>
          )}
          {followLines.length > 0 && (
            <View style={{ gap: 8 }} testID="edit-deal-lines">
              {followLines.map((i) => (
                <View key={i.id} testID={"edit-deal-" + i.id} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
                  <DealLineTag offer={i.offer} />
                  <Text style={{ flex: 1 }} numberOfLines={2}>{`${i.products?.name || "منتج"} × ${Number(i.qty)}`}</Text>
                </View>
              ))}
              <Text style={s.muted}>القطع بنصف السعر وقطع الباقات يعيد النظام حسابها مع كمية المنتج عند الحفظ، ولا تُعدَّل وحدها.</Text>
            </View>
          )}
          {picking ? (
            <View style={{ gap: 8 }}>
              <TextInput
                value={query}
                onChangeText={setQuery}
                autoFocus
                placeholder="ابحث عن منتج"
                placeholderTextColor={colors.muted}
                accessibilityLabel="ابحث عن منتج لإضافته"
                style={s.input}
              />
              {error ? (
                <Text style={{ color: colors.red }}>{error}</Text>
              ) : catalog === null ? (
                <ListLoading label="جارٍ تحميل المنتجات" count={3} lines={1} />
              ) : (
                shown.slice(0, 40).map((p) => {
                  const price = addedUnitPrice(order, p);
                  // A time-limited discount: the price with the regular one struck, the tag, and why her profit waits.
                  const deal = productOffer(p);
                  const offerPrice = deal ? addedOfferPrice(order, p) : null;
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      accessibilityLabel={"إضافة " + p.name}
                      testID={"add-" + p.id}
                      onPress={() => add(p)}
                      style={[s.row, { paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border }]}
                    >
                      {p.image ? (
                        <Image source={{ uri: p.image }} style={{ width: 40, height: 40, borderRadius: 10 }} />
                      ) : (
                        <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: colors.soft }} />
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ fontWeight: "700" }}>{p.name}</Text>
                        {deal && offerPrice?.unit != null ? (
                          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                            <OfferPrice size="compact" color={colors.text} amount={money(offerPrice.unit, currency)} drawKey={`edit:${p.id}:${deal.offer.id}`}
                              regular={offerPrice.regular == null ? undefined : money(offerPrice.regular, "")} />
                            <DiscountTag offer={deal.offer} size="small" />
                          </View>
                        ) : deal ? <DiscountTag offer={deal.offer} size="small" /> : null}
                        <Text style={s.muted}>
                          {deal && price != null ? "" : price == null ? "يحتاج موافقة المسوّقة على ربحها · " : money(price, currency) + " · "}المتاح {p.available}
                        </Text>
                        {!!offerPrice?.note && <Text style={{ color: colors.warning, fontSize: 12 }}>{offerPrice.note}</Text>}
                      </View>
                      <Icon name="plus" size={20} />
                    </Pressable>
                  );
                })
              )}
              <Button label="إغلاق البحث" outline onPress={() => setPicking(false)} />
            </View>
          ) : (
            <Button label="إضافة منتج" icon="plus" outline disabled={readonly} onPress={() => setPicking(true)} testID="edit-add" />
          )}
        </Landing></Reanimated.View>
      ) : (
        // The review keeps the height it opens at (holdHeight), so an undo never shrinks the sheet. The step fades in as one
        // piece; its rows do not add an arrival of their own.
        <Reanimated.View key="review" exiting={fadeOut}><Landing {...fadeIn} testID="edit-review" style={{ gap: 10 }}>
          <Text style={{ fontWeight: "700", fontSize: 16 }} accessibilityRole="header">مراجعة التعديل</Text>
          {changes.map((change, index) => (
            <Reanimated.View key={change.key} exiting={fadeOut} layout={motion ? glide : undefined}>
              <ChangeRow still change={change} index={index} onUndo={undo} disabled={saving} />
            </Reanimated.View>
          ))}
          {/* Everything under the rows glides up with them when one is taken back. */}
          <Reanimated.View layout={motion ? glide : undefined}>
            <TextInput
              value={note}
              onChangeText={setNote}
              maxLength={500}
              placeholder="سبب التعديل (اختياري)"
              placeholderTextColor={colors.muted}
              accessibilityLabel="سبب التعديل"
              style={s.input}
            />
          </Reanimated.View>
        </Landing></Reanimated.View>
      )}
      <Reanimated.View layout={motion ? glide : undefined} style={[s.notice, { gap: 4 }]}>
        <Text style={{ fontWeight: "700" }}>{summary.recount ? "الإجمالي بعد التعديل يحسبه النظام عند الحفظ" : `الإجمالي بعد التعديل ${money(summary.total, currency)}`}</Text>
        {summary.recount && (
          <Text style={s.muted} testID="edit-order-offer-note">
            {order.offer && typeof order.offer === "object"
              ? "على الطلب عرض الإدارة: يبقى ما دامت المنتجات تبلغ حدّه بأسعار اللوحة، ويسقط تحته، ولا يُضاف عرض بالتعديل."
              : "على الطلب قطع بنصف السعر أو باقة، يعيد النظام حسابها مع الكميات الجديدة."}
          </Text>
        )}
        {summary.pending > 0 && (
          <Text style={s.muted}>
            {summary.pending === 1 ? "منتج واحد ينتظر" : summary.pending + " منتجات تنتظر"} موافقة المسوّقة على ربحها، ولن
            يُضاف للإجمالي قبل موافقتها.
          </Text>
        )}
      </Reanimated.View>
      {!!problem && <Reanimated.View layout={motion ? glide : undefined}><Text style={{ color: colors.red }}>{problem}</Text></Reanimated.View>}
    </Sheet>
  );
}

/** `max`: the most this line can take (an offer's limit, the stock); «+» rests there. `min`: the least it may keep (an
 *  offer's condition); «−» rests there, and the line's own remove button takes the whole product out.
 *  Motion, as the kit's CountStepper: a +/- dips to 95% under the finger and comes back with no overshoot (tens of taps
 *  a day), and the figure ticks 7px in the direction of the change (up: from below) over duration.press. With reduced
 *  motion the press state is set at once (pressTo) and the figure changes with no tick. */
export function Stepper({ value, onChange, label, max, min }: { value: number; onChange: (v: number) => void; label: string; max?: number; min?: number }) {
  const { s } = useTheme();
  const motion = useMotion();
  const tick = useAnimatedValue(0);
  const shown = useRef(value);
  useEffect(() => {
    const before = shown.current;
    shown.current = value;
    if (!motion) { tick.setValue(0); return; }
    if (before === value) return;
    // Up: the new figure arrives from below; down: from above.
    tick.setValue(value > before ? 7 : -7);
    const run = Animated.timing(tick, { toValue: 0, duration: duration.press, easing: ease.out, useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [value, motion, tick]);
  const full = max != null && value >= max;
  const least = min != null && value <= min;
  return (
    <View style={[s.row, { gap: 6 }]}>
      <StepperButton icon="plus" label={"زيادة " + label} disabled={full} onPress={() => onChange(value + 1)} />
      <Animated.View style={{ opacity: tick.interpolate({ inputRange: [-7, 0, 7], outputRange: [0.5, 1, 0.5] }), transform: [{ translateY: tick }] }}>
        <Text style={{ fontWeight: "700", minWidth: 28, textAlign: "center", fontVariant: ["tabular-nums"] }} accessibilityLabel={`الكمية ${value}`}>
          {value}
        </Text>
      </Animated.View>
      <StepperButton icon="minus" label={"إنقاص " + label} disabled={least} onPress={() => onChange(value - 1)} />
    </View>
  );
}

/** One +/- of the Stepper: its 44pt round box in colors.soft, dimmed to 40% at its end. The kit's press (pressTo, as
 *  CountStepper's StepButton): in over duration.press, back over duration.feedback, so the release lands a little softer
 *  than the dip. The scale is on the inner view, so the touch area never shrinks. */
function StepperButton({ icon, label, disabled, onPress }: { icon: "plus" | "minus"; label: string; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const press = useAnimatedValue(1);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      onPressIn={() => pressTo(press, 0.95, duration.press, !motion)}
      onPressOut={() => pressTo(press, 1, duration.feedback, !motion)}>
      <Animated.View style={{ minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft,
        opacity: disabled ? 0.4 : 1, transform: [{ scale: press }] }}>
        <Icon name={icon} size={18} />
      </Animated.View>
    </Pressable>
  );
}
