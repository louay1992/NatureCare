// «تخصيص بطاقات الرئيسية»: which panels take turns on the home's stage, in which order, the monthly goal, and whether
// a panel with something happening now («الأهم أولاً») moves ahead of the rest. Nothing is saved before she reviews
// the changes (DraftSheet). The panels themselves are drawn by StagePanels on the stage (HomeStage).
// The choices open only once her saved ones are read: until then the sheet shows their places, or why they could not be
// read, so the default order is never saved over hers.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { draftProblem, SkeletonBlock, SkeletonRegion, useDraft } from "@naturecare/ui";
import { StyleSheet, View } from "react-native";
import {
  ArrowDown, ArrowUp, Award, ChartNoAxesColumnIncreasing, ClipboardList, Crown, Gift, Megaphone, PartyPopper, ReceiptText, Repeat2,
  Sparkles, Tag, Target, TrendingUp, Truck, Wallet, Zap, type LucideIcon,
} from "lucide-react-native";
import Animated, { LinearTransition, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { font, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { saveHomePreferences } from "../account";
import { digits } from "../model";
import { IconButton, rtlRow } from "./controls";
import { DraftSheet } from "./DraftSheet";
import { EASE_IN_OUT } from "../../design/motion";
import { homeCardFields, type HomeCardsDraft } from "./draftFields";
import { defaultHomeLayout, homeCardHints, homeCardTitles, personalCards, type HomeLayout, type PersonalCard } from "./personalHome";
import { useIconStyle } from "../../design/icons";
import { CardSlotsMark } from "../../design/icons/GridIcon";

export const homeCardIcons: Record<PersonalCard, LucideIcon> = {
  tracking: Truck, orders: ClipboardList, sales: ChartNoAxesColumnIncreasing, goal: Target, balance: Wallet, points: Award, rewards: Gift,
  campaigns: Megaphone, deals: Tag, pickup: ReceiptText, bestseller: Crown, repeat: Repeat2, occasion: PartyPopper, invest: TrendingUp, arrivals: Sparkles,
};

export type SavedCardsRead = "loading" | "ready" | "failed";

export function HomeCardSettings({ current, read, reload, close, onSaved }: {
  current: HomeLayout;
  /** Where the read of her saved panels stands; `current` is hers only once it is ready. */
  read: SavedCardsRead;
  reload: () => void;
  close: () => void;
  onSaved: (value: HomeLayout) => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const ready = read === "ready";
  // A new object once they are read, even when what she saved is the default order.
  const applied = useMemo<HomeCardsDraft>(() => ({ cards: current.cards, goal: current.goal?.toString() ?? "", smart: ready ? current.smart : true }), [current, ready]);
  const layout = useDraft(applied, homeCardFields, {
    fallbackError: "تعذّر حفظ بطاقاتك. تحقّقي من الاتصال وحاولي من جديد.",
    save: async ({ cards, goal, smart }) => {
      const number = digits(goal.trim());
      const target = number ? Number(number) : null;
      if (target != null && (!/^\d+$/.test(number) || target < 1 || target > 10000)) throw draftProblem("الهدف الشهري عدد صحيح بين 1 و10,000 طلب.");
      if (cards.includes("goal") && target == null) throw draftProblem("حدّدي عدد الطلبات المسلّمة المستهدف شهرياً.");
      const next: HomeLayout = { cards, goal: target, smart };
      await saveHomePreferences(next);
      onSaved(next);
    },
  });
  const { draft, busy, discard } = layout;
  const cards = draft.cards;
  // The draft starts from her saved panels in the same paint they open in, so what arrives never counts as a change:
  // `unread` is the draft the sheet opened with before they were known, and the choices never show it.
  const [unread] = useState(ready ? null : draft);
  const open = ready && draft !== unread;
  useLayoutEffect(() => { if (ready && draft === unread) discard(); }, [ready, draft, unread, discard]);
  // Opened after a read that failed: read again at once instead of showing her an old failure.
  const failedBefore = useRef(read === "failed");
  useEffect(() => {
    if (!failedBefore.current) return;
    failedBefore.current = false;
    reload();
  }, [reload]);
  // «متحرّك وتفاعلي»: a mark of her cards in her order, lifting the slots that really change (and back on discard).
  const animatedIcons = useIconStyle() === "animated";
  const ordered = [...cards, ...personalCards.filter((card) => !cards.includes(card))];
  function move(index: number, by: number) {
    const next = [...cards];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    layout.set({ ...draft, cards: next });
  }

  return (
    <DraftSheet title="تخصيص بطاقات الرئيسية" draft={layout} onClose={close} applyTitle="حفظ ترتيب البطاقات"
      idle="اختاري البطاقات ورتّبيها؛ لا يُحفظ شيء قبل مراجعة التغييرات."
      waiting={open ? undefined : read === "failed"
        ? <Banner tone="warning" message="تعذّر تحميل بطاقاتك المحفوظة. تحقّقي من الاتصال وأعيدي المحاولة." action={{ title: "إعادة المحاولة", onPress: reload }} />
        : <SavedCardsTemplate />}
      visual={animatedIcons ? (change, side) => change.key === "cards" || change.key === "order"
        ? <CardSlotsMark chosen={side === "before" ? applied.cards : cards} all={personalCards} size={26} color={color.brand} testID={`brand-card-slots-${side}`} /> : null : undefined}>
      {animatedIcons ? <View style={styles.intro}>
        <CardSlotsMark chosen={cards} all={personalCards} color={color.brand} />
        <Txt kind="small" tone="soft" style={styles.flex}>تتناوب بطاقاتك مع إعلانات NatureCare في بطاقة الرئيسية بحجم ثابت. اختاري ما يظهر ورتّبيه بالسهمين.</Txt>
      </View> : <Txt kind="small" tone="soft">تتناوب بطاقاتك مع إعلانات NatureCare في بطاقة الرئيسية بحجم ثابت. اختاري ما يظهر ورتّبيه بالسهمين.</Txt>}
      <View style={[styles.setting, styles.smart]}>
        <Switch accessibilityLabel="الأهم أولاً" disabled={busy} value={draft.smart}
          onValueChange={(smart) => layout.set((now) => ({ ...now, smart }))} trackColor={{ true: color.brand, false: color.lineStrong }} />
        <View style={styles.flex}>
          <Txt kind="small" style={styles.title}>الأهم أولاً</Txt>
          <Txt kind="caption" tone="soft">طلب في الطريق، عرض ينتهي أو مكافأة جاهزة تتقدّم على ترتيبك.</Txt>
        </View>
        <Zap size={20} color={color.brand} aria-hidden />
      </View>
      {ordered.map((key) => {
        const index = cards.indexOf(key);
        const title = homeCardTitles[key];
        const Icon = homeCardIcons[key];
        return (
          <Animated.View key={key} layout={LinearTransition.duration(200).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System)} style={styles.setting}>
            <Switch accessibilityLabel={title} disabled={busy} value={index >= 0}
              onValueChange={(enabled) => layout.set((now) => ({ ...now, cards: enabled ? [...now.cards, key] : now.cards.filter((card) => card !== key) }))}
              trackColor={{ true: color.brand, false: color.lineStrong }} />
            <View style={styles.flex}>
              <Txt kind="small" style={index >= 0 ? styles.title : undefined}>{title}</Txt>
              <Txt kind="caption" tone="soft" numberOfLines={2}>{homeCardHints[key]}</Txt>
            </View>
            {index >= 0 ? (
              <View style={styles.actions}>
                <IconButton icon={ArrowUp} label={`رفع بطاقة ${title}`} disabled={busy || index === 0} onPress={() => move(index, -1)} />
                <IconButton icon={ArrowDown} label={`خفض بطاقة ${title}`} disabled={busy || index === cards.length - 1} onPress={() => move(index, 1)} />
              </View>
            ) : <View style={styles.iconSlot}><Icon size={19} color={color.inkFaint} aria-hidden /></View>}
          </Animated.View>
        );
      })}
      {cards.includes("goal") && <Field label="عدد الطلبات المسلّمة المستهدف شهرياً" value={draft.goal} editable={!busy}
        onChangeText={(goal) => layout.set((now) => ({ ...now, goal }))} ltr maxLength={5} keyboardType="number-pad" />}
      <Button title="استعادة ترتيب البطاقات الافتراضي" variant="ghost" disabled={busy}
        onPress={() => layout.set((now) => ({ cards: defaultHomeLayout.cards, goal: now.goal, smart: true }))} />
    </DraftSheet>
  );
}

/** The sheet's rows while her saved panels are read: a switch, a name and its line, at the height of the real rows. */
function SavedCardsTemplate() {
  const styles = useStyles();
  return (
    <SkeletonRegion label="جارٍ تحميل بطاقاتك">
      {personalCards.map((key) => (
        <View key={key} style={styles.setting}>
          <SkeletonBlock width={58} height={34} radius={17} />
          <View style={[styles.flex, styles.lines]}>
            <SkeletonBlock width="45%" height={14} />
            <SkeletonBlock width="75%" height={11} />
          </View>
          <View style={styles.iconSlot}><SkeletonBlock width={19} height={19} radius={6} /></View>
        </View>
      ))}
    </SkeletonRegion>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  lines: { gap: space.xs, alignItems: "flex-end" },
  setting: { ...rtlRow, minHeight: touch + 12, gap: space.sm, borderBottomWidth: 1, borderColor: color.line, paddingVertical: space.xs },
  smart: { backgroundColor: color.brandSoft, borderRadius: 16, borderBottomWidth: 0, paddingHorizontal: space.sm, marginBottom: space.xs },
  title: { fontFamily: font.bold },
  flex: { flex: 1, minWidth: 0 },
  intro: { ...rtlRow, gap: space.sm },
  actions: { ...rtlRow },
  iconSlot: { width: touch * 2, alignItems: "center", justifyContent: "center" },
}));
