// Confirming her order (phase 3; A01, A02, A05, A11–A13, A15, A24): where it goes (street, door or shipping, per area),
// who receives it and on which phones, and the price the server quotes for exactly this cart, line by line with the
// delivery split out. The confirm button names the amount and sits within thumb reach above the keyboard. A price that
// changed since the quote is shown before and after and needs a new yes; an attempt keeps its key until it gives an order,
// so a lost reply or a second tap never makes two. In a preview, every word says the order is a test.
// From «أعد الطلب» (`reorder`), it confirms that order's lines (not the cart) with the quote the comparison showed, its
// recipient and address filled from the old order; the same request is not priced again until she changes it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowRight, MapPin, TriangleAlert } from "lucide-react-native";
import { KeyboardRoom } from "@naturecare/ui/src/KeyboardRoom";
import { OfferSavingsMeter } from "@naturecare/ui/src/OfferPitch";
import { OfferPrice } from "@naturecare/ui/src/OfferPrice";
import { PlacePicker } from "@naturecare/ui/src/PlacePicker";
import { Segmented } from "@naturecare/ui/src/Segmented";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StateGlyph, glyphDraw } from "@naturecare/ui/src/StateGlyph";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { AccountError, newKey, quoteOrder, readPlaces, submitOrder, type Places, type QuoteReply, type SubmitReply } from "../account";
import { cartCount } from "../cart";
import { attemptFor, checkContact, contactPayload, deliveryOptions, differences, quoteKey, quoteSaving, reasonThen, serverItems, type Attempt, type ContactErrors,
  type ContactForm, type QuoteAnswer, type ServerItem } from "../checkout";
import { testOrders } from "../config";
import { Field } from "../form";
import { arDigits, money, piecesText } from "../format";
import type { OpenStore } from "../model";
import type { AccountApi } from "../useAccount";
import type { CartApi } from "../useCart";
import { Column, IconButton, PrimaryButton, Press, T, rtlRow } from "../ui";
import { THRESHOLD_EXCLUDED, thresholdNextText } from "../threshold";
import { RETURN_POLICY } from "../orders";
import { draftForm, type ReorderDraft } from "../reorder";
import { forgetDraft, keepPlaced } from "../useReorder";

type Ok = Extract<QuoteReply, { status: "ok" }>;
type Changed = Extract<SubmitReply, { status: "changed" }>;

const emptyForm = (name = "", phone = ""): ContactForm => ({ name, phone, contactPhone: "", backupPhone: "", address: "", note: "",
  door: { street: "", building: "", floor: "", apartment: "", landmark: "" } });

// The kit's place picker speaks to a woman (the marketer); the store speaks to its customer as a man.
export const placeWords = {
  chooseProvince: "اختر المحافظة", chooseArea: "اختر المنطقة", search: "ابحث عن منطقة أو محافظة",
  searchIn: (name: string) => name.length > 20 ? "ابحث في مناطق هذه المحافظة" : `ابحث في مناطق ${name}`,
  noAreasBody: "أعد المحاولة لاحقاً،\nأو تواصل مع الدعم.", moreLetters: "اكتب حروفاً أكثر لعرض البقية.",
  tryAnother: "جرّب اسماً آخر.", tryAnotherOrBrowse: "جرّب اسماً آخر أو تصفّح المحافظات.",
};

export function CheckoutScreen({ store, cart, account, back, openCart, openSignIn, goToStore, openOrder, reorder, toCart, leave }: {
  store: OpenStore; cart: CartApi; account: AccountApi; back: () => void; openCart: () => void; openSignIn: () => void; goToStore: (code: string) => void;
  /** «تابع طلبك»: from «وصل طلبك» into the order itself. */
  openOrder: (id: string) => void;
  /** «أعد الطلب»: the order she confirms again, and what its comparison kept (null: nothing kept on this device). */
  reorder?: { order: string; draft: ReorderDraft | null };
  /** A reorder's lines into her cart, to change them there (a line short in her area). */
  toCart?: (items: ServerItem[]) => void;
  /** «العودة إلى المعرض» once the order is in (the store, in place of this page); `back` otherwise. */
  leave?: () => void;
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const code = store.store.code;
  const state = account.state;
  const session = state.phase === "ready" ? state.session : null;
  const [places, setPlaces] = useState<Places | null>(null);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const fixed = reorder?.draft ?? null;
  const [province, setProvince] = useState(fixed?.province ?? "");
  const [area, setArea] = useState(fixed?.area ?? "");
  const [door, setDoor] = useState(!!fixed?.door);
  const [form, setForm] = useState<ContactForm>(() => (fixed ? draftForm(fixed) : emptyForm()));
  const [errors, setErrors] = useState<ContactErrors>({});
  // The quote of one request (cart, area, delivery): a different request has none until the server answers it. A
  // reorder starts with the quote its comparison showed, for exactly the request it answered.
  const [priced, setPriced] = useState<{ key: string; reply: QuoteReply | null; error: string | null } | null>(() => (fixed
    ? { key: quoteKey(fixed.province, fixed.area, fixed.items, !!fixed.door, draftForm(fixed).door), reply: fixed.quote, error: null } : null));
  const [changedFor, setChanged] = useState<{ key: string; reply: Changed } | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: "danger" | "info"; text: string } | null>(null);
  const [placed, setPlaced] = useState<Extract<SubmitReply, { status: "ok" }> | null>(null);
  // What her offers saved her, from the quote she confirmed, for the order-placed screen.
  const [saved, setSaved] = useState(0);
  // The sticky bar grows with a notice; the form scrolls clear of it.
  const [bar, setBar] = useState(140);
  const attempt = useRef<Attempt | null>(null);
  const linked = session?.relation === "linked" && session.link?.status === "open";

  // Her name and phone fill the recipient once her account is read; she may change them for someone else.
  const [prefilled, setPrefilled] = useState(false);
  if (session && !prefilled) { setPrefilled(true); setForm((f) => (f.name || f.phone ? f : emptyForm(session.me.name, session.me.phone))); }
  useEffect(() => {
    if (!linked) return;
    readPlaces(code).then(setPlaces).catch((e) => setPlacesError(e instanceof Error ? e.message : String(e)));
  }, [linked, code]);

  const areaInfo = useMemo(() => places?.provinces.flatMap((p) => p.areas).find((a) => a.id === area) ?? null, [places, area]);
  const shipping = areaInfo?.fulfillment === "shipping";
  const doorOn = door && !!areaInfo?.door;
  const doorReady = !doorOn || (form.door.street.trim().length >= 3 && !!form.door.building.trim() && !!form.door.floor.trim());
  const items = useMemo(() => fixed ? fixed.items : serverItems(cart.cart, cart.soldOut, false), [fixed, cart.cart, cart.soldOut]);

  // A quote for exactly this cart, area and delivery: again whenever one of them changes (not when a name is typed).
  const eligible = linked && !!area && !!province && items.length > 0 && !!areaInfo?.served && doorReady;
  const request = eligible ? quoteKey(province, area, items, doorOn, form.door) : "";
  const current = priced && priced.key === request ? priced : null;
  const quote = current?.reply ?? null;
  const quoteError = current?.error ?? null;
  const quoting = eligible && !current;
  const changed = changedFor && changedFor.key === request ? changedFor.reply : null;
  // While a new quote is on its way, the invoice she was reading stays in place, dimmed (Summary), so her eye keeps its
  // place and the total settles when the answer lands. It is only shown: `ok` and the confirm button read `quote`.
  const shownQuote = quote ?? (quoting && priced?.reply?.status === "ok" ? priced.reply : null);
  useEffect(() => {
    if (!request) return;
    let alive = true;
    const timer = setTimeout(() => {
      quoteOrder(code, province, area, items, deliveryOptions(doorOn, form))
        .then((reply) => { if (alive) setPriced({ key: request, reply, error: null }); })
        .catch((e) => { if (alive) setPriced({ key: request, reply: null, error: e instanceof Error ? e.message : String(e) }); });
    }, 350);
    return () => { alive = false; clearTimeout(timer); };
    // The request key stands for everything the quote reads (the door address of the form included).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const ok: Ok | null = quote?.status === "ok" ? quote : null;
  // A line her area's stock cannot cover holds the confirm button, with the reason beside it and the way back to the cart.
  const short = ok ? ok.availability.filter((a) => a.state === "unavailable") : [];
  const confirm = useCallback(async () => {
    if (!ok) return;
    const found = checkContact(form, { door: doorOn, shipping });
    setErrors(found);
    if (Object.keys(found).length) { setNotice({ tone: "danger", text: "أكمل ما هو مطلوب في الحقول المعلَّمة." }); return; }
    const payload = contactPayload(form);
    attempt.current = attemptFor(attempt.current, `${ok.quote.id}|${JSON.stringify(payload)}`, newKey);
    setSending(true); setNotice(null);
    try {
      const reply = await submitOrder(attempt.current.key, ok.quote.id, payload);
      if (reply.status === "ok") {
        attempt.current = null; setSaved(quoteSaving(ok)); setPlaced(reply); void account.ordered();
        if (fixed) { void forgetDraft(fixed.order); void keepPlaced(fixed.order, { id: reply.order.id, order_no: reply.order.order_no }); }
        return;
      }
      if (reply.status === "changed") { setChanged({ key: request, reply }); return; }
      attempt.current = null;
      const text = reply.status === "needs_order_profit" ? "عرض البائعة على هذه السلة يحتاج منتجات أكثر من معرضها. أضف منتجاً آخر أو عدّل الكمية."
        : reply.status === "unavailable" ? reasonThen(reply.reason ?? "بعض المنتجات لم تعد متاحة بهذه الكمية", "راجع السلة.")
        : reply.status === "intake_paused" ? "استقبال الطلبات الجديدة متوقف مؤقتاً. سلتك محفوظة، وأعد المحاولة لاحقاً."
        : reply.status === "conflict" ? "تغيّرت تفاصيل الطلب أثناء الإرسال. راجعها وأكّد من جديد."
        : "المعرض لا يستقبل طلبات الآن.";
      setNotice({ tone: "danger", text });
    } catch (e) {
      // The reply was lost: the same key goes again, and the server returns the order if it was placed.
      setNotice({ tone: "info", text: e instanceof AccountError && e.code === "offline"
        ? "لم نتأكد من وصول طلبك بسبب الاتصال. أعد المحاولة: لن يُسجَّل الطلب مرتين."
        : `${e instanceof Error ? e.message : String(e)} أعد المحاولة.` });
    } finally { setSending(false); }
  }, [ok, form, doorOn, shipping, account, request, fixed]);

  const acceptChange = () => {
    if (!changed || !ok) return;
    setPriced({ key: request, error: null, reply: { ...ok, ...(changed.after as QuoteAnswer), status: "ok",
      quote: { ...changed.quote, issued_at: new Date().toISOString() } } });
    setChanged(null);
    setNotice({ tone: "info", text: "اعتمدنا السعر الجديد. راجع الإجمالي واضغط التأكيد." });
  };

  // What the screen shows before the form: her account, and the store it follows.
  const header = (
    <View style={[rtlRow, { gap: 8, paddingVertical: 8, alignItems: "center" }]}>
      <IconButton label="رجوع" onPress={back} testID="checkout-back"><ArrowRight size={22} color={theme.ink} /></IconButton>
      <T size={20} bold accessibilityRole="header" style={{ flex: 1 }}>{reorder ? "تأكيد الطلب بأسعار اليوم" : "تأكيد الطلب"}</T>
      {testOrders() && <View style={{ backgroundColor: theme.goldSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }} testID="checkout-test">
        <T size={12} bold color={theme.goldInk}>طلب تجريبي</T>
      </View>}
    </View>
  );

  if (placed) return <Placed placed={placed} saved={saved} seller={store.store.display_name} back={leave ?? back} follow={() => openOrder(placed.order.id)} />;

  const gate = (() => {
    if (state.phase === "checking") return <T size={15} center color={theme.inkSoft}>نتحقق من حسابك…</T>;
    if (state.phase === "failed") return <Message tone="danger" text={state.message} action={{ label: "أعد المحاولة", onPress: () => void account.reload() }} />;
    if (state.phase === "guest" || state.phase === "off") return (
      <View style={{ gap: 12 }} testID="checkout-sign-in">
        <T size={15}>ادخل برقم موبايلك لتأكيد الطلب. تبقى سلتك كما هي، وتجدها على أي جهاز تدخل منه.</T>
        <PrimaryButton label="الدخول برقم الموبايل" onPress={openSignIn} testID="checkout-open-sign-in" />
      </View>
    );
    if (!session) return null;
    if (session.relation === "other" && session.link) return (
      <View style={{ gap: 12 }} testID="checkout-linked-elsewhere">
        <Message tone="info" text={`حسابك يتابع ${session.link.display_name}. لم ننقل حسابك ولا سلتك إلى هذا المعرض.`} />
        <PrimaryButton label={`اذهب إلى ${session.link.display_name}`} onPress={() => goToStore(session.link!.code)} testID="checkout-my-store" />
        <PrimaryButton tone="soft" label={`انقل حسابي إلى ${store.store.display_name}`} testID="checkout-switch"
          onPress={() => void account.switchHere().catch((e) => setNotice({ tone: "danger", text: e instanceof Error ? e.message : String(e) }))} />
        <T size={12} color={theme.inkSoft}>النقل اختيارك وحدك. سلتك في المعرض الآخر تبقى هناك.</T>
      </View>
    );
    if (session.link?.status !== "open") return <Message tone="danger" text="المعرض الذي يتابعه حسابك لا يستقبل طلبات الآن. سلتك محفوظة." />;
    if (reorder && !fixed) return (
      <View style={{ gap: 12 }} testID="checkout-reorder-gone">
        <Message tone="info" text="لم نعد نجد أسعار هذا الطلب على هذا الجهاز. ارجع إليه لنسعّره لك بأسعار اليوم من جديد." />
        <PrimaryButton label="أعد تسعير الطلب" onPress={back} testID="checkout-reorder-again" />
      </View>
    );
    if (!fixed && cartCount(cart.cart) === 0) return <Message tone="info" text="السلة فارغة. أضف ما يعجبك من المعرض ثم عُد إلى هنا." />;
    return null;
  })();

  return (
    <KeyboardRoom reveal style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bar + 16 }} testID="checkout">
        <Column style={{ maxWidth: 640, gap: 16 }}>
          {header}
          {session && <View style={[rtlRow, { justifyContent: "space-between", gap: 8 }]}>
            <T size={13} color={theme.inkSoft} testID="checkout-account" style={{ flex: 1 }}>
              {session.me.name} · {session.me.phone}{session.points.balance > 0
                ? ` · نقاطك ${session.points.balance}${session.points.entries.some((e) => e.test) ? " (قيمة تجريبية)" : ""}` : ""}
            </T>
            <Press label="الخروج من حسابي" onPress={() => void account.signOut()} testID="checkout-sign-out">
              <T size={13} bold color={theme.brand}>خروج</T>
            </Press>
          </View>}
          {gate ?? <>
            <Section title="إلى أين يصل الطلب؟" icon={<MapPin size={18} color={theme.brand} />}>
              {placesError ? <Message tone="danger" text={placesError} /> : !places ? <T size={14} color={theme.inkSoft}>نحمّل مناطق التوصيل…</T> : <>
                <PlacePicker testID="checkout-place" province={province} area={area} labels={placeWords}
                  provinces={places.provinces.map((p) => ({ id: p.id, name: p.name }))}
                  areas={places.provinces.flatMap((p) => p.areas.map((a) => ({ id: a.id, name: a.name, province_id: p.id })))}
                  onChange={(p, a) => { setProvince(p); setArea(a); setNotice(null); }} bottomInset={insets.bottom} />
                {areaInfo && !areaInfo.served && <Message tone="danger" text={`لا يصل التوصيل إلى ${areaInfo.name} الآن. اختر منطقة أخرى.`} />}
                {areaInfo?.served && <T size={13} color={theme.inkSoft}>
                  {shipping ? `يُشحن عبر ${areaInfo.shipping_company ?? "شركة الشحن"} · أجرة ${money(areaInfo.fee)}` : `أجرة المنطقة ${money(areaInfo.fee)}`}
                </T>}
                {areaInfo?.served && areaInfo.door && <Segmented label="طريقة التسليم" value={doorOn ? "door" : "street"} testID="checkout-mode"
                  onChange={(k) => setDoor(k === "door")}
                  options={[{ key: "street", label: "في الشارع" }, { key: "door", label: `إلى باب البيت +${money(places.door_fee)}` }]} />}
              </>}
            </Section>
            <Section title="المستلم">
              <Field label="الاسم" value={form.name} onChange={(name) => setForm({ ...form, name })} error={errors.name} testID="checkout-name" autoComplete="name" />
              <Field label="رقم المستلم" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} error={errors.phone} testID="checkout-phone"
                keyboardType="phone-pad" inputMode="tel" autoComplete="tel" hint="يتصل به مسؤول التوصيل." />
              <Field label="رقم للتواصل بخصوص هذا الطلب (اختياري)" value={form.contactPhone} onChange={(contactPhone) => setForm({ ...form, contactPhone })}
                error={errors.contactPhone} testID="checkout-contact" keyboardType="phone-pad" inputMode="tel" hint={session ? `رقمك ${session.me.phone} إن تركته فارغاً.` : undefined} />
              <Field label="رقم احتياطي (اختياري)" value={form.backupPhone} onChange={(backupPhone) => setForm({ ...form, backupPhone })}
                error={errors.backupPhone} testID="checkout-backup" keyboardType="phone-pad" inputMode="tel" hint="للتواصل فقط؛ لا يفتح حسابك." />
              {!shipping && <Field label="العنوان" value={form.address} onChange={(address) => setForm({ ...form, address })} error={errors.address}
                testID="checkout-address" multiline placeholder="الحي، الشارع، أقرب معلم" autoComplete="street-address" />}
              {doorOn && <View style={{ gap: 10 }} testID="checkout-door">
                <Field label="الشارع" value={form.door.street} onChange={(street) => setForm({ ...form, door: { ...form.door, street } })} error={errors.street} testID="checkout-door-street" />
                <View style={[rtlRow, { gap: 10 }]}>
                  <View style={{ flex: 1 }}><Field label="البناء" value={form.door.building} onChange={(building) => setForm({ ...form, door: { ...form.door, building } })} error={errors.building} testID="checkout-door-building" /></View>
                  <View style={{ flex: 1 }}><Field label="الطابق" value={form.door.floor} onChange={(floor) => setForm({ ...form, door: { ...form.door, floor } })} error={errors.floor} testID="checkout-door-floor" /></View>
                </View>
                <Field label="الشقة (اختياري)" value={form.door.apartment} onChange={(apartment) => setForm({ ...form, door: { ...form.door, apartment } })} testID="checkout-door-apartment" />
              </View>}
              <Field label="ملاحظة (اختياري)" value={form.note} onChange={(note) => setForm({ ...form, note })} testID="checkout-note" />
            </Section>
            <Section title="الفاتورة">
              <Summary quote={shownQuote} quoting={quoting} error={quoteError} needArea={!area} needDoor={doorOn && !doorReady} />
            </Section>
            {changed && <ChangedPanel changed={changed} accept={acceptChange} />}
          </>}
          {gate && notice && <Message tone={notice.tone} text={notice.text} />}
        </Column>
      </ScrollView>
      {!gate && <View onLayout={(e) => setBar(e.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.line,
        paddingTop: 12, paddingBottom: 12 + insets.bottom }}>
        <Column style={{ maxWidth: 640, gap: 6 }}>
          {/* What happened to her last tap, and what holds the button, sit by the button she is looking at. */}
          {notice && <Message tone={notice.tone} text={notice.text} />}
          {short.length > 0 && <View testID="checkout-blocked">
            <Message tone="danger" text={`${short.map((a) => `${a.name}: لا يتوفر بالكمية كاملة في منطقتك الآن${a.short ? ` (ينقص ${piecesText(a.short)})` : ""}.`).join(" ")} عدّل الكمية لتتمكن من التأكيد.`}
              action={{ label: fixed ? "عدّلها في السلة" : "عدّل السلة", onPress: fixed && toCart ? () => toCart(fixed.items) : openCart }} />
          </View>}
          {ok && <T size={12} color={theme.inkSoft} center testID="checkout-validity">
            السعر محفوظ حتى {new Date(ok.quote.expires_at).toLocaleTimeString("ar-SY", { hour: "2-digit", minute: "2-digit" })} · الدفع عند الاستلام
          </T>}
          <PrimaryButton testID="checkout-confirm" disabled={!ok || sending || quoting || !!changed || short.length > 0}
            label={sending ? "نرسل طلبك…" : ok ? `${testOrders() ? "أكّد الطلب التجريبي" : "أكّد الطلب"} · ${money(ok.total)}` : "أكّد الطلب"} onPress={() => void confirm()} />
        </Column>
      </View>}
    </KeyboardRoom>
  );
}

// The words of the order-placed screen wait one beat after the check starts drawing, the same 120ms beat the kit's strike
// line waits before it draws (OfferPrice's `withDelay(120, …)`), so the check leads.
const PLACED_BEAT = 120;

/** Her order is in. The check draws itself (the kit's StateGlyph: its ring, then its mark); a beat after it starts, the
 *  words rise into place as one group; once the check has landed, what her offers saved rolls up from zero. This happens
 *  once per order, so it may take its time; the way back is in place from the first frame. Reduced motion: the check is
 *  drawn and still, the words only fade in, and the saving shows its figure at once. */
function Placed({ placed, saved, seller, back, follow }: {
  placed: Extract<SubmitReply, { status: "ok" }>; saved: number; seller: string; back: () => void; follow: () => void;
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const [group] = useState(() => new Animated.Value(0));
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const rise = Animated.timing(group, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native });
    const run = reduced ? rise : Animated.sequence([Animated.delay(PLACED_BEAT), rise]);
    run.start();
    const timer = setTimeout(() => setLanded(true), glyphDraw.ring + glyphDraw.mark);
    return () => { run.stop(); clearTimeout(timer); };
  }, [group, reduced]);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 + insets.bottom }} testID="checkout-done">
      <Column style={{ maxWidth: 560, gap: 16, paddingTop: 32, alignItems: "center" }}>
        <StateGlyph meaning="done" size={64} />
        <Animated.View style={{ alignSelf: "stretch", alignItems: "center", gap: 16, opacity: group,
          transform: [{ translateY: group.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : 8, 0] }) }] }}>
          <T size={22} bold center accessibilityRole="header">وصل طلبك</T>
          {/* Words, not a middle dot, between the two figures: in Arabic digits «·» reads as a zero (١ · ١٢٢ looks like ١٠١٢٢). */}
          <T size={16} center>رقم الطلب {arDigits(String(placed.order.order_no))}، والمجموع {money(placed.order.total)}</T>
          {saved > 0 && <OfferSavingsMeter amount={reduced || landed ? saved : 0} reserve label="وفّرت بالعروض في هذا الطلب" numerals="arabic" testID="checkout-done-saving" />}
          {/* The verb before the name, so it reads for a seller's name («سارة») and a store's («معرض سارة») alike. */}
          <T size={14} center color={theme.inkSoft} testID="checkout-done-follows">يتابع طلبك {seller}، ويتصل بك مسؤول التوصيل قبل الوصول. الدفع عند الاستلام.</T>
          {testOrders() && <T size={13} bold center color={theme.goldInk}>هذا طلب تجريبي على بيانات المعاينة، ولن يُسلَّم.</T>}
        </Animated.View>
        {/* On into the order she just placed: its state, its window once the captain calls, and its receipt later. */}
        <View style={{ alignSelf: "stretch", gap: 10 }}>
          <PrimaryButton label="تابع طلبك" onPress={follow} testID="checkout-done-follow" />
          <PrimaryButton tone="soft" label="العودة إلى المعرض" onPress={back} testID="checkout-done-back" />
        </View>
      </Column>
    </ScrollView>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  const theme = useUITheme();
  return (
    <View style={{ gap: 12, backgroundColor: theme.surface, borderRadius: theme.radius.lg, padding: 16, borderWidth: 1, borderColor: theme.line }}>
      <View style={[rtlRow, { gap: 8 }]}>{icon}<T size={16} bold accessibilityRole="header">{title}</T></View>
      {children}
    </View>
  );
}

function Message({ tone, text, action }: { tone: "danger" | "info"; text: string; action?: { label: string; onPress: () => void } }) {
  const theme = useUITheme();
  return (
    <View accessibilityLiveRegion="polite" testID={`checkout-message-${tone}`}
      style={{ backgroundColor: tone === "danger" ? theme.dangerSoft : theme.infoSoft, borderRadius: theme.radius.md, padding: 12, gap: 8 }}>
      <View style={[rtlRow, { gap: 8, alignItems: "flex-start" }]}>
        {tone === "danger" && <TriangleAlert size={18} color={theme.danger} />}
        <T size={14} color={tone === "danger" ? theme.danger : theme.info} style={{ flex: 1 }}>{text}</T>
      </View>
      {action && <PrimaryButton tone="soft" label={action.label} onPress={action.onPress} />}
    </View>
  );
}

/** One line of the invoice. `settle` (the total) draws its amount with the kit's OfferPrice, which settles a changed amount
 *  once; the row then speaks label and amount as one element, so the price inside stays silent. */
function Row({ label, value, strong, strike, settle, testID }: { label: string; value: string; strong?: boolean; strike?: string; settle?: boolean; testID?: string }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]} testID={testID}
      accessible={settle} accessibilityLabel={settle ? `${label} ${value}` : undefined}>
      <T size={strong ? 16 : 14} bold={strong} style={{ flex: 1 }}>{label}</T>
      <View style={[rtlRow, { gap: 6 }]}>
        {!!strike && <T size={12} color={theme.inkSoft} style={{ textDecorationLine: "line-through" }}>{strike}</T>}
        {settle ? <OfferPrice amount={value} size="regular" emphasize accessible={false} />
          : <T size={strong ? 18 : 14} bold={strong} color={strong ? theme.brand : theme.ink}>{value}</T>}
      </View>
    </View>
  );
}

function Summary({ quote, quoting, error, needArea, needDoor }: { quote: QuoteReply | null; quoting: boolean; error: string | null; needArea: boolean; needDoor: boolean }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // A new quote on its way dims the invoice she is reading (1 → 0.6) and the answer lifts it back, over 180ms with
  // ease.inOut (a two-way state change), opacity only. Under reduced motion it fades over 120ms instead (gentler, not
  // none, as the toast and the product picture do): the busy state still shows.
  const [dim] = useState(() => new Animated.Value(quoting ? 0.6 : 1));
  useEffect(() => {
    const to = quoting ? 0.6 : 1;
    Animated.timing(dim, { toValue: to, duration: reduced ? duration.press : duration.feedback, easing: ease.inOut, useNativeDriver: native }).start();
  }, [quoting, reduced, dim]);
  if (needArea) return <T size={14} color={theme.inkSoft}>اختر المنطقة لنحسب الأجرة والإجمالي.</T>;
  if (needDoor) return <T size={14} color={theme.inkSoft}>أكمل عنوان باب البيت (الشارع والبناء والطابق) لنحسب الإجمالي.</T>;
  if (error) return <Message tone="danger" text={error} />;
  // The first quote waits in the invoice's own shape: three rows and the total, from the right edge (the reading start).
  if (!quote) return quoting ? (
    <SkeletonRegion label="نحسب السعر" style={{ gap: 10, alignItems: "flex-end" }} testID="checkout-summary-loading">
      <SkeletonBlock height={14} width="100%" />
      <SkeletonBlock height={14} width="80%" />
      <SkeletonBlock height={14} width="60%" />
      <SkeletonBlock height={18} width="40%" />
    </SkeletonRegion>
  ) : <T size={14} color={theme.inkSoft}>…</T>;
  if (quote.status === "needs_order_profit") return <Message tone="danger" text="عرض البائعة على هذه السلة يحتاج منتجات أكثر من معرضها. أضف منتجاً آخر أو عدّل الكمية." />;
  if (quote.status === "unavailable") return <Message tone="danger" text="بعض ما في السلة لم يعد في المعرض. ارجع إلى السلة لتراه." />;
  if (quote.status !== "ok") return <Message tone="danger" text="المعرض لا يستقبل طلبات الآن." />;
  const d = quote.delivery;
  const short = quote.availability.filter((a) => a.state !== "immediate");
  return (
    <Animated.View style={{ gap: 10, opacity: dim }} accessibilityState={{ busy: quoting }} aria-busy={quoting} testID="checkout-summary">
      {quote.lines.map((l, i) => (
        <View key={`${l.product_id}-${i}`} style={{ gap: 2 }}>
          <Row label={`${l.name} × ${l.qty}`} value={l.free ? "مجاناً" : money(l.line_total)}
            strike={l.regular_unit_price && l.regular_unit_price > l.unit_price ? money(l.regular_unit_price * l.qty) : undefined} />
          {!!l.offer?.title && <T size={12} color={theme.success}>{l.free ? `هدية من ${l.offer.title}` : l.offer.title}{l.company_offer?.title ? ` + ${l.company_offer.title}` : ""}</T>}
        </View>
      ))}
      <View style={{ height: 1, backgroundColor: theme.line }} />
      <Row label="المنتجات" value={money(quote.items_total)} testID="checkout-items-total" />
      <Row label={d.fulfillment === "shipping" ? "أجرة الشحن" : "أجرة المنطقة"} value={money(d.area_fee + d.officer_fee)} testID="checkout-area-fee" />
      {d.door_fee > 0 && <Row label="التوصيل إلى باب البيت" value={money(d.door_fee)} testID="checkout-door-fee" />}
      {d.collection_fee > 0 && <Row label="رسم التحصيل" value={money(d.collection_fee)} />}
      {d.discount > 0 && <Row label={quote.delivery_offer?.title ?? (quote.offer?.delivery_discount ? quote.offer.title : "خصم التوصيل")}
        value={`− ${money(d.discount)}`} testID="checkout-delivery-discount" />}
      {quote.discount > 0 && <Row label={quote.offer?.title ?? "الخصم"} value={`− ${money(quote.discount)}`} testID="checkout-discount" />}
      <Row label="الإجمالي" value={money(quote.total)} strong settle testID="checkout-total" />
      <OfferSavingsMeter amount={quoteSaving(quote)} label="وفّرت بالعروض" numerals="arabic" testID="checkout-saving" />
      {/* The return policy before she buys, in one plain line under the total (owner's decision, 22 December 2026). */}
      <T size={12} color={theme.inkSoft} testID="checkout-return-policy">{RETURN_POLICY}</T>
      {!!quote.offer_next?.missing && <T size={12} color={theme.inkSoft} testID="checkout-threshold-next">
        {thresholdNextText({ threshold: quote.offer_next, missing: quote.offer_next.missing })} {THRESHOLD_EXCLUDED}
      </T>}
      {short.map((a) => <T key={a.product_id} size={12} color={theme.danger}>
        {a.name}: {a.state === "unavailable" ? `لا يتوفر بالكمية كاملة في منطقتك الآن${a.short ? ` (ينقص ${piecesText(a.short)})` : ""}.` : "يُجلب من المستودع الرئيسي، فيتأخر قليلاً."}
      </T>)}
    </Animated.View>
  );
}

function ChangedPanel({ changed, accept }: { changed: Changed; accept: () => void }) {
  const theme = useUITheme();
  const rows = differences(changed.before, changed.after);
  return (
    <View style={{ gap: 10, backgroundColor: theme.goldSoft, borderRadius: theme.radius.lg, padding: 16 }} testID="checkout-changed" accessibilityLiveRegion="polite">
      <T size={16} bold color={theme.goldInk}>تغيّر السعر منذ عرضناه عليك</T>
      <T size={13} color={theme.goldInk}>لم نسجّل الطلب. هذا ما تغيّر، ويلزم موافقتك قبل التأكيد:</T>
      {rows.map((r) => <View key={r.label} style={[rtlRow, { justifyContent: "space-between", gap: 8 }]}>
        <T size={14} style={{ flex: 1 }}>{r.label}</T>
        <T size={14} color={theme.inkSoft}>{r.before == null ? "—" : money(r.before)} ← {r.after == null ? "أُزيل" : money(r.after)}</T>
      </View>)}
      <PrimaryButton label={`أوافق على السعر الجديد · ${money(changed.after.total)}`} onPress={accept} testID="checkout-accept-change" />
    </View>
  );
}

