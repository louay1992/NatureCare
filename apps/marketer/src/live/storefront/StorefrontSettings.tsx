import React, { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Banner, Button, Chip, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { usePalette, themedStyles } from "../../design/Theme";
import { space } from "../../design/tokens";
import { priceDisplayLabels, type PriceDisplay } from "./pricing";
import type { Place } from "../model";
import type { PickupPreference } from "./fulfilment";
import { cartIcons, homeTaskKinds, homeTaskLabels, readStorefrontOptions, tabModes, transitions, type StorefrontOptions } from "./preferences";
import { push } from "../push";
import { tracking, trackingSupported } from "../tracking";
import { notificationProblem } from "../notificationProblem";
import { BottomNav, type Tab } from "./BottomNav";
import { SearchSelect } from "./SearchSelect";
import { RtlRail } from "./RtlRail";
import { rtlRow, Sheet } from "./controls";

export function StorefrontSettings({ current, areas, save, close }: {
  current: StorefrontOptions;
  areas: Place[];
  save: (value: StorefrontOptions) => Promise<void>;
  close: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const [draft, setDraft] = useState(current);
  const [section, setSection] = useState("display");
  const [tab, setTab] = useState<Tab>("home");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  function pickup(mode: PickupPreference["mode"]) {
    setDraft({ ...draft, pickup: { mode, area: mode === "fixed" ? (draft.pickup.area ?? areas[0]?.id) : undefined } });
  }
  async function apply() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try { await save(draft); }
    catch { setError("تعذّر حفظ التفضيلات على الجهاز. حاولي مجدداً."); }
    finally { saving.current = false; setBusy(false); }
  }
  return (
    <Sheet title="تفضيلات العرض" busy={busy} onClose={close} footer={<>
      {!!error && <Banner tone="danger" message={error} />}
      <Button title="اعتماد التفضيلات" loading={busy} onPress={() => void apply()} />
    </>}>
      <RtlRail contentContainerStyle={{ gap: space.sm }}>
        {([['display','العرض'],['home','الرئيسية'],['navigation','التنقل والحركة'],['tracking','متابعة التوصيل'],['pickup','القبض']] as const).map(([key, title]) => <Chip key={key} title={title} radio active={section === key} onPress={() => setSection(key)} />)}
      </RtlRail>
      {section === "display" && <>

      <Txt kind="heading" accessibilityRole="header">صيغة السعر في الكتالوج</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="صيغة السعر في الكتالوج">
        {(["piece", "customer"] as PriceDisplay[]).map((mode) => (
          <Chip key={mode} title={priceDisplayLabels[mode]} active={draft.priceDisplay === mode} radio
            disabled={busy} onPress={() => setDraft({ ...draft, priceDisplay: mode })} />
        ))}
      </View>
      <Txt kind="heading" accessibilityRole="header">ترتيب حسابي</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="ترتيب حسابي">
        <Chip title="الملف أولاً" active={draft.accountLayout === "profile"} disabled={busy} radio
          onPress={() => setDraft({ ...draft, accountLayout: "profile" })} />
        <Chip title="الاختصارات أولاً" active={draft.accountLayout === "shortcuts"} disabled={busy} radio
          onPress={() => setDraft({ ...draft, accountLayout: "shortcuts" })} />
      </View>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>تحريك الإعلانات تلقائياً</Txt>
        <Switch accessibilityLabel="تحريك الإعلانات تلقائياً" value={!draft.pausePromotions} disabled={busy}
          onValueChange={(enabled) => setDraft({ ...draft, pausePromotions: !enabled })}
          trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      </>}
      {section === "tracking" && <>
      <Txt kind="heading" accessibilityRole="header">متابعة التوصيل على الهاتف</Txt>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>بطاقة مباشرة على شاشة القفل</Txt>
        <Switch accessibilityLabel="بطاقة مباشرة على شاشة القفل" value={draft.liveTracking} disabled={busy}
          onValueChange={(liveTracking) => setDraft({ ...draft, liveTracking })} trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>إظهار ربح الطلب خارج التطبيق</Txt>
        <Switch accessibilityLabel="إظهار ربح الطلب خارج التطبيق" value={draft.trackingProfit} disabled={busy}
          onValueChange={(trackingProfit) => setDraft({ ...draft, trackingProfit })} trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>إظهار ملاحظة التوصيل خارج التطبيق</Txt>
        <Switch accessibilityLabel="إظهار ملاحظة التوصيل خارج التطبيق" value={draft.trackingNotes} disabled={busy}
          onValueChange={(trackingNotes) => setDraft({ ...draft, trackingNotes })} trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      <Txt kind="caption" tone="soft">ملاحظة الكابتن تظهر داخل التطبيق. إظهارها على الهاتف اختياري لأنها قد تحتوي تفاصيل خاصة، ويمنعه قفل التطبيق.</Txt>
      <Txt kind="caption" tone="soft">تبدأ المتابعة عند قيد التوصيل. المبالغ مخفية افتراضياً، ويخفيها أيضاً قفل المحفظة أو إخفاء الأرصدة. عرض شاشة القفل يتبع إعدادات الهاتف. بطاقة داخل التطبيق تُرتّب من تخصيص بطاقات الرئيسية.</Txt>
      {trackingSupported && <Button title="تفعيل إشعارات التوصيل" variant="secondary" disabled={busy}
        onPress={() => { void push.enable().catch((problem: unknown) => setError(notificationProblem(problem))); }} />}
      {trackingSupported && <Button title="إضافة ويجيت التوصيل للشاشة الرئيسية" variant="secondary" disabled={busy}
        onPress={() => { void tracking.pinWidget().catch((problem: Error) => setError(problem.message)); }} />}
      </>}
      {section === "home" && <>
      <Txt kind="heading" accessibilityRole="header">مهام الرئيسية</Txt>
      {(homeTaskKinds).map((kind) => <View key={kind} style={styles.switchRow}>
        <Txt style={styles.switchLabel}>{homeTaskLabels[kind]}</Txt>
        <Switch accessibilityLabel={`إظهار ${homeTaskLabels[kind]} في الرئيسية`} value={draft.homeTaskKinds.includes(kind)} disabled={busy}
          onValueChange={(enabled) => setDraft({ ...draft, homeTaskKinds: enabled ? [...draft.homeTaskKinds, kind] : draft.homeTaskKinds.filter((item) => item !== kind) })}
          trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>)}
      <Txt kind="caption" tone="soft">يعرض عدّاد المهام إجمالي ما يحتاج متابعتك، وتبقى التفاصيل متاحة من الإشعارات والطلبات.</Txt>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>اختصار طلبات القبض في الرئيسية</Txt>
        <Switch accessibilityLabel="اختصار طلبات القبض في الرئيسية" value={draft.homePickupShortcut} disabled={busy}
          onValueChange={(enabled) => setDraft({ ...draft, homePickupShortcut: enabled })}
          trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      </>}
      {section === "display" && <>
      <Txt kind="heading" accessibilityRole="header">بطاقات الطلبات</Txt>
      <View style={styles.options}>
        <Chip title="مختصرة" radio active={draft.orderDensity === "compact"} disabled={busy} onPress={() => setDraft({ ...draft, orderDensity: "compact" })} />
        <Chip title="تفصيلية" radio active={draft.orderDensity === "detailed"} disabled={busy} onPress={() => setDraft({ ...draft, orderDensity: "detailed" })} />
      </View>
      <Txt kind="heading" accessibilityRole="header">الدفع من الرصيد</Txt>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>تعبئة اسمي ورقمي عند الطلب من رصيدي</Txt>
        <Switch accessibilityLabel="تعبئة اسمي ورقمي عند الطلب من رصيدي" value={draft.autofillFromBalance} disabled={busy}
          onValueChange={(enabled) => setDraft({ ...draft, autofillFromBalance: enabled })}
          trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      <Txt kind="caption" tone="soft">مطفأ افتراضياً: قد تدفعين من رصيدك ويستلم شخص آخر. عند التفعيل تُعبّأ الحقول الفارغة فقط وتبقى قابلة للتعديل.</Txt>
      </>}
      {section === "navigation" && <>
      <Txt kind="heading" accessibilityRole="header">شكل القائمة السفلية</Txt>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>الاهتزاز عند التفاعل</Txt>
        <Switch accessibilityLabel="الاهتزاز عند التفاعل" value={draft.haptics} disabled={busy}
          onValueChange={(haptics) => setDraft({ ...draft, haptics })} trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>السحب بين التبويبات</Txt>
        <Switch accessibilityLabel="السحب بين التبويبات" value={draft.navSwipe} disabled={busy}
          onValueChange={(navSwipe) => setDraft({ ...draft, navSwipe })} trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      <Txt kind="caption" tone="soft">يبقى التنقل بالضغط متاحاً دائماً. يعمل السحب مع المؤشر الدائري.</Txt>
      <View style={styles.options}>
        {(Object.keys(tabModes) as StorefrontOptions["tabMode"][]).map((mode) => <Chip key={mode} radio title={tabModes[mode]}
          active={draft.tabMode === mode} disabled={busy} onPress={() => setDraft({ ...draft, tabMode: mode })} />)}
      </View>
      <BottomNav mode={draft.tabMode} swipeEnabled={draft.navSwipe} selected={tab} select={setTab} newOrder={() => setTab("products")} orderDisabled={busy} disabled={busy} attention={false} />
      <Txt kind="heading">حركة التنقل</Txt>
      <View style={styles.options}>
        {(Object.keys(transitions) as StorefrontOptions["transition"][]).map((transition) => <Chip key={transition} title={transitions[transition]} radio
          active={draft.transition === transition} disabled={busy} onPress={() => setDraft({ ...draft, transition })} />)}
      </View>
      <Txt kind="heading">أيقونة السلة</Txt>
      <View style={styles.options}>
        {(Object.keys(cartIcons) as StorefrontOptions["cartIcon"][]).map((cartIcon) => <Chip key={cartIcon} title={cartIcons[cartIcon]} radio
          active={draft.cartIcon === cartIcon} disabled={busy} onPress={() => setDraft({ ...draft, cartIcon })} />)}
      </View>
      </>}
      {section === "pickup" && <>
      <Txt kind="heading" accessibilityRole="header">اقتراح منطقة القبض</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="اقتراح منطقة القبض">
        <Chip title="آخر منطقة" radio active={draft.pickup.mode === "last"} disabled={busy} onPress={() => pickup("last")} />
        <Chip title="منطقة ثابتة" radio active={draft.pickup.mode === "fixed"} disabled={busy || !areas.length} onPress={() => pickup("fixed")} />
        <Chip title="بلا اقتراح" radio active={draft.pickup.mode === "none"} disabled={busy} onPress={() => pickup("none")} />
      </View>
      {draft.pickup.mode === "fixed" && <SearchSelect label="منطقة القبض الثابتة" value={draft.pickup.area ?? ""} options={areas} disabled={busy}
        onChange={(area) => setDraft({ ...draft, pickup: { mode: "fixed", area } })} />}
      </>}
      <Button title="استعادة الافتراضي" variant="ghost" disabled={busy} onPress={() => setDraft(readStorefrontOptions())} />
    </Sheet>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  options: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  switchRow: { ...rtlRow, minHeight: 48, gap: space.md, borderTopWidth: 1, borderColor: color.line },
  switchLabel: { flex: 1 },
}));
