import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Ban, Gift, PencilLine, RotateCcw, Trash2 } from "lucide-react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { randomUUID } from "expo-crypto";
import { ChangesBar, DealLineTag, FreeLine, StateGlyph, basketEditNote, basketGiftImage, readBasketTiers, readOrderOffer, useToast } from "@naturecare/ui";
import { Banner, Button, Card, Chip, Field, Row, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { continuous, font, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { isMovedOn, service, ServerError } from "../api";
import { editedCustomer, orderStatusLabel, type Catalog, type Order } from "../model";
import { SyrianMobileField } from "../SyrianMobileField";
import { getSyrianMobileError } from "../syrianMobile";
import { preservesOriginalPhone } from "../phoneEditing";
import { Stepper } from "../parts";
import { rtlRow, Sheet } from "../storefront/controls";
import { cancelReasons, canChangeOrder, editChanges, editDraft, editPayload, editTotals, followEditLines, freeEditLines, otherReason, undoEdit, type EditDraft } from "../storefront/orderEdit";
import { OrderOfferRows } from "../storefront/OrderOfferParts";
import { ChangeList, LeavePrompt } from "../storefront/DraftSheet";
import { EASE_IN_OUT } from "../../design/motion";
import { productIndex } from "../storefront/options";

// Edit or cancel her own ordinary order while it waits for a captain or is assigned but not yet out for delivery
// (owner batch, 2 December 2026). The server re-checks everything; a stale screen gets the order's real status back.
// A resend after a lost answer reuses the same request id, so an edit or a cancel is never applied twice.

/** One request id per payload: the same data resent after a lost answer keeps its id; changed data gets a new one. */
function useRequestId() {
  const last = useRef<{ key: string; id: string }>(undefined);
  return (payload: unknown) => {
    const key = JSON.stringify(payload);
    if (last.current?.key !== key) last.current = { key, id: randomUUID() };
    return last.current.id;
  };
}

export function OrderChangesCard({ order, catalog, offline, hideAmounts, onChanged }: {
  order: Order; catalog: Catalog; offline: boolean; hideAmounts: boolean; onChanged: () => Promise<void> | void;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState<"edit" | "cancel">();
  if (!canChangeOrder(order)) return null;
  const editable = order.items.every((i) => !!i.product_id);
  return (
    <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} testID="order-changes"><Card>
      <Txt kind="heading" accessibilityRole="header">تعديل الطلب أو إلغاؤه</Txt>
      <Txt kind="small" tone="soft">{order.status === "assigned"
        ? "متاح حتى يبدأ الكابتن التوصيل. يصله إشعار بأي تعديل أو إلغاء."
        : "متاح حتى يبدأ التوصيل. لم يُسند الطلب إلى كابتن بعد."}</Txt>
      {offline && <Txt kind="caption" tone="warning">التعديل والإلغاء يحتاجان اتصالاً بالنظام.</Txt>}
      <View style={styles.actions}>
        <Button small variant="secondary" icon={PencilLine} title="تعديل الطلب" disabled={offline || !editable} onPress={() => setOpen("edit")} style={styles.flex} />
        <Button small variant="danger" icon={Ban} title="إلغاء الطلب" disabled={offline} onPress={() => setOpen("cancel")} style={styles.flex} />
      </View>
      {!editable && <Txt kind="caption" tone="soft">تعذّر قراءة منتجات هذا الطلب للتعديل. حدّثي الطلبات ثم أعيدي المحاولة؛ الإلغاء متاح.</Txt>}
      {open === "edit" && <EditOrderSheet order={order} catalog={catalog} hideAmounts={hideAmounts} close={() => setOpen(undefined)} onChanged={onChanged} />}
      {open === "cancel" && <CancelOrderSheet order={order} close={() => setOpen(undefined)} onChanged={onChanged} />}
    </Card></Animated.View>
  );
}

type Outcome = { kind: "moved"; message: string } | { kind: "error"; message: string; retry: boolean } | undefined;
function outcomeOf(problem: unknown): Outcome {
  if (isMovedOn(problem)) return { kind: "moved", message: (problem as Error).message };
  const retry = problem instanceof ServerError ? !problem.definitive : false;
  return { kind: "error", message: retry ? "تعذّر الاتصال بالنظام ولم يُحفظ شيء بعد. أعيدي المحاولة؛ لن يُطبّق الإجراء مرتين." : (problem as Error).message, retry };
}

function MovedOn({ message, refresh }: { message: string; refresh: () => void }) {
  const styles = useStyles();
  return <Animated.View entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)} style={styles.moved} accessibilityRole="alert" accessibilityLiveRegion="assertive">
    <StateGlyph meaning="problem" size={40} />
    <Txt kind="heading" accessibilityRole="header" style={styles.center}>تغيّر الطلب قبل الحفظ</Txt>
    <Txt tone="soft" style={styles.center}>{message}</Txt>
    <Button title="تحديث الطلب" onPress={refresh} style={styles.stretch} />
  </Animated.View>;
}

/** Why the edited total waits for the server: the tier stays while the basket reaches it, lapses below, and is never added. */
function editOfferNote(order: Order) {
  const offer = readOrderOffer(order).offer;
  // No order offer: the total waits for the reduced pieces and the bundles (8 December 2026).
  if (!offer) return "على الطلب قطع بنصف السعر أو باقة، يعيد النظام حسابها مع الكميات الجديدة؛ لذلك يحسب الإجمالي عند الحفظ.";
  const title = offer.title ?? "عرض السلة";
  return `على الطلب عرض «${title}». يبقى ما دامت المنتجات تبلغ حدّه بأسعار اللوحة، ويسقط تحته، ولا يُضاف عرض بالتعديل؛ لذلك يحسب النظام الإجمالي عند الحفظ.`;
}

/** A total before and after the edit: the new value leads, the previous one stays readable under it. */
function CompareRow({ label, before, after, strong = false, tone }: { label: string; before: string; after: string; strong?: boolean; tone?: "brand" | "success" }) {
  const styles = useStyles();
  // The totals change with every stepper tap: tabular digits keep each amount's width, so the column never jitters.
  if (before === after) return <Row label={label} value={after} strong={strong} tone={tone} numeric />;
  return <View style={styles.compare} accessible accessibilityLabel={`${label}: ${after}، كان ${before}`}>
    <Txt kind={strong ? "heading" : "body"} style={styles.flexShrink}>{label}</Txt>
    <View style={styles.compareValues}>
      <Txt kind={strong ? "heading" : "body"} tone={tone ?? "ink"} numeric style={styles.left}>{after}</Txt>
      <Txt kind="caption" tone="soft" numeric style={[styles.left, styles.before]}>{before}</Txt>
    </View>
  </View>;
}

function EditOrderSheet({ order, catalog, hideAmounts, close, onChanged }: {
  order: Order; catalog: Catalog; hideAmounts: boolean; close: () => void; onChanged: () => Promise<void> | void;
}) {
  const styles = useStyles();
  const color = usePalette();
  const toast = useToast();
  const maxOf = (id: string) => productIndex(catalog).get(id)?.max_order_qty;
  const [draft, setDraft] = useState<EditDraft>(() => editDraft(order, maxOf));
  const [step, setStep] = useState<"edit" | "review">("edit");
  // The draft she tried to close with: any new change answers the question by staying.
  const [leftWith, setLeftWith] = useState<EditDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [fieldError, setFieldError] = useState("");
  const requestId = useRequestId();
  const address = useRef<React.ComponentRef<typeof TextInput>>(null);
  // A saved edit leaves with the sheet's own exit (as from ✕, the scrim or Back), once the sheet is no longer busy: Sheet
  // ignores a close while busy. The parent forgets the sheet in onClose, after the exit.
  const sheet = useRef<(() => void) | null>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => { if (closing && !busy) sheet.current?.(); }, [closing, busy]);
  const changes = useMemo(() => editChanges(order, draft), [order, draft]);
  const before = editTotals(order, editDraft(order));
  const after = editTotals(order, draft);
  const kept = draft.lines.filter((l) => !l.removed).length;
  // Free pieces (phase 5): read-only; the server makes them follow the paid quantity, and only sold lines are sent.
  const freeLines = useMemo(() => freeEditLines(order), [order]);
  // The reduced pieces of a half-price offer and a bundle's lines (8 December 2026): read-only, they follow their product.
  const followLines = useMemo(() => followEditLines(order), [order]);
  // A basket gift's picture, from the catalogue's tiers (the order's lines carry none).
  const tiers = useMemo(() => readBasketTiers(catalog.basket_offers), [catalog.basket_offers]);
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const setLine = (id: string, change: Partial<EditDraft["lines"][number]>) =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.product_id === id ? { ...l, ...change } : l)) }));
  const setCustomer = (key: keyof EditDraft["customer"], value: string) => { setFieldError(""); setDraft((d) => ({ ...d, customer: { ...d.customer, [key]: value } })); };
  function review() {
    setLeftWith(null);
    try { editedCustomer(draft.customer, order.customer_phone); setFieldError(""); setOutcome(undefined); setStep("review"); }
    catch (e) { setFieldError((e as Error).message); }
  }
  const discard = () => { setFieldError(""); setOutcome(undefined); setLeftWith(null); setDraft(editDraft(order, maxOf)); setStep("edit"); };
  // Undoing the last reviewed change leaves nothing to save: back to the edit.
  const undo = (key: string) => {
    const next = undoEdit(order, draft, key);
    setDraft(next);
    setOutcome(undefined);
    if (!editChanges(order, next).length) setStep("edit");
  };
  const leaving = leftWith !== null && leftWith === draft;
  // Back from the review steps back to the edit; «إغلاق», the scrim and Back from the edit ask about unsaved changes.
  const holdClose = (via: "back" | "close") => {
    if (via === "back" && step === "review") { setOutcome(undefined); setLeftWith(null); setStep("edit"); return true; }
    if (!changes.length) return false;
    setLeftWith(draft);
    return true;
  };
  async function save() {
    setBusy(true); setOutcome(undefined);
    try {
      const payload = editPayload(draft);
      const customer = editedCustomer(draft.customer, order.customer_phone);
      await service.editOrder(requestId({ order: order.id, status: order.status, ...payload, customer }), order.id, order.status, payload.items, customer);
      toast.show({ title: `حُفظ تعديل الطلب ${order.order_no}`, message: order.status === "assigned" ? "وصل الكابتن إشعار بالتعديل." : undefined, meaning: "done" });
      setClosing(true);
      void Promise.resolve(onChanged()).catch(() => {});
    } catch (problem) {
      setOutcome(outcomeOf(problem));
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => { setClosing(true); void Promise.resolve(onChanged()).catch(() => {}); };
  return (
    <Sheet title={step === "edit" ? `تعديل الطلب ${order.order_no}` : "مراجعة التعديل"} expanded busy={busy} onClose={close} closeRef={sheet} focusKey={step}
      holdClose={outcome?.kind === "moved" ? undefined : holdClose}
      footer={outcome?.kind === "moved" ? undefined : leaving ? (
      // In the review the totals are already in view, so the way forward is saving; in the edit it is reviewing first.
      <LeavePrompt busy={busy} count={changes.length} applyTitle={step === "review" ? "حفظ التعديل" : "مراجعة التعديل"}
        question={step === "review" ? "حفظها قبل الخروج؟" : "مراجعتها وحفظها قبل الخروج؟"}
        apply={step === "review" ? () => { setLeftWith(null); void save(); } : review} stay={() => setLeftWith(null)} />
    ) : step === "edit" ? <>
      <View style={styles.totals} accessibilityLiveRegion="polite">
        <CompareRow label="المطلوب من الزبون" before={before.total == null ? "—" : money(before.total)}
          after={after.total == null ? "يحسبه النظام عند الحفظ" : money(after.total)} strong />
      </View>
      <ChangesBar count={changes.length} onDiscard={discard} onReview={review}
        idle={<Txt kind="caption" tone="soft" style={styles.center}>غيّري الكميات أو بيانات الزبون، ثم راجعي التعديل قبل حفظه.</Txt>} />
    </> : <>
      {outcome?.kind === "error" && <Banner tone={outcome.retry ? "warning" : "danger"} message={outcome.message} />}
      <Button send title={outcome?.kind === "error" && outcome.retry ? "إعادة المحاولة" : "حفظ التعديل"} loading={busy} onPress={() => void save()} />
      <Button variant="ghost" title="رجوع للتعديل" disabled={busy} onPress={() => { setOutcome(undefined); setStep("edit"); }} />
    </>}>
      {outcome?.kind === "moved" ? <MovedOn message={outcome.message} refresh={refresh} /> : step === "edit" ? <>
        <Txt kind="small" tone="soft">غيّري الكميات أو أزيلي منتجاً بسعره المسجّل، وصحّحي بيانات الزبون. لإضافة منتج جديد أنشئي طلباً آخر.</Txt>
        <Txt kind="heading" accessibilityRole="header">المنتجات</Txt>
        {draft.lines.map((line) => (
          <Animated.View key={line.product_id} layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
            style={[styles.line, line.removed && styles.removed]}>
            <View style={styles.lineHead}>
              <View style={styles.flex}>
                <Txt style={[styles.bold, line.removed && styles.struck]} numberOfLines={2}>{line.name}</Txt>
                <Txt kind="caption" tone="soft">{money(line.unit_price)} للقطعة{line.removed ? " · سيُزال" : ` · ${money(line.unit_price * line.qty)}`}</Txt>
              </View>
              {line.removed
                ? <Pressable accessibilityRole="button" accessibilityLabel={`إعادة ${line.name}`} onPress={() => setLine(line.product_id, { removed: false })}
                  style={({ pressed }) => [styles.icon, { backgroundColor: color.brandSoft }, pressed && styles.pressed]}>
                  <View style={styles.mirror}><RotateCcw size={19} color={color.brand} /></View></Pressable>
                : <Pressable accessibilityRole="button" accessibilityLabel={`إزالة ${line.name}`} accessibilityState={{ disabled: kept <= 1 }} disabled={kept <= 1}
                  onPress={() => setLine(line.product_id, { removed: true })}
                  style={({ pressed }) => [styles.icon, { backgroundColor: pressed ? color.dangerSoft : color.surface, opacity: kept <= 1 ? 0.4 : 1 }]}>
                  <Trash2 size={19} color={color.danger} strokeWidth={1.8} /></Pressable>}
            </View>
            {!line.removed && <Stepper label={`كمية ${line.name}`} value={line.qty} min={line.min} max={line.max} onChange={(qty) => setLine(line.product_id, { qty })} />}
            {!line.removed && line.min > 1 && <Txt kind="caption" tone="soft">لا تنزل الكمية عن شرط العرض ({line.min === 2 ? "قطعتان" : line.min <= 10 ? `${line.min} قطع` : `${line.min} قطعة`} على الأقل). لإزالة العرض أزيلي المنتج كله.</Txt>}
          </Animated.View>
        ))}
        {freeLines.length > 0 && <View style={styles.freeLines} testID="edit-free-lines">
          {freeLines.map((free) => <FreeLine key={free.key} name={free.name} qty={free.qty} note={free.note}
            image={free.offer.kind === "basket" ? basketGiftImage(tiers, { id: free.offer.id, gift_product_id: free.offer.gift_product_id ?? free.product_id ?? "" }) : undefined}
            icon={(ink) => <Gift size={17} color={ink} strokeWidth={2} aria-hidden />} testID={`edit-free-${free.key}`} />)}
          {freeLines.some((free) => free.offer.kind !== "basket") &&
            <Txt kind="caption" tone="soft">القطع المجانية يضيفها النظام ويعيد حسابها مع كمية القطع المدفوعة، ولا تُعدَّل وحدها. لإزالة العرض أزيلي المنتج الذي جلبها.</Txt>}
          {freeLines.filter((free) => free.offer.kind === "basket").slice(0, 1).map((free) =>
            <Txt key="basket" kind="caption" tone="soft" testID="edit-basket-note">{basketEditNote(free.offer.min_total, money)}</Txt>)}
        </View>}
        {followLines.length > 0 && <View style={styles.freeLines} testID="edit-deal-lines">
          {followLines.map((line) => (
            <View key={line.key} style={styles.dealLine} testID={`edit-deal-${line.key}`}>
              <DealLineTag offer={line.offer} />
              <Txt kind="small" style={styles.dealName} numberOfLines={2}>{`${line.name} × ${line.qty}`}</Txt>
            </View>
          ))}
          <Txt kind="caption" tone="soft">القطع بنصف السعر وقطع الباقات يعيد النظام حسابها مع كمية المنتج عند الحفظ، ولا تُعدَّل وحدها.</Txt>
        </View>}
        {kept <= 1 && <Txt kind="caption" tone="soft">يبقى منتج واحد على الأقل. لإزالة كل المنتجات ألغي الطلب.</Txt>}
        <Txt kind="heading" accessibilityRole="header">بيانات الزبون</Txt>
        <Field label="اسم الزبون" value={draft.customer.name} maxLength={120} onChangeText={(v) => setCustomer("name", v)} />
        <SyrianMobileField label="رقم موبايل الزبون" value={draft.customer.phone} originalPhone={order.customer_phone}
          error={fieldError && !preservesOriginalPhone(draft.customer.phone, order.customer_phone) ? getSyrianMobileError(draft.customer.phone) ?? undefined : undefined} onChangeText={(v) => setCustomer("phone", v)}
          returnKeyType="next" onSubmitEditing={() => address.current?.focus()} />
        <Field inputRef={address} label="العنوان التفصيلي" multiline maxLength={1000} value={draft.customer.address} onChangeText={(v) => setCustomer("address", v)} />
        <Field label="ملاحظة للكابتن (اختياري)" multiline maxLength={1000} value={draft.customer.note} onChangeText={(v) => setCustomer("note", v)} />
        {!!fieldError && <Banner tone="danger" message={fieldError} />}
        <Txt kind="caption" tone="soft">المنطقة وأجرة التوصيل ثابتتان. لتغيير المنطقة ألغي الطلب وأنشئي طلباً جديداً.</Txt>
      </> : <>
        <Txt kind="small" tone="soft">{order.status === "assigned" ? "بعد الحفظ يصل الكابتن إشعار بالتعديل." : "بعد الحفظ يظهر التعديل في سجل الطلب."}</Txt>
        <ChangeList changes={changes} undo={undo} busy={busy} />
        {/* The totals glide up with the rows when a change is undone. */}
        <Animated.View layout={LinearTransition.duration(200).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System)} style={styles.summary}>
          <CompareRow label="قيمة المنتجات" before={money(before.items_total)} after={money(after.items_total)} />
          <Row label="أجرة التوصيل" value={money(Number(order.delivery_fee))} />
          {/* The basket tier the order took (stage C2), as it stands before the edit. */}
          <OrderOfferRows source={order} money={money} testID="edit-order-offer-rows" />
          <CompareRow label="ربحك المتوقع" before={money(before.profit)} after={money(after.profit)} tone="success" />
          <CompareRow label="المطلوب من الزبون" before={before.total == null ? "—" : money(before.total)}
            after={after.total == null ? "يحسبه النظام عند الحفظ" : money(after.total)} strong tone="brand" />
          {after.total == null && <Txt kind="caption" tone="soft" testID="edit-order-offer-note">{editOfferNote(order)}</Txt>}
        </Animated.View>
      </>}
    </Sheet>
  );
}

function CancelOrderSheet({ order, close, onChanged }: { order: Order; close: () => void; onChanged: () => Promise<void> | void }) {
  const styles = useStyles();
  const toast = useToast();
  const [choice, setChoice] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const requestId = useRequestId();
  // As the edit sheet: a cancel that went through, «الإبقاء على الطلب» and «تحديث الطلب» leave with the sheet's exit.
  const sheet = useRef<(() => void) | null>(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => { if (closing && !busy) sheet.current?.(); }, [closing, busy]);
  const reason = choice === otherReason ? other.trim() : choice;
  const valid = reason.length >= 3;
  async function cancel() {
    setBusy(true); setOutcome(undefined);
    try {
      await service.cancelOrder(requestId({ order: order.id, status: order.status, reason }), order.id, order.status, reason);
      toast.show({ title: `أُلغي الطلب ${order.order_no}`, message: order.status === "assigned" ? "وصل الكابتن إشعار بالإلغاء." : undefined, meaning: "done" });
      setBusy(false);
      setClosing(true);
      void Promise.resolve(onChanged()).catch(() => {});
    } catch (problem) {
      setBusy(false);
      setOutcome(outcomeOf(problem));
    }
  }
  const refresh = () => { setClosing(true); void Promise.resolve(onChanged()).catch(() => {}); };
  return (
    <Sheet title={`إلغاء الطلب ${order.order_no}`} busy={busy} onClose={close} closeRef={sheet} footer={outcome?.kind === "moved" ? undefined : <>
      {outcome?.kind === "error" && <Banner tone={outcome.retry ? "warning" : "danger"} message={outcome.message} />}
      <Button variant="danger" icon={Ban} title={outcome?.kind === "error" && outcome.retry ? "إعادة محاولة الإلغاء" : `تأكيد إلغاء الطلب ${order.order_no}`}
        disabled={!valid} loading={busy} onPress={() => void cancel()} hint="لا يمكن التراجع عن الإلغاء" />
      <Button variant="ghost" title="الإبقاء على الطلب" disabled={busy} onPress={() => sheet.current?.()} />
    </>}>
      {outcome?.kind === "moved" ? <MovedOn message={outcome.message} refresh={refresh} /> : <>
        <View style={styles.warning}>
          <StateGlyph meaning="attention" size={28} />
          <View style={styles.flex}>
            <Txt style={styles.bold}>{order.customer_name} · {orderStatusLabel(order.status)}</Txt>
            <Txt kind="small" tone="soft">الإلغاء نهائي. لإعادة الطلب لاحقاً أنشئي طلباً جديداً.{order.status === "assigned" ? " يصل الكابتن إشعار بالإلغاء." : ""}</Txt>
          </View>
        </View>
        <Txt kind="heading" accessibilityRole="header">سبب الإلغاء</Txt>
        <View style={styles.reasons} accessibilityRole="radiogroup" accessibilityLabel="سبب الإلغاء">
          {[...cancelReasons, otherReason].map((r) => <Chip key={r} title={r} radio active={choice === r} disabled={busy} onPress={() => { setChoice(r); setOutcome(undefined); }} />)}
        </View>
        {choice === otherReason && <Animated.View entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(140).reduceMotion(ReduceMotion.System)}>
          <Field label="اكتبي السبب" value={other} maxLength={300} multiline onChangeText={setOther} hint="من 3 أحرف على الأقل" />
        </Animated.View>}
      </>}
    </Sheet>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  actions: { ...rtlRow, gap: space.sm },
  freeLines: { gap: space.sm },
  dealLine: { ...rtlRow, alignItems: "center", gap: space.sm },
  dealName: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  flexShrink: { flexShrink: 1 },
  bold: { fontFamily: font.bold },
  center: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  line: { borderWidth: 1, borderColor: color.line, borderRadius: corners.md, ...continuous, padding: space.md, gap: space.sm, backgroundColor: color.surface },
  removed: { backgroundColor: color.surfaceAlt, borderStyle: "dashed" },
  struck: { textDecorationLine: "line-through", color: color.inkSoft },
  lineHead: { ...rtlRow, gap: space.sm, alignItems: "flex-start" },
  icon: { width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  mirror: { transform: [{ scaleX: -1 }] },
  totals: { paddingVertical: 2 },
  before: { color: color.inkSoft, textDecorationLine: "line-through" },
  compare: { ...rtlRow, justifyContent: "space-between", alignItems: "flex-start", gap: space.md },
  compareValues: { alignItems: "flex-start", flexShrink: 1 },
  left: { textAlign: "left" },
  summary: { backgroundColor: color.surfaceAlt, borderRadius: corners.md, ...continuous, padding: space.md, gap: space.xs },
  moved: { alignItems: "center", gap: space.sm, paddingVertical: space.xl },
  warning: { ...rtlRow, gap: space.sm, alignItems: "flex-start", backgroundColor: color.warningSoft, borderRadius: corners.md, ...continuous, padding: space.md },
  reasons: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
}));
