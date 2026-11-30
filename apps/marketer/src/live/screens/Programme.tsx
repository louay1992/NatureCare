import React, { useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { CircleCheck, ChevronLeft, Gift, Star, Target } from "lucide-react-native";
import { Image } from "expo-image";
import { randomUUID } from "expo-crypto";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Empty, Row, Txt } from "../../design/kit";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { radius, space, touch } from "../../design/tokens";
import { claimReward, loadProgramme, type Programme, type Reward } from "../programme";
import { ServerError } from "../api";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";

import { goalProgress, nearestReward, pointsHistory, programmeDate, type PointsFilter } from "../storefront/pointsHistory";

type Claim = Programme["claims"][number];
const pointFilters: Record<PointsFilter, string> = { all: "الكل", earned: "المكتسبة", redeemed: "الاستبدال", expired: "المنتهية", reversed: "المعكوسة" };
const pointsKeys = Object.keys(pointFilters) as PointsFilter[];

type Pending = { id: string; reward: string; cost: number };
const statuses = { pending: "قيد التنفيذ", fulfilled: "تم التسليم", rejected: "أُلغي طلب الاستبدال" };
const kinds = { cash: "رصيد مالي", product: "منتج", gift: "هدية أو خدمة" };

export function ProgrammeScreen({ owner, hidden }: { owner: string; hidden: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const [now, setNow] = useState(() => Date.now());
  const [data, setData] = useState<Programme | null>();
  const [filter, setFilter] = useState<"all" | "available" | "needed">("all");
  const [historyFilter, setHistoryFilter] = useState<PointsFilter>("all");
  const [selected, setSelected] = useState<Claim>();
  const [loading, setLoading] = useState(true);
  const [offer, setOffer] = useState<Reward>();
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);
  const generation = useRef(0);
  const key = "claim." + owner;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  async function refresh() {
    if (running.current) return;
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const next = await loadProgramme();
      if (generation.current === request) setData(next);
    } catch (problem) { if (generation.current === request) setError((problem as Error).message); }
    finally { if (generation.current === request) setLoading(false); }
  }
  useEffect(() => {
    let live = true;
    const request = ++generation.current;
    void Promise.all([loadProgramme(), vault.get<Pending>(key)]).then(([next, saved]) => {
      if (live && generation.current === request) { setData(next); setPending(saved ?? undefined); }
    }).catch((problem: Error) => { if (live && generation.current === request) setError(problem.message); }).finally(() => { if (live && generation.current === request) setLoading(false); });
    return () => { live = false; };
  }, [key]);
  async function redeem() {
    if (running.current || (!pending && !offer)) return;
    running.current = true;
    ++generation.current;
    setLoading(false);
    setBusy(true);
    setError("");
    const claim = pending ?? { id: randomUUID(), reward: offer!.id, cost: offer!.points };
    try {
      await vault.set(key, claim);
      setPending(claim);
      const next = await claimReward(claim.id, claim.reward, claim.cost);
      await vault.remove(key).catch(() => {});
      setData(next);
      setPending(undefined);
      setOffer(undefined);
      setSelected(next.claims.find((item) => item.id === claim.id));
      setNotice("سُجّل الاستبدال. تابعي حالته من سجل الجوائز.");
    } catch (problem) {
      const err = problem as Error;
      if (err instanceof ServerError && err.definitive) {
        await vault.remove(key).catch(() => {});
        setPending(undefined);
        setOffer(undefined);
      }
      setError(err.message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const offers = data?.rewards.filter((reward) => filter === "all" || (reward.quantity > 0 && (filter === "available" ? reward.points <= data.available : reward.points > data.available))) ?? [];
  const nearest = data && nearestReward(data.rewards);
  const history = data ? pointsHistory(data, now).filter((record) => historyFilter === "all" || record.kind === historyFilter) : [];
  return (
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} tintColor={color.brand} />}>
      <LinearGradient colors={[color.heroFrom, color.heroTo]} style={styles.hero}>
        <View style={styles.heading}>
          <Star size={26} color={color.goldSoft} />
          <Txt kind="heading" tone="onHero">نقاطك المتاحة</Txt>
        </View>
        <Txt kind="display" tone="onHero">{data?.available ?? "—"}</Txt>
        {!!data?.expiring && <Txt kind="small" tone="onHero">{data.expiring} نقطة تنتهي خلال 30 يوماً</Txt>}
      </LinearGradient>
      {!!error && !offer && <Banner tone="warning" message={error} action={{ title: "إعادة المحاولة", onPress: () => void refresh() }} />}
      {!!notice && <Banner tone="success" message={notice} />}
      {!data && !error && <Empty title={data === null ? "برنامج النقاط غير مفعّل" : "جارٍ تحميل البرنامج"} />}
      {pending && !offer && <Button title="متابعة التحقق من الاستبدال السابق" onPress={() => void redeem()} loading={busy} />}
      {!!data?.debt && <Banner tone="warning" message={`يُسوّى عجز ${data.debt} نقطة من اكتسابك القادم.`} />}
      {nearest && data && <Card>
        <Txt kind="small" tone="soft">أقرب مكافأة يمكنك استبدالها</Txt>
        <Txt kind="heading">{nearest.name}</Txt>
        <Row label="النقاط المطلوبة" value={`${nearest.points} نقطة`} />
        <Txt kind="small" tone="brand">{nearest.points <= data.available ? "متاحة برصيدك الآن" : `تحتاجين ${nearest.points - data.available} نقطة إضافية`}</Txt>
        {nearest.points <= data.available && <Button title="مراجعة أقرب مكافأة" variant="secondary" small disabled={!!pending} onPress={() => setOffer(nearest)} />}
      </Card>}
      {data && <>
        <Txt kind="title" accessibilityRole="header">أهداف المبيعات</Txt>
        {!data.goals.length && <Empty title="لا توجد أهداف مبيعات حالياً" body="تظهر هنا البرامج التي تطلقها الإدارة لحسابك أو فريقك." />}
        {data.goals.map((goal) => <Card key={goal.id}>
          <Txt kind="caption" tone="soft">برنامج من الإدارة · {goal.product_id ? "منتج محدد" : "جميع المنتجات"}</Txt>
          <View style={styles.heading}><Target color={color.brand} size={22} /><Txt kind="heading">{goal.title}</Txt></View>
          <Txt kind="title" tone="brand">{goal.progress} من {goal.target}</Txt>
          <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={`تقدم هدف ${goal.title}`}
            accessibilityValue={{ min: 0, max: goal.target, now: Math.max(0, Math.min(goal.target, goal.progress)) }}>
            <View style={[styles.bar, { width: `${goalProgress(goal.progress, goal.target)}%` }]} />
          </View>
          <Txt kind="small" tone={goal.progress >= goal.target ? "success" : "soft"}>{goal.progress >= goal.target ? "وصلتِ إلى الهدف" : `المتبقي ${Math.max(0, goal.target - goal.progress)} قطعة مسلّمة`}</Txt>
          <Row label="الجائزة" value={goal.reward} />
          <Row label="نهاية الهدف · دمشق" value={programmeDate(goal.ends_at)} tone="soft" />
          <Txt kind="caption" tone="soft">{Date.parse(goal.ends_at) <= now ? "انتهت فترة الهدف" : `متبقٍ ${Math.ceil((Date.parse(goal.ends_at) - now) / 86400000)} يوم`} · تُحتسب القطع المسلّمة خلال فترة البرنامج.</Txt>
        </Card>)}
      </>}
      {data && <>
        <Txt kind="title" accessibilityRole="header">متجر الاستبدال</Txt>
        <View style={styles.heading}>
          <Chip radio title="كل العروض" active={filter === "all"} onPress={() => setFilter("all")} />
          <Chip radio title="متاح برصيدي" active={filter === "available"} onPress={() => setFilter("available")} />
          <Chip radio title="أحتاج نقاطاً أكثر" active={filter === "needed"} onPress={() => setFilter("needed")} />
        </View>
        {!offers.length && <Empty title="لا توجد عروض متاحة في هذا العرض" />}
        {offers.map((reward) => <Card key={reward.id}>
          {reward.image_url && <Image source={reward.image_url} style={styles.rewardImage} contentFit="cover" accessibilityLabel={reward.name} />}
          <View style={styles.heading}><Gift color={color.brand} size={22} /><Txt kind="heading" style={{ flex: 1 }}>{reward.name}</Txt></View>
          {!!reward.description && <Txt tone="soft">{reward.description}</Txt>}
          <Row label={kinds[reward.kind]} value={`${reward.points} نقطة`} strong />
          {reward.kind === "cash" && <Row label="الرصيد المالي" value={hidden ? "••••" : formatMoney(reward.cash)} />}
          {reward.points > data.available && <Txt kind="small" tone="soft">المتبقي {reward.points - data.available} نقطة</Txt>}
          {reward.ends_at && <Txt kind="caption" tone="soft">العرض متاح حتى {programmeDate(reward.ends_at)} بتوقيت دمشق</Txt>}
          <Button title={reward.quantity <= 0 ? "نفد العرض" : reward.points > data.available ? "تحتاجين نقاطاً إضافية" : "مراجعة الاستبدال"} small
            disabled={reward.quantity <= 0 || reward.points > data.available || !!pending} onPress={() => { setError(""); setOffer(reward); }} />
        </Card>)}
        <Txt kind="title" accessibilityRole="header">سجل الجوائز والنقاط</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.historyFilters}>
          {pointsKeys.map((kind) => <Chip key={kind} title={pointFilters[kind]} active={kind === historyFilter} onPress={() => setHistoryFilter(kind)} />)}
        </ScrollView>
        {!history.length && <Empty title="لا توجد حركات في هذه الفئة" />}
        {history.map((record) => {
          const body = <>
            <View style={styles.flex}>
              <Txt kind="small">{record.title}</Txt>
              <Txt kind="caption" tone="soft">{programmeDate(record.at)} · دمشق</Txt>
              {!!record.detail && <Txt kind="caption" tone="soft">{record.detail}</Txt>}
            </View>
            <Txt kind="small" tone={record.kind === "earned" ? "success" : "soft"}>{record.points} نقطة</Txt>
            {!!record.claim && <ChevronLeft color={color.inkSoft} size={18} />}
          </>;
          return record.claim ? <Pressable key={record.id} accessibilityRole="button" accessibilityLabel={`تفاصيل استبدال ${record.title}`}
            onPress={() => setSelected(data.claims.find((claim) => claim.id === record.claim))}
            style={({ pressed }) => [styles.historyRow, pressed && styles.pressed]}>{body}</Pressable>
            : <View key={record.id} style={styles.historyRow}>{body}</View>;
        })}
      </>}
      <Button title="تحديث النقاط والأهداف" variant="ghost" disabled={busy || loading} onPress={() => void refresh()} />
      {offer && <Sheet title="تأكيد الاستبدال" busy={busy} onClose={() => setOffer(undefined)}>
        <Animated.View entering={FadeInUp.duration(180).reduceMotion(ReduceMotion.System)}>
          <Card>
            <Gift color={color.brand} size={26} />
            <Txt kind="heading">{offer.name}</Txt>
            <Row label="النقاط المطلوبة" value={String(offer.points)} strong />
            {!pending && data && <Row label="المتبقي بعد الاستبدال" value={String(data.available - offer.points)} />}
            <Txt kind="small" tone="soft">{offer.kind === "cash" ? "يُضاف الرصيد المالي إلى محفظتك بعد تأكيد الاستبدال." : "يُسجّل طلب الجائزة لمتابعة تنفيذها مع الإدارة."}</Txt>
          </Card>
        </Animated.View>
        {!!error && <Banner tone="warning" message={error} />}
        <Button title={pending ? "التحقق من الاستبدال" : "تأكيد استبدال النقاط"} loading={busy} send onPress={() => void redeem()} />
      </Sheet>}
      {selected && <Sheet title="سجل الجائزة" onClose={() => setSelected(undefined)}>
        <Card>
          {selected.state === "fulfilled" ? <CircleCheck color={color.success} size={30} /> : <Gift color={color.brand} size={30} />}
          <Txt kind="title">{selected.reward_name}</Txt>
          <Row label="الحالة" value={selected.kind === "cash" && selected.state === "fulfilled" ? "أُضيف الرصيد إلى المحفظة" : statuses[selected.state]} strong />
          <Row label="تكلفة الاستبدال" value={`${selected.cost} نقطة`} />
          <Row label="تاريخ الطلب · دمشق" value={programmeDate(selected.created_at)} />
          {selected.decided_at && <Row label="آخر قرار · دمشق" value={programmeDate(selected.decided_at)} />}
          <Txt kind="caption" tone="soft" selectable>مرجع الاستبدال {selected.id}</Txt>
          {!!selected.note && <Txt kind="small">{selected.note}</Txt>}
        </Card>
        <Button title="تم" onPress={() => setSelected(undefined)} />
      </Sheet>}
    </ScrollView>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  hero: { padding: space.lg, gap: space.sm, borderRadius: radius.lg },
  heading: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  track: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: color.brandSoft },
  bar: { height: 8, backgroundColor: color.brand, alignSelf: "flex-end" },
  flex: { flex: 1, minWidth: 0 },
  rewardImage: { width: "100%", height: 156, borderRadius: radius.md },
  historyFilters: { ...rtlRow, gap: space.sm, paddingVertical: space.xs },
  historyRow: { ...rtlRow, minHeight: touch, padding: space.md, borderRadius: radius.md, gap: space.sm, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  pressed: { opacity: 0.75 },
}));
