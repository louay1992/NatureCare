// «أساسيات»: a review gallery of the shared NatureCare kit inside the captain app. Built only with
// EXPO_PUBLIC_KIT_GALLERY=1 (index.ts); Metro replaces it with an empty module in every other bundle.
import React, { useCallback, useState } from "react";
import { Image, Platform, Pressable, ScrollView, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import { AnimatedLogo, CategoryCircles, ChangeRow, ChangesBar, ChoiceCards, CustomerChannelMark, DuplicateMark, PromoBanner, MeaningBadge, NoteCounter, TrustedMark, NatureCareUIProvider, ScreenTransition, SkeletonList, Stepper, ToastProvider, Tooltip, useDraft, useToast,
  type DraftField, type HapticHandler, type TransitionKind, type UITheme } from "@naturecare/ui";
import { SwipeConfirm } from "@naturecare/ui/src/SwipeConfirm";
import { RingCard, type RingCardOffer } from "@naturecare/ui/src/RingCard";
import { RingLeaf } from "@naturecare/ui/src/RingLeaf";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { palettes } from "../ui/palettes";
import { UiContext } from "../ui/primitives";

const steps = ["المستلم", "المبلغ", "المراجعة", "الإرسال"];
const kinds: TransitionKind[] = ["forward", "back", "fade", "expand", "rise", "pop"];
type Prefs = { sound: boolean; map: "light" | "dark"; zones: string[] };
const prefsFields: DraftField<Prefs>[] = [
  { key: "sound", label: "صوت الطلب الجديد", show: (v) => (v.sound ? "مفعّل" : "متوقف") },
  { key: "map", label: "الخريطة", show: (v) => (v.map === "light" ? "فاتحة" : "داكنة") },
  { key: "zones", label: "المناطق", compare: "set", show: (v) => v.zones.join("، ") || "لا شيء" },
];

function Gallery() {
  const toast = useToast();
  const [step, setStep] = useState(1);
  const [pay, setPay] = useState<"cash" | "shamcash" | "off">("cash");
  const [kind, setKind] = useState<TransitionKind>("forward");
  const [key, setKey] = useState(0);
  const [logoKey, setLogoKey] = useState(0);
  const [dupKey, setDupKey] = useState(0);
  const [notes, setNotes] = useState<Record<string, number>>({ 5000: 12, 500: 3 });
  const [applied, setApplied] = useState<Prefs>({ sound: true, map: "light", zones: ["المزة", "كفرسوسة"] });
  const prefs = useDraft(applied, prefsFields, { save: async (next) => setApplied(next) });
  const button = (label: string, onPress: () => void, testID?: string) => (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: "center",
      backgroundColor: pressed ? "#0b3a21" : "#0f4a2b", transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Text style={{ color: "#fffaf0", fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
  const title = (t: string) => <Text style={{ fontSize: 17, fontWeight: "700", color: "#14301f", textAlign: "right", marginTop: 8 }}>{t}</Text>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#f7f8f3" }} contentContainerStyle={{ padding: 16, gap: 14 }}>
      {title("اسحب للتأكيد")}
      <SwipeSamples />
      {title("بطاقة الطلب السريع")}
      <RingSamples />
      {title("الشعار المتحرك")}
      <View style={{ flexDirection: "row-reverse", gap: 16, alignItems: "center", justifyContent: "center" }}>
        <AnimatedLogo key={"a" + logoKey} size={120} mode="intro" testID="kit-logo-intro" />
        <AnimatedLogo key={"b" + logoKey} size={120} mode="wait" image={require("../../assets/captain-512.png")} testID="kit-logo-handover" />
      </View>
      {button("إعادة تشغيل الشعار", () => setLogoKey(k => k + 1), "kit-replay-logo")}
      {title("الرسائل المنبثقة")}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {button("تم الحفظ", () => toast.show({ title: "حُفظت المسودة", message: "تجدها في مركز العمليات", meaning: "done" }), "kit-toast-done")}
        {button("تنبيه", () => toast.show({ title: "العهدة المتاحة أقل من المبلغ", meaning: "attention" }), "kit-toast-attention")}
        {button("مشكلة مع إجراء", () => toast.show({ title: "تعذّر الإرسال", message: "انقطع الاتصال قبل الرد", meaning: "problem", action: { label: "إعادة", onPress: () => {} } }), "kit-toast-problem")}
        {button("معلومة", () => toast.show({ title: "وصل طلب جديد إلى منطقتك", meaning: "info" }), "kit-toast-info")}
      </View>
      {title("التلميحات")}
      <View style={{ flexDirection: "row-reverse", gap: 12 }}>
        <Tooltip label="المبلغ المحجوز لتحويلات لم يؤكدها المستلم بعد" trigger="press">
          <Pressable testID="kit-tooltip" accessibilityRole="button" accessibilityLabel="ما المحجوز؟" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#dcedf4", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#1f5f7a", fontWeight: "700" }}>i</Text>
          </Pressable>
        </Tooltip>
      </View>
      {title("مؤشر الخطوات")}
      <Stepper steps={steps} current={step} onStep={setStep} />
      <View style={{ flexDirection: "row-reverse", gap: 8 }}>
        {button("التالي", () => setStep(s => Math.min(steps.length - 1, s + 1)), "kit-step-next")}
        {button("السابق", () => setStep(s => Math.max(0, s - 1)), "kit-step-back")}
      </View>
      {title("عدّاد الأوراق")}
      <View style={{ backgroundColor: "#fff", borderRadius: 17, paddingHorizontal: 12 }}>
        <NoteCounter testID="kit-notes" notes={[5000, 2000, 1000, 500]} counts={notes} onChange={(note, n) => setNotes((was) => ({ ...was, [note]: n }))} format={(n) => n.toLocaleString("en-US")} />
      </View>
      {title("الشارات (أربعة معانٍ)")}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        <MeaningBadge label="مُسلَّم" meaning="done" icon />
        <MeaningBadge label="يحتاج متابعة" meaning="attention" icon />
        <MeaningBadge label="ملغى" meaning="problem" icon />
        <MeaningBadge label="قيد التوصيل" meaning="info" icon />
      </View>
      {title("الطلب المكرر والزبون الموثوق")}
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
          <DuplicateMark key={"d1" + dupKey} orders={[202]} testID="kit-duplicate-chip" />
          <DuplicateMark key={"d2" + dupKey} orders={[202, 205]} testID="kit-duplicate-chip-two" />
          <DuplicateMark key={"d3" + dupKey} orders={[202, 205, 230]} testID="kit-duplicate-chip-many" />
        </View>
        <DuplicateMark key={"d4" + dupKey} variant="notice" orders={[202, 205]} canOpen={(n) => n === 202}
          onOpen={(n) => toast.show({ title: "فتح الطلب #" + n, meaning: "info" })} testID="kit-duplicate-notice" />
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
          <TrustedMark key={"t1" + dupKey} trusted testID="kit-trusted-chip" />
        </View>
        <TrustedMark key={"t2" + dupKey} variant="notice" trusted testID="kit-trusted-notice" />
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <CustomerChannelMark key={"c1" + dupKey} customer testID="kit-channel-chip" />
          <CustomerChannelMark key={"c2" + dupKey} variant="icon" customer testID="kit-channel-icon" />
        </View>
        <CustomerChannelMark key={"c3" + dupKey} variant="notice" customer testID="kit-channel-notice" />
        {button("إعادة تشغيل العلامة", () => setDupKey(k => k + 1), "kit-replay-duplicate")}
      </View>
      {title("انتقالات الشاشات")}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {kinds.map(k => button(k, () => { setKind(k); setKey(n => n + 1); }, "kit-transition-" + k))}
      </View>
      <View style={{ height: 120, borderRadius: 16, overflow: "hidden", backgroundColor: "#ecf0e5" }}>
        <ScreenTransition kind={kind} transitionKey={key}>
          <View style={{ flex: 1, margin: 12, borderRadius: 14, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#14301f", fontWeight: "700" }}>{kind}</Text>
          </View>
        </ScreenTransition>
      </View>
      {title("اختيار من بطاقات")}
      <ChoiceCards label="طريقة الدفع" value={pay} onChange={setPay} testID="kit-choice" options={[
        { key: "cash", title: "نقداً عند الاستلام", detail: "يدفع الزبون للكابتن عند التسليم." },
        { key: "shamcash", title: "شام كاش", detail: "عند الاستلام أو دفع مسبق.", note: "إضافة 1,500 ل.س" },
        { key: "off", title: "خيار غير متاح", disabled: true, reason: "غير متاح حالياً" },
      ]} />
      {title("شريط التغييرات")}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {button("الصوت", () => prefs.set((v) => ({ ...v, sound: !v.sound })), "kit-draft-sound")}
        {button("الخريطة", () => prefs.set((v) => ({ ...v, map: v.map === "light" ? "dark" : "light" })), "kit-draft-map")}
        {button("ترتيب المناطق", () => prefs.set((v) => ({ ...v, zones: [...v.zones].reverse() })), "kit-draft-zones")}
      </View>
      {prefs.changes.map((change, index) => <ChangeRow key={change.key} change={change} index={index} onUndo={prefs.undo} />)}
      <ChangesBar count={prefs.count} onDiscard={prefs.discard} onReview={() => void prefs.apply()}
        idle={<Text style={{ color: "#4a6253", textAlign: "center" }}>لا تغييرات بعد (ترتيب المناطق وحده ليس تغييراً)</Text>} />
      {title("دوائر التصنيفات والبانر")}
      <CircleSamples />
      {title("هياكل التحميل")}
      <SkeletonList count={2} />
    </ScrollView>
  );
}

// The catalogue's entry pieces: a banner and a row of category circles (choose one, then another: the ring moves).
function CircleSamples() {
  const [chosen, setChosen] = useState("a");
  const dot = (tint: string) => <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: tint }} />;
  return (
    <View style={{ gap: 12 }}>
      <PromoBanner testID="kit-banner" eyebrow="حملة" title="مختارات العناية اليومية" body="منتجات مختارة من الكتالوج" action="اكتشفي المجموعة" height={200}
        art={<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>{dot("#d4aa5c")}</View>} onPress={() => setChosen("a")} />
      <CategoryCircles testID="kit-circles" label="التصنيفات" selected={chosen} onSelect={(key) => { if (key !== "more") setChosen(key); }} items={[
        { key: "a", label: "التنحيف", art: dot("#5aa51e") }, { key: "b", label: "العناية بصحة الفم والأسنان", art: dot("#1f5f7a") },
        { key: "c", label: "المكياج", art: dot("#a8321f") }, { key: "d", label: "الواقي الشمسي", art: dot("#9a5b00") },
        { key: "more", label: "المزيد", art: dot("#0f4a2b"), action: true },
      ]} />
    </View>
  );
}

// The swipe's haptics through the captain's preference, as DeliveryConfirm plays them (the kit's HapticHandler).
function useSwipeHaptic(): HapticHandler {
  const { prefs } = React.useContext(UiContext);
  return useCallback((kind) => {
    if (!prefs.haptics || Platform.OS === "web") return;
    void (kind === "selection" ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => {});
  }, [prefs.haptics]);
}

// The swipe in each captain theme, at the large text size, idle, pending and disabled (as KitBridge maps them).
function SwipeSamples() {
  const [pending, setPending] = useState<string | null>(null);
  const haptic = useSwipeHaptic();
  const confirm = (id: string) => { setPending(id); setTimeout(() => setPending(null), 1600); };
  return (
    <View style={{ gap: 12 }}>
      {(["cedar", "night"] as const).map((name) => {
        const c = palettes[name];
        const theme: Partial<UITheme> = { surface: c.card, surfaceAlt: c.soft, ink: c.text, inkSoft: c.muted, line: c.border, brand: c.primary, brandSoft: c.soft,
          onBrand: "#FFFFFF", gold: c.accent, brandFill: c.action, textScale: 1.15 };
        return (
          <NatureCareUIProvider key={name} theme={theme}>
            <View testID={"kit-swipe-" + name} style={{ gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.card }}>
              <SwipeConfirm testID={"kit-swipe-" + name + "-idle"} label="اسحب لتأكيد تسليم المبلغ" pendingLabel="جارٍ التأكيد…" pending={pending === name}
                onHaptic={haptic} onConfirm={() => confirm(name)} />
              <SwipeConfirm testID={"kit-swipe-" + name + "-pending"} label="اسحب لتأكيد التسليم" pendingLabel="جارٍ التأكيد…" pending onConfirm={() => {}} />
              <SwipeConfirm testID={"kit-swipe-" + name + "-off"} label="اسحب لتأكيد التسليم" pendingLabel="" pending={false} disabled onConfirm={() => {}} />
            </View>
          </NatureCareUIProvider>
        );
      })}
    </View>
  );
}

export default function KitGallery() {
  return <GestureHandlerRootView style={{ flex: 1 }}><NatureCareUIProvider><ToastProvider><Gallery /></ToastProvider></NatureCareUIProvider></GestureHandlerRootView>;
}

/** The card of an offer that rings, small and whole, with its question and its end. */
function RingSamples() {
  const [step, setStep] = useState<"rings" | "ask" | "gone">("rings");
  const [small, setSmall] = useState(false);
  const [end] = useState(() => performance.now() + 300000);
  const offers: Record<typeof step, RingCardOffer> = {
    rings: { id: "a", step: "rings", title: "طلب سريع في المزة", text: "أجرتك 30,000 ل.س، بدل 15,000", time: { end, span: 300000 },
      actions: [{ id: "accept", label: "أقبل الطلب", main: true, onPress: () => setStep("gone") }, { id: "ask", label: "أعتذر عنه", onPress: () => setStep("ask") }] },
    ask: { id: "a", step: "ask", title: "تعتذر عن هذا الطلب؟", text: "ينتقل فوراً إلى غيرك، ولا يمكنك التراجع.", time: { end, span: 300000 },
      actions: [{ id: "decline", label: "نعم، أعتذر", onPress: () => setStep("gone") }, { id: "keep", label: "رجوع", main: true, onPress: () => setStep("rings") }] },
    gone: { id: "a", step: "gone", title: "سُحب هذا الطلب", text: "لم يعد متاحاً، ولا شيء عليك.", actions: [] },
  };
  return (
    <View style={{ height: 250, flexDirection: "row-reverse", justifyContent: "center" }} testID="kit-ring">
      <RingLeaf height={40} />
      <RingCard offer={offers[step]} edge="bottom" inset={8} small={small} name="كابتن NatureCare"
        mark={<Image source={require("../../assets/captain-192.png")} style={{ width: 24, height: 24, borderRadius: 7 }} />}
        onSmall={step === "rings" ? () => setSmall(true) : null} onGrow={() => setSmall(false)} onAway={step === "gone" ? () => setStep("rings") : undefined}
        labels={{ small: "صغّر البطاقة", grow: "طلب سريع", pill: "طلب سريع في المزة ينتظر جوابك. اعرضه", open: "افتح الطلب", away: "اضغط للإخفاء", left: () => "" }}
        clock={(ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`} tone={(ms) => (ms > 102000 ? "calm" : ms > 45000 ? "soon" : "late")} />
    </View>
  );
}
