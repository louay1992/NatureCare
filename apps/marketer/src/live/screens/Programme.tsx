import React, { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { CircleCheck, Gift, Star, Target } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Empty, Row, Txt } from "../../design/kit";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatDate, formatMoney } from "../../design/format";
import { radius, space } from "../../design/tokens";
import { claimReward, loadProgramme, type Programme, type Reward } from "../programme";
import { ServerError } from "../api";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";

type Pending = { id: string; reward: string; cost: number };
const statuses = { pending: "قيد التنفيذ", fulfilled: "تم التسليم", rejected: "أُلغي وأُعيدت النقاط" };
const kinds = { cash: "رصيد مالي", product: "منتج", gift: "هدية أو خدمة" };

export function ProgrammeScreen({ owner, hidden }: { owner: string; hidden: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const [data, setData] = useState<Programme | null>();
  const [filter, setFilter] = useState<"all" | "available">("all");
  const [offer, setOffer] = useState<Reward>();
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);
  const key = "claim." + owner;
  async function refresh() {
    setError("");
    try { setData(await loadProgramme()); } catch (problem) { setError((problem as Error).message); }
  }
  useEffect(() => {
    let live = true;
    void Promise.all([loadProgramme(), vault.get<Pending>(key)]).then(([next, saved]) => {
      if (live) { setData(next); setPending(saved ?? undefined); }
    }).catch((problem: Error) => { if (live) setError(problem.message); });
    return () => { live = false; };
  }, [key]);
  async function redeem() {
    if (running.current || (!pending && !offer)) return;
    running.current = true;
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
      setNotice("سُجّل الاستبدال. تابعي حالته من سجل الجوائز.");
    } catch (problem) {
      const err = problem as Error;
      if (err instanceof ServerError && err.definitive) {
        await vault.remove(key).catch(() => {});
        setPending(undefined);
      }
      setError(err.message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const offers = data?.rewards.filter((reward) => filter === "all" || (reward.points <= data.available && reward.quantity > 0)) ?? [];
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <LinearGradient colors={[color.heroFrom, color.heroTo]} style={styles.hero}>
        <View style={styles.heading}>
          <Star size={26} color={color.goldSoft} />
          <Txt kind="heading" tone="onHero">نقاطك المتاحة</Txt>
        </View>
        <Txt kind="display" tone="onHero">{data?.available ?? "—"}</Txt>
        {!!data?.expiring && <Txt kind="small" tone="onHero">{data.expiring} نقطة تنتهي خلال 30 يوماً</Txt>}
      </LinearGradient>
      {!!error && !offer && <Banner tone="warning" message={error} />}
      {!!notice && <Banner tone="success" message={notice} />}
      {!data && <Empty title={data === null ? "برنامج النقاط غير مفعّل" : "جارٍ تحميل البرنامج"} />}
      {pending && !offer && <Button title="متابعة التحقق من الاستبدال السابق" onPress={() => void redeem()} loading={busy} />}
      {!!data?.debt && <Banner tone="warning" message={`يُسوّى عجز ${data.debt} نقطة من اكتسابك القادم.`} />}
      {!!data?.goals.length && <>
        <Txt kind="title">أهداف المبيعات</Txt>
        {data.goals.map((goal) => <Card key={goal.id}>
          <View style={styles.heading}><Target color={color.brand} size={22} /><Txt kind="heading">{goal.title}</Txt></View>
          <Txt kind="title" tone="brand">{goal.progress} من {goal.target}</Txt>
          <View style={styles.track}><View style={[styles.bar, { width: `${Math.min(100, goal.progress * 100 / goal.target)}%` }]} /></View>
          <Row label="الجائزة" value={goal.reward} />
          <Row label="نهاية الهدف" value={formatDate(goal.ends_at)} tone="soft" />
        </Card>)}
      </>}
      {data && <>
        <Txt kind="title">متجر الاستبدال</Txt>
        <View style={styles.heading}>
          <Chip radio title="كل العروض" active={filter === "all"} onPress={() => setFilter("all")} />
          <Chip radio title="متاح برصيدي" active={filter === "available"} onPress={() => setFilter("available")} />
        </View>
        {!offers.length && <Empty title="لا توجد عروض متاحة في هذا العرض" />}
        {offers.map((reward) => <Card key={reward.id}>
          <View style={styles.heading}><Gift color={color.brand} size={22} /><Txt kind="heading" style={{ flex: 1 }}>{reward.name}</Txt></View>
          {!!reward.description && <Txt tone="soft">{reward.description}</Txt>}
          <Row label={kinds[reward.kind]} value={`${reward.points} نقطة`} strong />
          {reward.kind === "cash" && <Row label="الرصيد المالي" value={hidden ? "••••" : formatMoney(reward.cash)} />}
          <Button title={reward.quantity <= 0 ? "نفد العرض" : reward.points > data.available ? "تحتاجين نقاطاً إضافية" : "مراجعة الاستبدال"} small
            disabled={reward.quantity <= 0 || reward.points > data.available || !!pending} onPress={() => setOffer(reward)} />
        </Card>)}
        <Txt kind="title">سجل الجوائز والنقاط</Txt>
        {data.claims.map((claim) => <Card key={claim.id}>
          <Row label={claim.reward_name} value={statuses[claim.state]} strong />
          <Row label={formatDate(claim.created_at)} value={`${claim.cost} نقطة`} tone="soft" />
          {claim.note && <Txt kind="small">{claim.note}</Txt>}
        </Card>)}
        {data.lots.map((lot) => <Card key={lot.order_id}>
          <Row label={`طلب ${lot.order_no}`} value={`${lot.earned} نقطة`} strong />
          <Row label={lot.reversed_at ? "عُكست بالمرتجع" : lot.expires_at ? `تنتهي ${formatDate(lot.expires_at)}` : "تاريخ الاكتساب"}
            value={formatDate(lot.earned_at)} tone="soft" />
        </Card>)}
      </>}
      <Button title="تحديث النقاط والأهداف" variant="ghost" onPress={() => void refresh()} />
      {offer && <Sheet title="تأكيد الاستبدال" busy={busy} onClose={() => setOffer(undefined)}>
        <Animated.View entering={FadeInUp.duration(180).reduceMotion(ReduceMotion.System)}>
          <Card>
            <CircleCheck color={color.brand} size={26} />
            <Txt kind="heading">{offer.name}</Txt>
            <Row label="النقاط المطلوبة" value={String(offer.points)} strong />
            {!pending && data && <Row label="المتبقي بعد الاستبدال" value={String(data.available - offer.points)} />}
          </Card>
        </Animated.View>
        {!!error && <Banner tone="warning" message={error} />}
        <Button title={pending ? "التحقق من الاستبدال" : "تأكيد استبدال النقاط"} loading={busy} send onPress={() => void redeem()} />
      </Sheet>}
    </ScrollView>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  hero: { padding: space.lg, gap: space.sm, borderRadius: radius.lg },
  heading: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  track: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: color.brandSoft },
  bar: { height: 8, backgroundColor: color.brand },
}));
