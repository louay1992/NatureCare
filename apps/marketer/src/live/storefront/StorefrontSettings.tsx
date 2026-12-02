import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeInUp, ReduceMotion } from "react-native-reanimated";
import { BellRing, ChevronLeft, CircleDollarSign, ClipboardList, Coins, Hand, HandCoins, House, LayoutGrid, LayoutList, MapPin, Megaphone,
  Navigation, PanelBottom, Rows3, ShoppingBag, Smartphone, Sparkles, StickyNote, Tag, Target, Truck, UserRound, Vibrate, Wallet, WalletCards, type LucideIcon } from "lucide-react-native";
import { Banner, Button, Txt } from "../../design/kit";
import { usePalette, themedStyles } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { PrefChoice, PrefGroup, PrefSections, PrefSwitch, type PrefSectionItem } from "./PrefRows";
import { priceDisplayLabels, type PriceDisplay } from "./pricing";
import type { Place } from "../model";
import type { PickupPreference } from "./fulfilment";
import { cartIcons, homeTaskKinds, homeTaskLabels, readStorefrontOptions, tabModes, transitions, type HomeTaskKind, type StorefrontOptions } from "./preferences";
import { push } from "../push";
import { tracking, trackingSupported } from "../tracking";
import { notificationProblem } from "../notificationProblem";
import { BottomNav, type Tab } from "./BottomNav";
import { SearchSelect } from "./SearchSelect";
import { rtlRow, Sheet, useSheetClose } from "./controls";

type SectionKey = "display" | "home" | "navigation" | "tracking" | "pickup";
const sections: PrefSectionItem<SectionKey>[] = [
  { key: "display", title: "العرض", icon: LayoutList },
  { key: "home", title: "الرئيسية", icon: House },
  { key: "navigation", title: "التنقل والحركة", short: "التنقل", icon: Navigation },
  { key: "tracking", title: "متابعة التوصيل", short: "التوصيل", icon: Truck },
  { key: "pickup", title: "القبض", icon: Wallet },
];
const taskIcons: Record<HomeTaskKind, LucideIcon> = { pricing: Coins, followup: ClipboardList, pickup: HandCoins, points: Target };
// The home tasks are a set: turning one off and on again changes their order, not the choice.
const comparable = (value: StorefrontOptions) => JSON.stringify({ ...value, homeTaskKinds: homeTaskKinds.filter((kind) => value.homeTaskKinds.includes(kind)) });

export function StorefrontSettings({ current, areas, save, close }: {
  current: StorefrontOptions;
  areas: Place[];
  save: (value: StorefrontOptions) => Promise<void>;
  close: () => void;
}) {
  const styles = useStyles();
  const [draft, setDraft] = useState(current);
  const [section, setSection] = useState<SectionKey>("display");
  const [actionError, setActionError] = useState("");
  const [tab, setTab] = useState<Tab>("home");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Closing with choices not applied asks first instead of dropping them silently.
  const [leaving, setLeaving] = useState(false);
  const saving = useRef(false);
  const edit = (next: StorefrontOptions) => { setDraft(next); setLeaving(false); };
  function pickup(mode: PickupPreference["mode"]) {
    edit({ ...draft, pickup: { mode, area: mode === "fixed" ? (draft.pickup.area ?? areas[0]?.id) : undefined } });
  }
  async function apply() {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    try { await save(draft); return true; }
    catch { setError("تعذّر حفظ التفضيلات على الجهاز. حاولي مجدداً."); return false; }
    finally { saving.current = false; setBusy(false); }
  }
  const pickSection = (key: SectionKey) => { setSection(key); setActionError(""); };
  const set = (patch: Partial<StorefrontOptions>) => edit({ ...draft, ...patch });
  const changed = comparable(draft) !== comparable(current);
  const holdClose = () => { if (!changed) return false; setLeaving(true); return true; };
  return (
    <Sheet expanded title="تفضيلات العرض" busy={busy} onClose={close} holdClose={holdClose} footer={<>
      {!!error && <Banner tone="danger" message={error} />}
      {leaving && changed ? <LeaveChoices busy={busy} apply={apply} />
        : <Button title={changed ? "اعتماد التفضيلات" : "لا تغييرات بعد"} loading={busy} disabled={!changed} onPress={() => void apply()} />}
    </>}>
      <PrefSections items={sections} value={section} onChange={pickSection} />
      <Animated.View key={section} entering={FadeInUp.duration(220).reduceMotion(ReduceMotion.System)} style={styles.sectionBody}>
      {section === "display" && <>
        <PrefGroup title="الكتالوج والطلبات">
          <PrefChoice icon={Tag} title="صيغة السعر في الكتالوج" value={draft.priceDisplay} disabled={busy} onChange={(priceDisplay) => set({ priceDisplay })}
            options={(["piece", "customer"] as PriceDisplay[]).map((key) => ({ key, label: priceDisplayLabels[key] }))} />
          <PrefChoice icon={Rows3} title="بطاقات الطلبات" detail="المختصرة توفّر المساحة، والتفصيلية تعرض المنتجات والمبالغ." value={draft.orderDensity} disabled={busy}
            onChange={(orderDensity) => set({ orderDensity })} options={[{ key: "compact", label: "مختصرة" }, { key: "detailed", label: "تفصيلية" }]} />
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
      {section === "tracking" && <>
        <PrefGroup title="متابعة التوصيل على الهاتف" caption="تبدأ المتابعة عند قيد التوصيل. المبالغ مخفية افتراضياً، ويخفيها قفل المحفظة أو إخفاء الأرصدة.">
          <PrefSwitch icon={Smartphone} title="بطاقة مباشرة على شاشة القفل" value={draft.liveTracking} disabled={busy} onChange={(liveTracking) => set({ liveTracking })} />
          <PrefSwitch icon={CircleDollarSign} title="إظهار ربح الطلب خارج التطبيق" value={draft.trackingProfit} disabled={busy} onChange={(trackingProfit) => set({ trackingProfit })} />
          <PrefSwitch icon={StickyNote} title="إظهار ملاحظة التوصيل خارج التطبيق" detail="قد تحتوي تفاصيل خاصة، ويمنعها قفل التطبيق." value={draft.trackingNotes} disabled={busy}
            onChange={(trackingNotes) => set({ trackingNotes })} />
        </PrefGroup>
        {trackingSupported && <PrefGroup title="على هذا الهاتف">
          <PrefAction icon={BellRing} title="تفعيل إشعارات التوصيل" disabled={busy}
            onPress={() => { setActionError(""); void push.enable().catch((problem: unknown) => setActionError(notificationProblem(problem))); }} />
          <PrefAction icon={LayoutGrid} title="إضافة ويجيت التوصيل للشاشة الرئيسية" disabled={busy}
            onPress={() => { setActionError(""); void tracking.pinWidget().catch((problem: Error) => setActionError(problem.message)); }} />
        </PrefGroup>}
        {!!actionError && <Banner tone="warning" message={actionError} />}
      </>}
      {section === "pickup" && <PrefGroup title="طلبات القبض" caption="المنطقة المقترحة تُعبّأ تلقائياً عند إنشاء طلب قبض، ويمكنك تغييرها دائماً.">
        <PrefChoice icon={MapPin} title="اقتراح منطقة القبض" value={draft.pickup.mode} disabled={busy} onChange={pickup}
          options={[{ key: "last", label: "آخر منطقة" }, { key: "fixed", label: "منطقة ثابتة", disabled: !areas.length }, { key: "none", label: "بلا اقتراح" }]} />
        {draft.pickup.mode === "fixed" && <View style={styles.inset}><SearchSelect label="منطقة القبض الثابتة" value={draft.pickup.area ?? ""} options={areas} disabled={busy}
          onChange={(area) => set({ pickup: { mode: "fixed", area } })} /></View>}
      </PrefGroup>}
      </Animated.View>
      <Pressable accessibilityRole="button" accessibilityLabel="استعادة الافتراضي" accessibilityHint="تعود الخيارات إلى الافتراضي ولا تُحفظ حتى تعتمديها" disabled={busy}
        onPress={() => edit(readStorefrontOptions())} style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}>
        <Txt kind="small" tone="brand" style={styles.resetText}>استعادة الافتراضي</Txt>
      </Pressable>
    </Sheet>
  );
}

/** Asked when she closes with choices not applied: apply them on the way out, or leave them. */
function LeaveChoices({ busy, apply }: { busy: boolean; apply: () => Promise<boolean> }) {
  const styles = useStyles();
  const closeNow = useSheetClose();
  return (
    <Animated.View entering={FadeInDown.duration(220).reduceMotion(ReduceMotion.System)} style={styles.leaving}>
      <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">لم تُعتمد تغييراتك بعد. اعتماديها قبل الخروج؟</Txt>
      <Button title="اعتماد والخروج" loading={busy} onPress={() => void apply().then((ok) => { if (ok) closeNow(); })} />
      <Button title="الخروج دون حفظ" variant="ghost" disabled={busy} onPress={closeNow} />
    </Animated.View>
  );
}

function PrefAction({ icon: Icon, title, disabled, onPress }: { icon: LucideIcon; title: string; disabled?: boolean; onPress: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.action, (pressed || disabled) && { opacity: 0.6 }]}>
    <View style={styles.actionIcon}><Icon size={18} color={color.brand} aria-hidden /></View>
    <Txt style={styles.actionText}>{title}</Txt>
    <ChevronLeft size={18} color={color.inkSoft} aria-hidden />
  </Pressable>;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  sectionBody: { gap: space.lg },
  leaving: { gap: space.sm },
  reset: { alignSelf: "center", minHeight: touch, justifyContent: "center", paddingHorizontal: space.md },
  resetText: { fontFamily: font.bold, textDecorationLine: "underline" },
  preview: { paddingHorizontal: space.sm, paddingBottom: space.sm },
  inset: { paddingHorizontal: space.md, paddingBottom: space.md },
  action: { ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.md, paddingVertical: space.sm },
  actionIcon: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  actionText: { flex: 1, fontFamily: font.bold },
}));
