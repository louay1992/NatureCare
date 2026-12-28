// What waits for an animation's end (docs/entering-animations.ar.md, third table): the window that closes, the step that
// opens, the pick that is delivered, the lock that is let go. Each runs here from its own source, whole and with its
// animation lost (no frame drawn, no end reported): what comes after it must come all the same, and only once.
// (The captain's and the customer's own pieces: lost-ends.test.ts in their tests.)
import { el, endsDone, changing, nothing, text, turn, type Ending, type Kit, type Phone } from "../../../packages/naturecare-ui/testing/lostAnimation.ts";

const places = { provinces: [{ id: "1", name: "دمشق" }, { id: "2", name: "حلب" }], areas: [{ id: "a", name: "المزة", province_id: "1" }, { id: "b", name: "كفرسوسة", province_id: "1" }, { id: "c", name: "العزيزية", province_id: "2" }] };

const kitEndings: Ending[] = [
  { name: "a governorate opened, and the way back to them all (PlacePicker)", reads: ["رجوع إلى المحافظات"], gone: ["حلب"],
    starts: (p, h, kit) => { p.show(h(el(kit, "PlacePicker"), { ...places, province: "", area: "", onChange: nothing, testID: "place" } as never)); p.press("اختاري المحافظة"); p.layout(48); },
    acts: (p) => { p.press("دمشق"); p.layout(48); } },
  { name: "an area picked (PlacePicker)", gone: ["إغلاق النافذة"], told: ["1:a"],
    starts: (p, h, kit, tell) => { p.show(h(el(kit, "PlacePicker"), { ...places, suggestions: [{ area: "a", tag: "آخر طلب" }], province: "", area: "", onChange: (province: string, area: string) => tell(`${province}:${area}`), testID: "place" } as never)); p.press("اختاري المحافظة"); p.layout(48); },
    acts: (p) => p.press("المزة") },
  { name: "a choice picked from its list (ChoiceField)", gone: ["إغلاق القائمة"], told: ["1"],
    starts: (p, h, kit, tell) => { p.show(h(el(kit, "ChoiceField"), { labels: { label: "المحافظة", placeholder: "اختاري المحافظة", search: "ابحثي", count: (n: number) => `${n} محافظة`, loading: "", noResults: "" }, items: [{ id: "1", name: "دمشق" }], value: "", onChange: (id: string) => tell(id), testID: "choice" } as never)); p.press("المحافظة"); },
    acts: (p) => p.press("دمشق") },
  { name: "a hint whose time is over (Tooltip)", gone: ["اضغطي مطولاً"],
    starts: (p, h, kit) => { p.show(h(el(kit, "Tooltip"), { label: "اضغطي مطولاً", trigger: "press" } as never, h(p.native.Pressable as never, { testID: "help" } as never, "؟"))); p.press("help"); },
    acts: nothing },
  { name: "the areas of an availability closed (AvailabilityBadge)", gone: ["المزة"],
    starts: (p, h, kit) => { p.show(h(el(kit, "AvailabilityBadge"), { testID: "badge", view: { text: "متوفر في مناطق", meaning: "done", spoken: "متوفر في مناطق", areas: { groups: [{ province: "دمشق", names: ["المزة"] }] } } } as never)); p.press("متوفر في مناطق"); },
    acts: (p) => p.press("إغلاق قائمة المناطق") },
  { name: "a message tapped away (Toast)", gone: ["حُفظ التغيير"],
    starts: (p, h, kit) => { let api: { show: (toast: object) => void } | undefined; const Hand = () => { api = (kit.useToast as unknown as () => typeof api)(); return null; }; p.show(h(el(kit, "ToastProvider"), null as never, h(Hand))); p.act(() => api!.show({ title: "حُفظ التغيير" })); },
    acts: (p) => p.press("حُفظ التغيير") },
  { name: "«متابعة التعديل»: the question gives its place back to the changes (PrefDraftFooter)", reads: ["changes-bar"], gone: ["اعتماد والخروج"],
    starts: (p, h, kit) => { changing(p, true, false, (leaving) => h(el(kit, "PrefDraftFooter"), { changes: 2, onReview: nothing, onDiscard: nothing, apply: async () => {}, leaving, onLeft: nothing, onStay: nothing } as never)) },
    acts: turn },
  { name: "the last change taken back: the foot leaves (PrefDraftFooter)", gone: ["prefs-footer"],
    starts: (p, h, kit) => { changing(p, 1, 0, (changes) => h(el(kit, "PrefDraftFooter"), { changes, onReview: nothing, onDiscard: nothing, apply: async () => {}, leaving: false, onLeft: nothing, onStay: nothing } as never)) },
    acts: turn },
  { name: "a screen replaced by the next (ScreenSwap)", reads: ["السلة"], gone: ["المنتجات"],
    starts: (p, h, kit) => { changing(p, "المنتجات", "السلة", (at) => h(el(kit, "ScreenSwap"), { screenKey: at, kind: "forward" } as never, text(p, at))) },
    acts: turn },
  { name: "a panel of the stage turned (HeroStage)", gone: ["لوحة ١"],
    starts: (p, h, kit) => { const panel = (id: string) => ({ id, label: id, accent: "#000", render: () => text(p, "لوحة " + id) }); changing(p, 0, 1, (index) => h(p.use<Kit>("packages/naturecare-ui/src/HeroStage").HeroStage as never, { panels: [panel("١"), panel("٢")], index, onStep: nothing, autoplay: false } as never)) },
    acts: turn },
  { name: "a prize window closed (Celebration)", gone: ["ربحتِ هدية"],
    starts: (p, h, kit) => { changing(p, true, false, (visible) => h(el(kit, "Celebration"), { visible, eyebrow: "مبروك", title: "ربحتِ هدية", art: null, primary: { label: "استلام الجائزة", onPress: nothing }, onClose: nothing } as never)) },
    acts: turn },
  { name: "the mark that says it is done (AnimatedLogo)", told: ["done"],
    starts: (p, h, kit, tell) => { changing(p, "fetch", "done", (variant) => h(el(kit, "AnimatedLogo"), { variant, label: "تم", onDone: () => tell("done") } as never)) },
    acts: turn },
  { name: "the mark that has opened (AnimatedLogo)", told: ["settled"],
    starts: (p, h, kit, tell) => { changing(p, false, true, (on) => on ? h(el(kit, "AnimatedLogo"), { label: "الشعار", onSettled: () => tell("settled") } as never) : null) },
    acts: turn },
  { name: "a person who has joined (PeopleRow)", told: ["entered"],
    starts: (p, h, kit, tell) => { changing(p, null as string | null, "b", (entering) => h(el(kit, "PeopleRow"), { people: [{ key: "a", initials: "س" }, { key: "b", initials: "ه" }], label: "شخصان", entering, onEntered: () => tell("entered") } as never)) },
    acts: turn },
  { name: "the next picture of the deck (SwipeDeck)", told: ["1"],
    starts: (p, h, kit, tell) => p.show(h(p.use<Kit>("packages/naturecare-ui/src/SwipeDeck").SwipeDeck as never, { count: 3, index: 0, onIndex: (at: number) => tell(String(at)), onOpen: nothing, renderItem: (at: number) => text(p, "صورة " + at), labelOf: (at: number) => "صورة " + at, height: 300 } as never)),
    acts: (p) => p.fire("onAccessibilityAction", { nativeEvent: { actionName: "increment" } }) },
  { name: "the next card in the middle, with its own action (CardGallery)", reads: ["طلب ب"],
    starts: (p, h) => {
      const Page = () => {
        const [focus, setFocus] = p.React.useState("أ");
        return h(p.use<Kit>("packages/naturecare-ui/src/CardGallery").CardGallery as never, { items: ["أ", "ب", "ج"], keyOf: (one: string) => one, focus, onFocus: setFocus, renderCard: (one: string) => text(p, "بطاقة " + one), renderBackdrop: () => null,
          footer: (one: string) => text(p, "طلب " + one), backdropFallback: null, page: "#ffffff", bleed: 0, hint: { one: "", many: "" }, steps: { next: "", previous: "" }, onOpen: nothing, labelOf: (one: string) => one, toolbar: ({ next }: { next?: () => void }) => h(p.native.Pressable as never, { testID: "next", onPress: next } as never) } as never);
      };
      p.show(h(Page)); p.layout(400);
    },
    acts: (p) => p.press("next") },
];
endsDone(kitEndings);
// An iPhone's entrance too: until 22 December 2026 only Android's had a deadline of its own.
for (const platform of ["android", "ios"] as const) endsDone([
  { name: `a screen that arrives, ${platform} (ScreenTransition)`, reads: ["السلة"],
    starts: (p, h, kit) => changing(p, "المنتجات", "السلة", (at) => h(el(kit, "ScreenTransition"), { kind: "forward", transitionKey: at } as never, text(p, at))),
    acts: turn },
], {}, { platform });

// ---- The marketer's own. Their animations run in Reanimated, on the phone's native side: the value is there at once in
// this rig, and what waits for its end is told after the animation's time, or never when it is lost.
const live = "apps/marketer/src/live/";
const stands = {
  "@react-native-async-storage/async-storage": { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, multiGet: async () => [] } },
  [live + "api.ts"]: { service: {}, ServerError: class extends Error {}, catalogueOrigin: "https://example.test" },
  [live + "supabase.ts"]: { supabase: {} },
  "apps/marketer/src/sound/SoundProvider.tsx": { useSound: () => nothing, useSoundEnabled: () => true, SoundProvider: "SoundProvider" },
  [live + "otpService.ts"]: { otp: { start: async () => ({}) } },
  [live + "transitionAccess.ts"]: { firstScreen: async () => ({ enabled: false, smart: false }), transitionEnabled: async () => false, channel: "x" },
};
const own = <T,>(p: Phone, file: string) => { p.use("apps/marketer/src/design/Theme"); return p.use<Kit>(live + file) as unknown as T; };
const rect = { x: 0, y: 0, width: 300, height: 400 };
const marketerEndings: Ending[] = [
  { name: "sign-in turned to «نسيتِ كلمة المرور؟» (AuthPages)", gone: ["مسوّقة جديدة؟"],
    starts: (p, h) => p.show(h(own<{ AuthPages: never }>(p, "AuthPages").AuthPages, { busy: false, error: "", onLogin: nothing, onRegistered: async () => true, onReset: async () => true } as never)),
    acts: (p) => p.press("نسيتِ كلمة المرور؟") },
  { name: "the prize chest opened (WheelGift)", told: ["settled"],
    starts: (p, h, kit, tell) => { changing(p, undefined as string | undefined, "d1", (draw) => h(own<{ WheelGift: never }>(p, "plus/WheelGift").WheelGift, { choice: false, draw, disabled: false, onOpen: nothing, onSettled: () => tell("settled"), skip: false, sound: false } as never)) },
    acts: turn },
  { name: "the wheel stopped on her prize (RewardWheelDial)", told: ["settled"], ms: 4200,
    starts: (p, h, kit, tell) => {
      const prizes = ["a", "b", "c"].map((id) => ({ id, kind: "points", label: "نقاط " + id, value: 5, remaining: 3, weight: 1 }));
      // Her page draws itself again once the wheel has stopped, as the prize's card opens (the rig reads a style then).
      const Dial = ({ draw }: { draw: object | null }) => { const [over, setOver] = p.React.useState(false); return h(own<{ RewardWheelDial: never }>(p, "plus/RewardWheelDial").RewardWheelDial, { prizes, draw, skip: false, sound: false, disabled: over, onSettled: () => { tell("settled"); setOver(true); } } as never); };
      changing(p, null as object | null, { id: "d1", prize_id: "b" }, (draw) => h(Dial, { draw }));
    },
    acts: turn },
  { name: "a product that flew to the cart (CartFly)", told: ["landed"],
    starts: (p, h, kit, tell) => { const flight = { origin: { x: 1, y: 2, size: 50 }, x: 200, y: 20 }, done = () => tell("landed"); changing(p, false, true, (on) => on ? h(own<{ CartFly: never }>(p, "storefront/CartFly").CartFly, { flight, done } as never) : null) },
    acts: turn },
  { name: "the wallet's composer closed (ComposerFrame)", told: ["exited"],
    starts: (p, h, kit, tell) => { const exited = () => tell("exited"); changing(p, true, false, (visible) => h(own<{ ComposerFrame: never }>(p, "screens/wallet/ComposerFrame").ComposerFrame, { visible, origin: { ...rect, root: { w: 360, h: 700 } }, onExited: exited, title: "قبض", hero: null, steps: ["المبلغ"], step: 0, footer: null, onClose: nothing, busy: false, front: null } as never, text(p, "المبلغ"))) },
    acts: turn },
  { name: "the way into Plus (PortalFlight)", told: ["covered", "landed"],
    starts: (p, h, kit, tell) => { const plan = { id: 1, dir: "open", logoFrom: rect, logoTo: rect, wordFrom: rect, wordTo: rect, veilFrom: rect, veilTo: rect }; changing(p, false, true, (on) => on ? h(own<{ PortalFlight: never }>(p, "plus/portal/PortalFlight").PortalFlight, { plan, onCovered: () => tell("covered"), onLanded: () => tell("landed") } as never) : null) },
    acts: turn },
  { name: "the full-screen viewer closed (Gallery)", gone: ["media-viewer"],
    starts: (p, h) => { const media = ["a", "b"].map((id) => ({ id, kind: "image", url: `https://example.test/${id}.jpg` })); p.show(h(own<{ Gallery: never }>(p, "storefront/Gallery").Gallery, { product: { id: "p", name: "زيت", media }, height: 300, reduced: false } as never)); p.press("فتح المعاينة بملء الشاشة"); },
    acts: (p) => p.press("إغلاق المعاينة") },
  { name: "the next picture in the viewer (Gallery)",
    starts: (p, h) => { const media = ["a", "b"].map((id) => ({ id, kind: "image", url: `https://example.test/${id}.jpg` })); p.show(h(own<{ Gallery: never }>(p, "storefront/Gallery").Gallery, { product: { id: "p", name: "زيت", media }, height: 300, reduced: false } as never)); p.press("فتح المعاينة بملء الشاشة"); },
    acts: (p) => p.press("الوسيط التالي") },
];
endsDone(marketerEndings, stands);
