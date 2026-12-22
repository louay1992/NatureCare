// The entrances written by hand on a value of their own (docs/entering-animations.ar.md, second table): each kind of
// place that carries a result, an error, an instruction or a button runs here from its own source, on the installed
// React, with an animation that starts and is then lost: no frame drawn, no end reported. It must land all the same, and
// what is on its way out must stay out. A plain `run.start()` in place of the kit's landRun fails its scene.
import assert from "node:assert/strict";
import { mock, test, type TestContext } from "node:test";
import { phone, type Shown } from "./fixtures/screenRig.ts";

type Phone = ReturnType<typeof phone>;
type Kit = Record<string, never>;
const money = (n: number) => `${n} ل.س`;
const nothing = () => {};
/** `starts`: puts the piece on screen up to the moment its entrance begins; `reads`: what must be readable once it is over. */
/** `beside`: what else is on that screen and stays readable whatever happens (the pressed card behind a menu, a few
 *  hundredths larger). */
type Scene = { name: string; beside?: string[]; starts: (p: Phone, h: Phone["React"]["createElement"], kit: Kit) => void; reads: string[] };
const el = (kit: Kit, name: string) => kit[name] as never;

const kitScenes: Scene[] = [
  { name: "a failure and its retry button (StatePanel)", reads: ["تعذّر التحميل", "تحققي من الاتصال", "إعادة المحاولة"],
    starts: (p, h, kit) => p.show(h(el(kit, "StatePanel"), { title: "تعذّر التحميل", body: "تحققي من الاتصال", tone: "problem", action: h("Text" as never, null, "إعادة المحاولة") } as never)) },
  { name: "a card of the showcase and its button (useArrival)", reads: ["أضيفي العرض"],
    starts: (p, h, kit) => {
      const { Animated } = { Animated: p.native.Animated as { View: never } };
      const Card = () => h(Animated.View, { style: (kit.useArrival as unknown as (d: number, r: number) => object)(90, 12) } as never, "أضيفي العرض");
      p.show(h(Card));
    } },
  { name: "a message and its action (Toast)", reads: ["أُرسل الطلب", "تراجع"],
    starts: (p, h, kit) => { const show = toaster(p, h, kit); show({ title: "أُرسل الطلب", action: { label: "تراجع", onPress: nothing } }); } },
  { name: "a coupon that has just come (Arrival)", reads: ["قسيمة جديدة"],
    starts: (p, h, kit) => p.show(h(el(kit, "Arrival"), { play: true } as never, h(p.native.Text as never, null, "قسيمة جديدة"))) },
  { name: "an availability that changed (AvailabilityBadge)", reads: ["بقي ٢ فقط"],
    starts: (p, h, kit) => { const at = (text: string) => h(el(kit, "AvailabilityBadge"), { view: { text, meaning: "attention", spoken: text } } as never); p.show(at("متوفر")); p.render(at("بقي ٢ فقط")); } },
  { name: "the balance after a payment (BalanceShift)", reads: ["70 ل.س"],
    starts: (p, h, kit) => { const at = (after: string) => h(el(kit, "BalanceShift"), { label: "الرصيد", before: "100 ل.س", after } as never); p.show(at("100 ل.س")); p.render(at("70 ل.س")); } },
  { name: "why the basket gives no gift (BasketBlocked)", reads: ["blocked-title", "blocked-line"],
    starts: (p, h, kit) => p.show(h(el(kit, "BasketBlocked"), { progress: { blocked: [{ id: "a", title: "خصم الزيت" }] }, arriveOnMount: true, testID: "blocked" } as never)) },
  { name: "a basket gift and its choice (BasketGiftOffer)", reads: ["gift"],
    starts: (p, h, kit) => p.show(h(el(kit, "BasketGiftOffer"), { gifts: [{ product_id: "g", name: "ماء الورد", qty: 1, tier_id: "t" }], chosen: null, copy: { title: "هدية", body: "اختاري هدية", add: "أضيفي هدية", note: "" }, zero: "0 ل.س", arriveOnMount: true, onAdd: nothing, onRemove: nothing, testID: "gift" } as never)) },
  { name: "a prize and its buttons (Celebration)", reads: ["ربحتِ هدية", "استلام الجائزة"],
    starts: (p, h, kit) => p.show(h(el(kit, "Celebration"), { visible: true, eyebrow: "مبروك", title: "ربحتِ هدية", art: null, primary: { label: "استلام الجائزة", onPress: nothing }, onClose: nothing } as never)) },
  { name: "the way to her changes (ChangesBar)", reads: ["changes-bar"],
    starts: (p, h, kit) => { const at = (count: number) => h(el(kit, "ChangesBar"), { count, onDiscard: nothing, onReview: nothing } as never); p.show(at(0)); p.render(at(2)); } },
  { name: "a change and its undo (ChangeRow)", reads: ["كل دقيقة"],
    starts: (p, h, kit) => p.show(h(el(kit, "ChangeRow"), { change: { key: "k", label: "التحديث", before: "يدوي", after: "كل دقيقة" }, onUndo: nothing } as never)) },
  { name: "a list to choose from (ChoiceField)", reads: ["دمشق"],
    starts: (p, h, kit) => { p.show(h(el(kit, "ChoiceField"), { labels: { label: "المحافظة", placeholder: "اختاري المحافظة", search: "ابحثي", count: (n: number) => `${n} محافظة`, loading: "", noResults: "" }, items: [{ id: "1", name: "دمشق" }], value: "", onChange: nothing, testID: "choice" } as never)); p.press("اختاري المحافظة"); } },
  { name: "a free piece in the basket (FreeLine)", reads: ["ماء الورد"],
    starts: (p, h, kit) => p.show(h(el(kit, "FreeLine"), { name: "ماء الورد", qty: 1, arriveOnMount: true } as never)) },
  { name: "the wallet's other buttons (QuickActions)", reads: ["زر ٥"],
    starts: (p, h, kit) => { p.show(h(el(kit, "QuickActions"), { testID: "quick", items: ["١", "٢", "٣", "٤", "٥"].map((n) => ({ key: n, label: "زر " + n, icon: () => null, onPress: nothing })) } as never)); p.press("quick-more"); } },
  { name: "an offer's label (OfferBadge)", reads: ["خصم ٢٠٪"], starts: (p, h, kit) => p.show(h(el(kit, "OfferBadge"), { label: "خصم ٢٠٪" } as never)) },
  { name: "an offer reached (OfferNudgeLine)", reads: ["حصلتِ على الخصم"],
    starts: (p, h, kit) => { const at = (reached: boolean) => h(el(kit, "OfferNudgeLine"), { text: reached ? "حصلتِ على الخصم" : "أضيفي قطعة", reached } as never); p.show(at(false)); p.render(at(true)); } },
  { name: "what the offer saves (OfferSavingsMeter)", reads: ["توفيرك مع العرض"],
    starts: (p, h, kit) => { const at = (amount: number) => h(el(kit, "OfferSavingsMeter"), { amount, reserve: true } as never); p.show(at(0)); p.render(at(500)); } },
  { name: "what the order won (OrderOfferReached)", reads: ["order-offer-reached"],
    starts: (p, h, kit) => p.show(h(el(kit, "OrderOfferReached"), { offer: { id: "o", title: "عرض السلة", min: 100, kind: "amount", value: 10, free_delivery: false }, money, arriveOnMount: true } as never)) },
  { name: "the governorates (PlacePicker)", reads: ["دمشق"],
    starts: (p, h, kit) => { p.show(h(el(kit, "PlacePicker"), { provinces: [{ id: "1", name: "دمشق" }], areas: [{ id: "a", name: "المزة", province_id: "1", provinceId: "1", province: "1" }], province: "", area: "", onChange: nothing, testID: "place" } as never)); p.press("اختاري المحافظة"); } },
  { name: "a group of preferences (PrefGroup)", reads: ["التنبيهات", "الخيار"], starts: (p, h, kit) => p.show(h(el(kit, "PrefGroup"), { title: "التنبيهات", order: 1 } as never, h(p.native.Text as never, null, "الخيار"))) },
  { name: "the question before leaving (PrefDraftFooter)", reads: ["اعتماد والخروج", "الخروج دون حفظ"],
    starts: (p, h, kit) => { const at = (leaving: boolean) => h(el(kit, "PrefDraftFooter"), { changes: 2, onReview: nothing, onDiscard: nothing, apply: async () => {}, leaving, onLeft: nothing, onStay: nothing } as never); p.show(at(false)); wait(p, 1500); p.render(at(true)); } },
  { name: "how the changes apply, once the last is dropped (ChangesBar, its quiet line)", reads: ["تُحفظ عند الاعتماد"],
    starts: (p, h, kit) => { const at = (count: number) => h(el(kit, "ChangesBar"), { count, onDiscard: nothing, onReview: nothing, idle: text(p, "تُحفظ عند الاعتماد") } as never); p.show(at(1)); wait(p, 1500); p.render(at(0)); } },
  { name: "what to do instead, step by step, and its button (PlatformNote)", reads: ["متاح من الهاتف", "افتحي التطبيق", "تحميل التطبيق"],
    starts: (p, h, kit) => p.show(h(el(kit, "PlatformNote"), { title: "متاح من الهاتف", steps: ["افتحي التطبيق"] } as never, text(p, "تحميل التطبيق"))) },
  { name: "what she gets from the app (InstallChips, InstallBenefits)", reads: ["أسرع", "إشعارات الطلبات", "تصلك فوراً"],
    starts: (p, h, kit) => p.show([h(el(kit, "InstallChips"), { key: "a", chips: [{ icon: null, label: "أسرع" }] } as never), h(el(kit, "InstallBenefits"), { key: "b", items: [{ icon: null, title: "إشعارات الطلبات", body: "تصلك فوراً" }] } as never)]) },
  { name: "the way to the wallet (WalletEntry)", reads: ["محفظتي"], starts: (p, h, kit) => p.show(h(el(kit, "WalletEntry"), { title: "محفظتي", figure: "120", onPress: nothing } as never)) },
  { name: "a new chat message (ChatBubble)", reads: ["وصل الطلب؟"], starts: (p, h, kit) => p.show(h(el(kit, "ChatBubble"), { mine: false, body: "وصل الطلب؟", arrive: true } as never)) },
  { name: "a step of the packages and its result (telecom Reveal)", reads: ["تم التعبئة"],
    starts: (p, h) => p.show(h(p.use<Kit>("packages/naturecare-ui/src/telecom/Elements").Reveal as never, null, h(p.native.Text as never, null, "تم التعبئة"))) },
  { name: "a hint (Tooltip)", reads: ["اضغطي مطولاً"],
    starts: (p, h, kit) => { p.show(h(el(kit, "Tooltip"), { label: "اضغطي مطولاً", trigger: "press" } as never, h(p.native.Pressable as never, { testID: "help" } as never, "؟"))); p.press("help"); } },
  { name: "what she can still take, in figures that roll (PumpMeter, PumpCounter)", reads: ["المتاح للقبض"],
    starts: (p, h, kit) => { const at = (requested: number) => h(el(kit, "PumpMeter"), { available: 1000, requested } as never); p.show(at(0)); wait(p, 1500); p.render(at(350)); } },
  { name: "more than she can take (PumpMeter, the crossing)", reads: ["المتاح للقبض"],
    starts: (p, h, kit) => { const at = (requested: number) => h(el(kit, "PumpMeter"), { available: 1000, requested } as never); p.show(at(200)); wait(p, 1500); p.render(at(1200)); } },
  { name: "the meter folded to one row (PumpMeter, the form)", reads: ["المتاح للقبض"],
    starts: (p, h, kit) => { const at = (compact: boolean) => h(el(kit, "PumpMeter"), { available: 1000, requested: 200, compact } as never); p.show(at(false)); wait(p, 1500); p.render(at(true)); } },
  { name: "the present of a gift offer (GiftBoxArt)", reads: ["ماء الورد"],
    starts: (p, h, kit) => p.show(h(el(kit, "GiftBoxArt"), { fallback: () => h(p.native.Text as never, null, "ماء الورد"), height: 200, width: 300, entered: true, reduced: false } as never)) },
  { name: "what she can still take, arriving (PumpMeter)", reads: ["المتاح للقبض"], starts: (p, h, kit) => p.show(h(el(kit, "PumpMeter"), { available: 1000, requested: 200 } as never)) },
];

const captain = "apps/captain/src/ui/", customer = "apps/customer/src/";
const text = (p: Phone, words: string) => p.React.createElement(p.native.Text as never, { key: words } as never, words);
const appScenes: Scene[] = [
  { name: "captain: a step of a transfer between captains (PeerStage)", reads: ["راجع المبلغ"],
    starts: (p, h) => { const at = (step: string) => h(p.use<Kit>(captain + "PeerMotion").PeerStage as never, { stageKey: step } as never, text(p, step)); p.show(at("اكتب المبلغ")); p.render(at("راجع المبلغ")); } },
  { name: "captain: the record of a transfer (PeerReceiptReveal)", reads: ["رقم العملية ٧"],
    starts: (p, h) => p.show(h(p.use<Kit>(captain + "PeerMotion").PeerReceiptReveal as never, { kind: "cash", accepted: true } as never, text(p, "رقم العملية ٧"))) },
  { name: "captain: the receipt of a delivery and its mark (DeliveryReceipt, SuccessCheck)", reads: ["إيصال الطلب #", "تم بنجاح"],
    starts: (p, h) => p.show(h(p.use<Kit>(captain + "Receipt").DeliveryReceipt as never, { order: { id: "o", order_no: 12, customer_name: "زبون", total: 100, delivery_fee: 0, items: [], delivered_at: "2026-12-22T10:00:00Z" }, currency: "ل.س", captain: "كابتن", hasNext: false, onNext: nothing, onClose: nothing } as never)) },
  { name: "captain: every sheet and its foot (Sheet)", reads: ["نص النافذة", "حفظ"],
    starts: (p, h) => p.show(h(p.use<Kit>(captain + "primitives").Sheet as never, { title: "نافذة", onClose: nothing, footer: text(p, "حفظ") } as never, text(p, "نص النافذة"))) },
  { name: "captain: an order's menu (LongPressMenu)", beside: ["order", "طلب"], reads: ["context-menu", "اتصال"],
    starts: (p, h) => { p.show(h(p.use<Kit>(captain + "motion").LongPressMenu as never, { title: "الطلب", actions: [{ label: "اتصال", icon: "phone", onPress: nothing }] } as never, ((open: () => void) => h(p.native.Pressable as never, { testID: "order", onPress: open } as never, "طلب")) as never)); p.press("order"); } },
  { name: "captain: the stage of a shipment (ShippingBadge)", reads: ["تم التسليم"],
    starts: (p, h) => { const at = (stage: string) => h(p.use<Kit>(captain + "ShippingBadge").ShippingBadge as never, { stage } as never); p.show(at("in_transit")); p.render(at("delivered_by_carrier")); } },
  { name: "captain: the custody in figures that roll (Odometer)", reads: [],
    starts: (p, h) => { const at = (value: number) => h(p.use<Kit>(captain + "Odometer").Odometer as never, { value, ink: "#000" } as never); p.show(at(900)); p.render(at(750)); } },
  { name: "customer: the cart and its button (CartSheet)", reads: ["السلة فارغة"],
    starts: (p, h) => { const cart = { cart: { lines: [] }, soldOut: [], changes: [] }, store = { products: [], offers: [], store: {} };
      const at = (open: boolean) => h(p.use<Kit>(customer + "CartSheet").CartSheet as never, { open, close: nothing, store, cart, openProduct: nothing } as never); p.show(at(false)); p.render(at(true)); } },
  { name: "customer: a form's sheet (Sheet)", reads: ["رقم الهاتف"],
    starts: (p, h) => { const at = (open: boolean) => h(p.use<Kit>(customer + "form").Sheet as never, { open, close: nothing, title: "الدخول" } as never, text(p, "رقم الهاتف")); p.show(at(false)); p.render(at(true)); } },
  { name: "customer: the way to the cart (CartBar)", reads: ["cart-bar"],
    starts: (p, h) => { p.show(h(p.use<Kit>(customer + "screens/StoreScreen").CartBar as never, { count: 2, total: 100, rise: true, onPress: nothing } as never)); p.layout(76); } },
  { name: "customer: a product's picture (Picture)", reads: ["صورة المنتج"],
    starts: (p, h) => { p.show(h(p.use<Kit>(customer + "ui").Picture as never, { uri: "https://example.test/a.jpg", label: "صورة المنتج", style: {} } as never)); p.fire("onLoad"); } },
];

function toaster(p: Phone, h: Phone["React"]["createElement"], kit: Kit) {
  let api: { show: (toast: object) => void } | undefined;
  const Hand = () => { api = (kit.useToast as unknown as () => typeof api)(); return null; };
  p.show(h(el(kit, "ToastProvider"), null as never, h(Hand)));
  return (toast: object) => p.act(() => api!.show(toast));
}
const wait = (p: Phone, ms: number) => p.pass(ms, (step) => mock.timers.tick(step));
const clock = (t: TestContext) => { mock.timers.enable({ apis: ["setTimeout", "Date"] }); t.after(() => mock.timers.reset()); };
/** How well `text` is seen: the faintest of its places (a crossfade may hold the old and the new words together). */
const seenAt = (all: Shown[], text: string) => { const hits = all.filter((one) => one.text.includes(text)); return hits.length ? Math.max(...hits.map((one) => one.opacity)) : null; };

const stands = { "apps/captain/src/services/config.ts": { config: {}, isTestApp: false }, "apps/captain/src/services/branding.tsx": { useBranding: () => ({}) } };
const screen = (p: Phone) => p.seen().map((one) => ({ ...one, opacity: Math.round(one.opacity * 1000) / 1000 }));

function check(scenes: Scene[]) {
  for (const { name, starts, reads, beside = [] } of scenes) {
    test(`${name}: its animation is lost, and it ends as if it had played whole`, (t) => {
      clock(t);
      // `drawn`: how long the native side draws before the rest is lost.
      const run = (drawn: number) => {
        const p = phone({ stands });
        starts(p, p.React.createElement, p.kit() as Kit);
        const first = screen(p);
        p.pass(drawn, (ms) => mock.timers.tick(ms));
        p.pass(2400 - drawn, (ms) => mock.timers.tick(ms), true);
        const last = screen(p).filter((one) => !beside.includes(one.text));
        p.leave();
        return { first, last };
      };
      const whole = run(2400);
      assert.notDeepEqual(whole.first, whole.last, "the scene really begins with an entrance");
      assert.deepEqual(reads.map((words) => [words, seenAt(whole.last, words)]), reads.map((words) => [words, 1]));
      assert.deepEqual(run(0).last, whole.last, "no frame drawn");
      assert.deepEqual(run(120).last, whole.last, "the frames after the first 120 ms lost");
    });
  }
}
check(kitScenes);
check(appScenes);

// ---- Sent away while it is still arriving: it goes, and its own landing never brings it back.
const leaving: { name: string; reads: string; starts: Scene["starts"]; leave: (p: Phone) => void; gone?: (p: Phone) => boolean }[] = [
  { name: "a message tapped away (Toast)", reads: "حُفظ التغيير", starts: (p, h, kit) => { toaster(p, h, kit)({ title: "حُفظ التغيير" }); }, leave: (p) => p.press("حُفظ التغيير") },
  { name: "a list closed (ChoiceField)", reads: "دمشق", starts: kitScenes.find((one) => one.name.includes("(ChoiceField)"))!.starts, leave: (p) => p.press("إغلاق القائمة") },
  { name: "the places closed (PlacePicker)", reads: "دمشق", starts: kitScenes.find((one) => one.name.includes("(PlacePicker)"))!.starts, leave: (p) => p.press("إغلاق النافذة") },
  { name: "captain: a sheet closed (Sheet)", reads: "نص النافذة",
    starts: (p, h) => { const Page = () => { const [open, setOpen] = p.React.useState(true); return open ? h(p.use<Kit>(captain + "primitives").Sheet as never, { title: "نافذة", onClose: () => setOpen(false) } as never, text(p, "نص النافذة")) : null; }; p.show(h(Page)); },
    leave: (p) => p.press("إغلاق النافذة") },
];
for (const { name, reads, starts, leave } of leaving) {
  test(`${name} while it is still arriving goes, and does not come back`, (t) => {
    clock(t);
    const p = phone({ stands });
    t.after(() => p.leave());
    starts(p, p.React.createElement, p.kit() as Kit);
    wait(p, 80);
    // What it looks like: how visible it is, and how far from its place.
    const look = () => { const one = p.seen().find((shown) => shown.text.includes(reads)); return one && { opacity: one.opacity, away: Math.abs(Number(/"translateY":(-?[\d.]+)/.exec(one.place)?.[1] ?? 0)) }; };
    const before = look();
    assert.ok(before, "on screen");
    leave(p);
    let last = before;
    for (let ms = 0; ms < 1600; ms += 40) {
      wait(p, 40);
      const at = look();
      if (!at) return;
      assert.ok(at.opacity <= last.opacity + 0.001 && at.away >= last.away - 0.001, `${ms} ms after: ${JSON.stringify(last)} then ${JSON.stringify(at)}`);
      last = at;
    }
    assert.fail("it is still there");
  });
}

// ---- Reduced motion turned on half way (from the app's settings or the phone's): in place at once, not when time is up.
const turned: { name: string; reads: string; node: (p: Phone, h: Phone["React"]["createElement"], kit: Kit) => unknown }[] = [
  { name: "a failure and its retry button (StatePanel)", reads: "إعادة المحاولة", node: (p, h, kit) => h(el(kit, "StatePanel"), { title: "تعذّر التحميل", tone: "problem", action: text(p, "إعادة المحاولة") } as never) },
  { name: "a card of the showcase (useArrival)", reads: "أضيفي العرض", node: (p, h, kit) => { const Card = kept(p, "card", () => h((p.native.Animated as { View: never }).View, { style: (kit.useArrival as unknown as (d: number, r: number) => object)(90, 12) } as never, "أضيفي العرض")); return h(Card as never); } },
  { name: "a coupon (Arrival)", reads: "قسيمة جديدة", node: (p, h, kit) => h(el(kit, "Arrival"), { play: true } as never, text(p, "قسيمة جديدة")) },
  { name: "the way to the wallet (WalletEntry)", reads: "محفظتي", node: (p, h, kit) => h(el(kit, "WalletEntry"), { title: "محفظتي", figure: "120", onPress: nothing } as never) },
  { name: "a step of the packages (telecom Reveal)", reads: "تم التعبئة", node: (p, h) => h(p.use<Kit>("packages/naturecare-ui/src/telecom/Elements").Reveal as never, null, text(p, "تم التعبئة")) },
];
const pieces = new WeakMap<object, Map<string, unknown>>();
/** One component per phone, so that a second render is the same piece. */
function kept(p: Phone, key: string, make: unknown) { const all = pieces.get(p) ?? pieces.set(p, new Map()).get(p)!; if (!all.has(key)) all.set(key, make); return all.get(key); }
for (const { name, reads, node } of turned) {
  test(`${name}: reduced motion turned on half way puts it in place at once`, (t) => {
    clock(t);
    const p = phone(), h = p.React.createElement, kit = p.kit() as Kit;
    t.after(() => p.leave());
    const at = (reduceMotion: boolean) => h(el(kit, "NatureCareUIProvider"), { reduceMotion } as never, node(p, h, kit) as never);
    p.show(at(false));
    wait(p, 120);
    assert.ok(seenAt(p.seen(), reads)! < 1, "half way");
    p.render(at(true));
    const now = p.seen().find((one) => one.text.includes(reads))!;
    assert.deepEqual([now.opacity, now.place], [1, ""]);
  });
}
