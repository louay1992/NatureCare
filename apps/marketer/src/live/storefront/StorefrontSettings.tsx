import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { PlatformNote, useDraft } from "@naturecare/ui";
import { BellRing, Check, ChevronLeft, CircleDollarSign, ClipboardList, Coins, Hand, HandCoins, House, LayoutGrid, LayoutList, MapPin, Megaphone,
  Navigation, PanelBottom, Rows3, ShoppingBag, Smartphone, Sparkles, StickyNote, Tag, Target, Truck, UserRound, Vibrate, Volume2, Wallet, WalletCards, Music, type LucideIcon } from "lucide-react-native";
import { Banner, Txt } from "../../design/kit";
import { usePalette, themedStyles } from "../../design/Theme";
import { continuous, font, motion, radius, space, touch } from "../../design/tokens";
import { pressTint } from "../../design/press";
import { useNotify } from "../../design/Feedback";
import { pushStatus } from "../../design/icons/signals";
import { PrefChoice, PrefGroup, PrefSections, PrefSwitch, type PrefSectionItem } from "./PrefRows";
import { priceDisplayLabels, type PriceDisplay } from "./pricing";
import type { Place } from "../model";
import type { PickupPreference } from "./fulfilment";
import { cartIcons, homeTaskKinds, homeTaskLabels, readStorefrontOptions, tabModes, transitions, type HomeTaskKind, type StorefrontOptions } from "./preferences";
import { push } from "../push";
import { tracking, trackingSupported } from "../tracking";
import { trackingNoteBody } from "./trackingNote";
import { notificationProblem } from "../notificationProblem";
import { BottomNav, type Tab } from "./BottomNav";
import { SearchSelect } from "./SearchSelect";
import { rtlRow } from "./controls";
import { DraftSheet } from "./DraftSheet";
import { InvestLayoutChoice, RewardsLayoutChoice } from "../plus/RewardsLayoutPreview";
import { storefrontFields } from "./draftFields";
import { soundLevels, soundStyles, type SoundLevel, type SoundStyle } from "@naturecare/ui";
import { previewSound } from "../../sound/SoundProvider";

type SectionKey = "display" | "home" | "navigation" | "tracking" | "pickup";
const sections: PrefSectionItem<SectionKey>[] = [
  { key: "display", title: "العرض", icon: LayoutList },
  { key: "home", title: "الرئيسية", icon: House },
  { key: "navigation", title: "التنقل والحركة", short: "التنقل", icon: Navigation },
  { key: "tracking", title: "متابعة التوصيل", short: "التوصيل", icon: Truck },
  { key: "pickup", title: "القبض", icon: Wallet },
];
/** The preferences each section edits: a section holding any of them pending carries a gold dot on its tile. */
const sectionFields: Record<SectionKey, (keyof StorefrontOptions)[]> = {
  display: ["priceDisplay", "orderDensity", "rewardsLayout", "investLayout", "accountLayout", "pausePromotions", "autofillFromBalance"],
  home: ["homeTaskKinds", "homePickupShortcut"],
  navigation: ["haptics", "sound", "soundStyle", "navSwipe", "tabMode", "transition", "cartIcon"],
  tracking: ["liveTracking", "trackingProfit", "trackingNotes"],
  pickup: ["pickup"],
};
const taskIcons: Record<HomeTaskKind, LucideIcon> = { pricing: Coins, followup: ClipboardList, pickup: HandCoins, points: Target };

export function StorefrontSettings({ current, areas, save, close }: {
  current: StorefrontOptions;
  areas: Place[];
  save: (value: StorefrontOptions) => Promise<void>;
  close: () => void;
}) {
  const styles = useStyles();
  const color = usePalette();
  const [section, setSection] = useState<SectionKey>("display");
  const [tab, setTab] = useState<Tab>("home");
  const fields = useMemo(() => storefrontFields(areas), [areas]);
  const prefs = useDraft(current, fields, { save, fallbackError: "تعذّر حفظ التفضيلات على الجهاز. حاولي مجدداً." });
  const { draft, busy } = prefs;
  const edit = prefs.set;
  function pickup(mode: PickupPreference["mode"]) {
    edit({ ...draft, pickup: { mode, area: mode === "fixed" ? (draft.pickup.area ?? areas[0]?.id) : undefined } });
  }
  const pickSection = (key: SectionKey) => setSection(key);
  const set = (patch: Partial<StorefrontOptions>) => edit({ ...draft, ...patch });
  return (
    <DraftSheet expanded title="تفضيلات العرض" draft={prefs} onClose={close} applyTitle="اعتماد التفضيلات"
      idle="تُجمع اختياراتك هنا، ولا يُعتمد شيء قبل مراجعة التغييرات.">
      <PrefSections value={section} onChange={pickSection}
        items={sections.map((item) => ({ ...item, dot: prefs.changes.some((change) => (sectionFields[item.key] as string[]).includes(change.key)) }))} />
      <Animated.View key={section} entering={FadeInUp.duration(motion.base).reduceMotion(ReduceMotion.System)} style={styles.sectionBody}>
      {section === "display" && <>
        <PrefGroup title="الكتالوج والطلبات">
          <PrefChoice icon={Tag} title="صيغة السعر في الكتالوج" value={draft.priceDisplay} disabled={busy} onChange={(priceDisplay) => set({ priceDisplay })}
            options={(["piece", "customer"] as PriceDisplay[]).map((key) => ({ key, label: priceDisplayLabels[key] }))} />
          <PrefChoice icon={Rows3} title="بطاقات الطلبات" detail="المختصرة توفّر المساحة، والتفصيلية تعرض المنتجات والمبالغ." value={draft.orderDensity} disabled={busy}
            onChange={(orderDensity) => set({ orderDensity })} options={[{ key: "compact", label: "مختصرة" }, { key: "detailed", label: "تفصيلية" }]} />
        </PrefGroup>
        <PrefGroup title="متجر المكافآت">
          <RewardsLayoutChoice value={draft.rewardsLayout} disabled={busy} onChange={(rewardsLayout) => set({ rewardsLayout })} />
        </PrefGroup>
        <PrefGroup title="الاستثمار">
          <InvestLayoutChoice value={draft.investLayout} disabled={busy} onChange={(investLayout) => set({ investLayout })} />
        </PrefGroup>
        <PrefGroup title="حسابي والإعلانات">
          <PrefChoice icon={UserRound} title="ترتيب حسابي" value={draft.accountLayout} disabled={busy} onChange={(accountLayout) => set({ accountLayout })}
            options={[{ key: "profile", label: "الملف أولاً" }, { key: "shortcuts", label: "الاختصارات أولاً" }]} />
          <PrefSwitch icon={Megaphone} title="تحريك الإعلانات تلقائياً" detail="تتبدّل بطاقات العروض في الرئيسية وحدها." value={!draft.pausePromotions} disabled={busy}
            onChange={(enabled) => set({ pausePromotions: !enabled })} />
        </PrefGroup>
        <PrefGroup title="الدفع من الرصيد">
          <PrefSwitch icon={WalletCards} title="تعبئة اسمي ورقمي عند الطلب من رصيدي" value={draft.autofillFromBalance} disabled={busy}
            detail="مطفأ افتراضياً: قد تدفعين من رصيدك ويستلم شخص آخر. تُعبّأ الحقول الفارغة فقط وتبقى قابلة للتعديل."
            onChange={(autofillFromBalance) => set({ autofillFromBalance })} />
        </PrefGroup>
      </>}
      {section === "home" && <>
        <PrefGroup title="مهام الرئيسية" caption="يعرض العدّاد إجمالي ما يحتاج متابعتك، وتبقى التفاصيل في الإشعارات والطلبات.">
          {homeTaskKinds.map((kind) => <PrefSwitch key={kind} icon={taskIcons[kind]} title={homeTaskLabels[kind]} value={draft.homeTaskKinds.includes(kind)} disabled={busy}
            onChange={(enabled) => set({ homeTaskKinds: enabled ? [...draft.homeTaskKinds, kind] : draft.homeTaskKinds.filter((item) => item !== kind) })} />)}
        </PrefGroup>
        <PrefGroup title="الاختصارات">
          <PrefSwitch icon={HandCoins} title="اختصار طلبات القبض في الرئيسية" value={draft.homePickupShortcut} disabled={busy}
            onChange={(homePickupShortcut) => set({ homePickupShortcut })} />
        </PrefGroup>
      </>}
      {section === "navigation" && <>
        <PrefGroup title="التفاعل" caption="يبقى التنقل بالضغط متاحاً دائماً. يعمل السحب مع المؤشر الدائري.">
          <PrefSwitch icon={Vibrate} title="الاهتزاز عند التفاعل" value={draft.haptics} disabled={busy} onChange={(haptics) => set({ haptics })} />
          <PrefSwitch icon={Hand} title="السحب بين التبويبات" value={draft.navSwipe} disabled={busy} onChange={(navSwipe) => set({ navSwipe })} />
        </PrefGroup>
        <PrefGroup title="الأصوات" caption="لا تُسمع في وضع الصامت ولا والتطبيق في الخلفية، ولا توقف ما يُشغَّل على الهاتف.">
          <PrefChoice icon={Volume2} title="أصوات التفاعل" detail="«اللحظات المهمة»: الطلب والتسليم والعمولة والأهداف والتنبيهات والأخطاء. «كاملة» تضيف اللمسات والتقليب والخطوات."
            value={draft.sound} disabled={busy} onChange={(sound) => { set({ sound }); if (sound !== "off") previewSound(draft.soundStyle, sound === "full" ? "tap" : "bell_new"); }}
            options={(Object.keys(soundLevels) as SoundLevel[]).map((key) => ({ key, label: soundLevels[key] }))} />
          {draft.sound !== "off" && <PrefChoice icon={Music} title="طابع الأصوات" detail="«زمرّد» هادئ من خشب وزجاج، و«ذهب» حماسي بلمعات ونفخات." value={draft.soundStyle} disabled={busy}
            onChange={(soundStyle) => { set({ soundStyle }); previewSound(soundStyle, "send"); }}
            options={(Object.keys(soundStyles) as SoundStyle[]).map((key) => ({ key, label: soundStyles[key] }))} />}
        </PrefGroup>
        <PrefGroup title="القائمة السفلية">
          <PrefChoice icon={PanelBottom} title="شكل القائمة" value={draft.tabMode} disabled={busy} onChange={(tabMode) => set({ tabMode })}
            options={(Object.keys(tabModes) as StorefrontOptions["tabMode"][]).map((key) => ({ key, label: tabModes[key] }))} />
          <View style={styles.preview}>
            <BottomNav mode={draft.tabMode} swipeEnabled={draft.navSwipe} selected={tab} select={setTab} newOrder={() => setTab("products")} orderDisabled={busy} disabled={busy} attention={false} />
          </View>
        </PrefGroup>
        <PrefGroup title="الحركة والأيقونات">
          <PrefChoice icon={Sparkles} title="حركة التنقل" value={draft.transition} disabled={busy} onChange={(transition) => set({ transition })}
            options={(Object.keys(transitions) as StorefrontOptions["transition"][]).map((key) => ({ key, label: transitions[key] }))} />
          <PrefChoice icon={ShoppingBag} title="أيقونة السلة" value={draft.cartIcon} disabled={busy} onChange={(cartIcon) => set({ cartIcon })}
            options={(Object.keys(cartIcons) as StorefrontOptions["cartIcon"][]).map((key) => ({ key, label: cartIcons[key] }))} />
        </PrefGroup>
      </>}
      {/* The browser: where the lock-screen card and the widget live, instead of switches that control nothing. Android is
          named only to an Android visitor. The phones keep their switches whatever the build carries. */}
      {section === "tracking" && Platform.OS === "web" && <PlatformNote testID="tracking-elsewhere" tone="brand" icon={<Truck size={22} color={color.brand} aria-hidden />}
        title="متابعة التوصيل على شاشة القفل"
        body={trackingNoteBody(typeof navigator === "undefined" ? undefined : navigator.userAgent)}
        steps={["تتغيّر حالة الطلب في بطاقته في «طلباتي» لحظة تغيّرها.", "افتحي الطلب لتري مراحل التوصيل والكابتن والملاحظة."]} />}
      {section === "tracking" && Platform.OS !== "web" && <>
        <PrefGroup title="متابعة التوصيل على الهاتف" caption="تبدأ المتابعة عند قيد التوصيل. المبالغ مخفية افتراضياً، ويخفيها قفل المحفظة أو إخفاء الأرصدة.">
          <PrefSwitch icon={Smartphone} title="بطاقة مباشرة على شاشة القفل" value={draft.liveTracking} disabled={busy} onChange={(liveTracking) => set({ liveTracking })} />
          <PrefSwitch icon={CircleDollarSign} title="إظهار ربح الطلب خارج التطبيق" value={draft.trackingProfit} disabled={busy} onChange={(trackingProfit) => set({ trackingProfit })} />
          <PrefSwitch icon={StickyNote} title="إظهار ملاحظة التوصيل خارج التطبيق" detail="قد تحتوي تفاصيل خاصة، ويمنعها قفل التطبيق." value={draft.trackingNotes} disabled={busy}
            onChange={(trackingNotes) => set({ trackingNotes })} />
        </PrefGroup>
        {trackingSupported && <PrefGroup title="على هذا الهاتف">
          <PrefAction icon={BellRing} title="تفعيل إشعارات التوصيل" doneTitle="فُعّلت إشعارات التوصيل على هذا الهاتف" disabled={busy}
            run={enableDeliveryAlerts} />
          <PrefAction icon={LayoutGrid} title="إضافة ويجيت التوصيل للشاشة الرئيسية" doneTitle="أكّدي الإضافة في نافذة الهاتف" disabled={busy}
            run={() => tracking.pinWidget()} />
        </PrefGroup>}
      </>}
      {section === "pickup" && <PrefGroup title="طلبات القبض" caption="المنطقة المقترحة تُعبّأ تلقائياً عند إنشاء طلب قبض، ويمكنك تغييرها دائماً.">
        <PrefChoice icon={MapPin} title="اقتراح منطقة القبض" value={draft.pickup.mode} disabled={busy} onChange={pickup}
          options={[{ key: "last", label: "آخر منطقة" }, { key: "fixed", label: "منطقة ثابتة", disabled: !areas.length }, { key: "none", label: "بلا اقتراح" }]} />
        {draft.pickup.mode === "fixed" && <View style={styles.inset}><SearchSelect label="منطقة القبض الثابتة" value={draft.pickup.area ?? ""} options={areas} disabled={busy}
          onChange={(area) => set({ pickup: { mode: "fixed", area } })} /></View>}
      </PrefGroup>}
      </Animated.View>
      <Pressable accessibilityRole="button" accessibilityLabel="استعادة الافتراضي" accessibilityHint="تعود الخيارات إلى الافتراضي ولا تُحفظ حتى تعتمديها" disabled={busy}
        onPress={() => edit({ ...readStorefrontOptions(), accountCard: draft.accountCard, categoryLayout: draft.categoryLayout })} style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}>
        <Txt kind="small" tone="brand" style={styles.resetText}>استعادة الافتراضي</Txt>
      </Pressable>
    </DraftSheet>
  );
}

/** «تفعيل إشعارات التوصيل»: whatever the answer, the shared status is read again, so the account's notifications row and
 *  the header bell show the real binding at once. A refusal reaches PrefAction in words she can act on. */
async function enableDeliveryAlerts() {
  try {
    await push.enable();
  } catch (problem) {
    throw Error(notificationProblem(problem));
  } finally {
    await push.status().then(pushStatus.set).catch(() => {});
  }
}

/** An action on this phone (Android only: the section exists where the tracking module does). It waits with a spinner
 *  in place of the chevron and refuses a second tap while it runs; success says so under its title, with the success
 *  haptic; a failure says why, in danger, with a retry. */
function PrefAction({ icon: Icon, title, doneTitle, disabled, run }: { icon: LucideIcon; title: string; doneTitle: string; disabled?: boolean; run: () => Promise<unknown> }) {
  const color = usePalette();
  const styles = useStyles();
  const notify = useNotify();
  const [phase, setPhase] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const [problem, setProblem] = useState("");
  const running = useRef(false);
  const start = async () => {
    if (running.current) return;
    running.current = true;
    setPhase("busy");
    setProblem("");
    try {
      await run();
      setPhase("done");
      notify(true);
    } catch (error) {
      setPhase("failed");
      setProblem((error as Error)?.message || "تعذّر إكمال الإجراء. أعيدي المحاولة.");
      notify(false);
    } finally {
      running.current = false;
    }
  };
  const waiting = phase === "busy";
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ busy: waiting, disabled: disabled || waiting }}
      aria-busy={waiting} aria-disabled={!!(disabled || waiting)} disabled={disabled || waiting}
      onPress={() => void start()} style={({ pressed }) => [styles.action, pressTint(pressed, color.surfaceAlt), disabled && { opacity: 0.6 }]}>
      <View style={styles.actionIcon}><Icon size={18} color={color.brand} aria-hidden /></View>
      <View style={styles.actionBody}>
        <Txt style={styles.actionText}>{title}</Txt>
        {phase === "done" && <Txt kind="caption" tone="success" accessibilityLiveRegion="polite">{doneTitle}</Txt>}
      </View>
      {waiting ? <ActivityIndicator color={color.brand} />
        : phase === "done" ? <Check size={18} strokeWidth={2.4} color={color.success} aria-hidden />
          : <ChevronLeft size={18} color={color.inkSoft} aria-hidden />}
    </Pressable>
    {phase === "failed" && <View style={styles.inset}>
      <Banner tone="danger" message={problem} action={{ title: "إعادة المحاولة", onPress: () => void start() }} />
    </View>}
  </View>;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  sectionBody: { gap: space.lg },
  reset: { alignSelf: "center", minHeight: touch, justifyContent: "center", paddingHorizontal: space.md },
  resetText: { fontFamily: font.bold, textDecorationLine: "underline" },
  preview: { paddingHorizontal: space.sm, paddingBottom: space.sm },
  inset: { paddingHorizontal: space.md, paddingBottom: space.md },
  action: { ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.md, paddingVertical: space.sm },
  actionIcon: { width: 34, height: 34, borderRadius: radius.sm, ...continuous, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  actionBody: { flex: 1, minWidth: 0, gap: 1 },
  actionText: { fontFamily: font.bold },
}));
