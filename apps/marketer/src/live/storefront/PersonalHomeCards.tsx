import React, { useEffect, useMemo, useState } from "react";
import { SkeletonBlock, draftProblem, useDraft } from "@naturecare/ui";
import { Pressable, StyleSheet, View } from "react-native";
import { ArrowDown, ArrowLeft, ArrowUp, ChartNoAxesColumnIncreasing, ClipboardList, RotateCw, Target, Truck, Wallet } from "lucide-react-native";
import Animated, { FadeIn, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { MotionIcon } from "../../design/MotionIcon";
import { Button, Field, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { formatMoney } from "../../design/format";
import { font, radius, scale, space, touch } from "../../design/tokens";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { loadWallet, saveHomePreferences } from "../account";
import { digits, type Order } from "../model";
import { StatusBadge } from "../parts";
import { IconButton, rtlRow } from "./controls";
import { DraftSheet } from "./DraftSheet";
import { EASE_IN_OUT } from "../../design/motion";
import { homeCardFields, type HomeCardsDraft } from "./draftFields";
import { deliveredSales, homeCardTitles, personalCards, type HomeLayout, type PersonalCard } from "./personalHome";
import { useIconStyle } from "../../design/icons";
import { CardSlotsMark } from "../../design/icons/GridIcon";

const icons = { tracking: Truck, orders: ClipboardList, sales: ChartNoAxesColumnIncreasing, goal: Target, balance: Wallet };
const dayLabel = new Intl.DateTimeFormat("ar-SY", { timeZone: "UTC", weekday: "short" });

export function HomeCardSettings({ current, close, onSaved }: {
  current: HomeLayout;
  close: () => void;
  onSaved: (value: HomeLayout) => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const applied = useMemo<HomeCardsDraft>(() => ({ cards: current.cards, goal: current.goal?.toString() ?? "" }), [current]);
  const layout = useDraft(applied, homeCardFields, {
    fallbackError: "تعذّر حفظ بطاقاتك. تحقّقي من الاتصال وحاولي من جديد.",
    save: async ({ cards, goal }) => {
      const number = digits(goal.trim());
      const target = number ? Number(number) : null;
      if (target != null && (!/^\d+$/.test(number) || target < 1 || target > 10000)) throw draftProblem("الهدف الشهري عدد صحيح بين 1 و10,000 طلب.");
      if (cards.includes("goal") && target == null) throw draftProblem("حدّدي عدد الطلبات المسلّمة المستهدف شهرياً.");
      const next = { cards, goal: target };
      await saveHomePreferences(next);
      onSaved(next);
    },
  });
  const { draft, busy } = layout;
  const cards = draft.cards;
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
      visual={animatedIcons ? (change, side) => change.key === "cards" || change.key === "order"
        ? <CardSlotsMark chosen={side === "before" ? applied.cards : cards} all={personalCards} size={26} color={color.brand} testID={`brand-card-slots-${side}`} /> : null : undefined}>
      {animatedIcons ? <View style={styles.intro}>
        <CardSlotsMark chosen={cards} all={personalCards} color={color.brand} />
        <Txt kind="small" tone="soft" style={styles.settingText}>اختاري ما يظهر مع إعلانات NatureCare ورتّبي بطاقاتك بالسهمين.</Txt>
      </View> : <Txt kind="small" tone="soft">اختاري ما يظهر مع إعلانات NatureCare ورتّبي بطاقاتك بالسهمين.</Txt>}
      {ordered.map((key) => {
        const index = cards.indexOf(key);
        const title = homeCardTitles[key];
        return (
          <Animated.View key={key} layout={LinearTransition.duration(200).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System)} style={styles.setting}>
            <Switch accessibilityLabel={title} disabled={busy} value={index >= 0}
              onValueChange={(enabled) => layout.set((now) => ({ ...now, cards: enabled ? [...now.cards, key] : now.cards.filter((card) => card !== key) }))}
              trackColor={{ true: color.brand, false: color.lineStrong }} />
            <Txt kind="small" style={styles.settingText}>{title}</Txt>
            {index >= 0 && (
              <View style={styles.actions}>
                <IconButton icon={ArrowUp} label={`رفع بطاقة ${title}`} disabled={busy || index === 0} onPress={() => move(index, -1)} />
                <IconButton icon={ArrowDown} label={`خفض بطاقة ${title}`} disabled={busy || index === cards.length - 1} onPress={() => move(index, 1)} />
              </View>
            )}
          </Animated.View>
        );
      })}
      {cards.includes("goal") && <Field label="عدد الطلبات المسلّمة المستهدف شهرياً" value={draft.goal} editable={!busy}
        onChangeText={(goal) => layout.set((now) => ({ ...now, goal }))} ltr maxLength={5} keyboardType="number-pad" />}
      <Button title="استعادة ترتيب البطاقات الافتراضي" variant="ghost" disabled={busy}
        onPress={() => layout.set({ cards: ["tracking"], goal: "" })} />
    </DraftSheet>
  );
}

type PersonalProps = {
  card: PersonalCard;
  layout: HomeLayout;
  orders: Order[];
  hidden: boolean;
  revised: number;
  openOrder: (id: string) => void;
  openWallet: () => void;
};

export function PersonalHomeCard({ card, layout, orders, hidden, revised, openOrder, openWallet }: PersonalProps) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <LinearGradient colors={[color.heroFrom, color.heroTo]} style={styles.card}>
      <View style={styles.top}>
        <View style={styles.icon}><MotionIcon icon={icons[card]} size={21} color={color.goldSoft} /></View>
        <Txt kind="title" tone="onHero" accessibilityRole="header" style={styles.heading}>{homeCardTitles[card]}</Txt>
      </View>
      {card === "orders" && (
        orders.length === 0 ? <Txt kind="small" tone="onHero">ستظهر طلباتك هنا عند تسجيلها.</Txt> :
          orders.slice(0, 3).map((order) => (
            <Pressable key={order.id} accessibilityRole="button" accessibilityLabel={`فتح طلب ${order.order_no}`}
              onPress={() => openOrder(order.id)} style={({ pressed }) => [styles.order, pressed && styles.pressed]}>
              {({ pressed }) => <>
                <Txt kind="small" tone="onHero" style={styles.heading}>طلب {order.order_no}</Txt>
                <StatusBadge status={order.status} />
                <MotionIcon icon={ArrowLeft} size={15} color={color.goldSoft} pressed={pressed} />
              </>}
            </Pressable>
          ))
      )}
      {(card === "goal" || card === "sales") && (
        <SalesSnapshot goalOnly={card === "goal"} goal={layout.goal} orders={orders} revised={revised} hidden={hidden} />
      )}
      {card === "balance" && <BalanceSnapshot hidden={hidden} revised={revised} open={openWallet} />}
    </LinearGradient>
  );
}

function SalesSnapshot({ goalOnly, goal, orders, revised, hidden }: {
  goalOnly: boolean; goal: number | null; orders: Order[]; revised: number; hidden: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const statistics = useMemo(() => deliveredSales(orders, new Date(revised)), [orders, revised]);
  const [selected, setSelected] = useState(6);
  const { deliveredThisMonth, days } = statistics;
  if (goalOnly) {
    if (goal == null) return <Txt kind="small" tone="onHero">حدّدي هدفك من إعدادات البطاقات.</Txt>;
    const rate = Math.round(100 * deliveredThisMonth / goal);
    return (
      <>
        <View style={styles.top}>
          <Txt kind="display" tone="onHero" style={styles.heading}>{rate}%</Txt>
          <Txt kind="small" tone="onHero">{deliveredThisMonth} من {goal} طلباً مسلّماً</Txt>
        </View>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: goal, now: Math.min(goal, deliveredThisMonth) }} style={styles.progress}>
          <Animated.View entering={FadeIn.duration(260).reduceMotion(ReduceMotion.System)} style={[styles.progressFill, { width: `${Math.min(100, rate)}%` }]} />
        </View>
        <Txt kind="caption" tone="onHero">الطلبات المُسلّمة خلال الشهر الحالي</Txt>
      </>
    );
  }
  const max = Math.max(1, ...days.map((day) => day.orders));
  const item = days[selected];
  return (
    <>
      <Animated.View key={item.key} entering={FadeIn.duration(210).reduceMotion(ReduceMotion.System)} style={styles.top}>
        <Txt kind="heading" tone="onHero" style={styles.heading}>{item.orders} طلبات مسلّمة</Txt>
        <Txt kind="small" tone="onHero">{hidden ? "••••" : formatMoney(item.sales)}</Txt>
      </Animated.View>
      <View style={styles.chart}>
        {days.map((day, index) => (
          <Pressable key={day.key} accessibilityRole="button" accessibilityLabel={`${day.key}، ${day.orders} طلبات مسلّمة`}
            accessibilityState={{ selected: selected === index }} onPress={() => setSelected(index)}
            style={({ pressed }) => [styles.barSlot, pressed && styles.pressed]}>
            <View style={[styles.bar, { height: 5 + 36 * day.orders / max, backgroundColor: selected === index ? color.goldSoft : color.brandSoft,
              opacity: selected === index ? 1 : 0.56 }]} />
            <Txt kind="caption" tone="onHero" numberOfLines={1}>{dayLabel.format(new Date(day.key + "T12:00:00Z"))}</Txt>
          </Pressable>
        ))}
      </View>
    </>
  );
}

/** The balance on the hero band. It waits as a block the height of the amount (no words), keeps the last amount while a
 *  change reloads it, and a failed load says so and offers its own retry; the rest of Home is unaffected. */
type BalanceLoad = { key: string; balance: number | null; failed: boolean };
function BalanceSnapshot({ hidden, revised, open }: { hidden: boolean; revised: number; open: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const textScale = useTextScale();
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<BalanceLoad | null>(null);
  useEffect(() => {
    let current = true;
    const key = `${revised}:${attempt}`;
    void loadWallet().then((statement) => {
      if (current) setLoad({ key, balance: statement?.balance ?? null, failed: false });
    }).catch(() => {
      if (current) setLoad({ key, balance: null, failed: true });
    });
    return () => { current = false; };
  }, [revised, attempt]);
  const pending = load?.key !== `${revised}:${attempt}`;
  const waiting = !load || (pending && (load.failed || load.balance == null));
  const amountLine = Math.round(scale.display.line * textScale);
  return (
    <>
      {waiting ? (
        <View accessible accessibilityLabel="الرصيد قيد التحميل" testID="balance-loading" style={[styles.balanceWait, { height: amountLine }]}>
          <SkeletonBlock width="55%" height={Math.round(amountLine * 0.7)} radius={radius.sm} style={styles.balanceSkeleton} />
        </View>
      ) : load.failed ? (
        <View accessibilityLiveRegion="polite" style={[styles.balanceFailed, { minHeight: amountLine }]}>
          <Txt kind="small" tone="onHero" selectable style={styles.balanceProblem}>تعذّر تحميل الرصيد.</Txt>
          <Pressable accessibilityRole="button" accessibilityLabel="إعادة المحاولة: تحميل الرصيد" onPress={() => setAttempt((n) => n + 1)}
            testID="balance-retry" style={({ pressed }) => [styles.balanceRetry, pressed && styles.pressed]}>
            {({ pressed }) => <>
              <MotionIcon icon={RotateCw} size={16} color={color.goldSoft} pressed={pressed} />
              <Txt kind="small" tone="onHero" style={styles.bold}>إعادة المحاولة</Txt>
            </>}
          </Pressable>
        </View>
      ) : load.balance == null ? <Txt kind="small" tone="onHero">بانتظار تفعيل السجل المالي.</Txt> :
        <Txt kind="display" tone="onHero" selectable={!hidden}>{hidden ? "••••" : formatMoney(load.balance)}</Txt>}
      <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.walletLink, pressed && styles.pressed]}>
        {({ pressed }) => <>
          <Txt kind="small" tone="onHero" style={styles.bold}>عرض كشف الحركات</Txt>
          <MotionIcon icon={ArrowLeft} size={17} color={color.goldSoft} pressed={pressed} />
        </>}
      </Pressable>
    </>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  // flexGrow: on the home carousel the card fills the stage, which keeps the tallest card's height.
  card: { flexGrow: 1, padding: space.lg, minHeight: 172, gap: space.sm, overflow: "hidden" },
  top: { ...rtlRow, justifyContent: "space-between", gap: space.sm },
  icon: { height: 40, width: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.13)" },
  heading: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  order: { ...rtlRow, gap: space.xs, backgroundColor: "rgba(255,255,255,0.09)", borderRadius: radius.sm, paddingHorizontal: space.sm, minHeight: touch },
  pressed: { opacity: 0.75 },
  progress: { height: 9, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "flex-end", overflow: "hidden" },
  progressFill: { height: 9, borderRadius: radius.pill, backgroundColor: color.goldSoft },
  chart: { ...rtlRow, alignItems: "flex-end", justifyContent: "space-between" },
  barSlot: { flex: 1, minHeight: 56, paddingTop: space.xs, alignItems: "center", justifyContent: "flex-end", gap: 3 },
  bar: { width: "60%", maxWidth: 21, borderRadius: radius.pill },
  walletLink: { ...rtlRow, gap: space.xs, minHeight: touch },
  balanceWait: { justifyContent: "center", alignItems: "flex-end" },
  // On the green hero band the block is a veil of white, so the shimmer reads and the band keeps its colour.
  balanceSkeleton: { backgroundColor: "rgba(255,255,255,0.14)" },
  balanceFailed: { ...rtlRow, alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  balanceProblem: { flexShrink: 1 },
  balanceRetry: { ...rtlRow, gap: space.xs, minHeight: touch, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: "rgba(255,255,255,0.32)" },
  setting: { ...rtlRow, minHeight: touch, gap: space.xs, borderBottomWidth: 1, borderColor: color.line },
  settingText: { flex: 1, minWidth: 0 },
  intro: { ...rtlRow, gap: space.sm },
  actions: { ...rtlRow },
}));
