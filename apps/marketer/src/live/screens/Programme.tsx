import { RtlRail } from "../storefront/RtlRail";
import React, { useEffect, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {
  ChevronDown,
  Gift,
  Search,
  Heart,
  Settings2,
  Star,
  Target,
  TicketPercent,
  Trophy,
} from "lucide-react-native";
import { SkeletonList, useToast } from "@naturecare/ui";
import { Image } from "expo-image";
import { randomUUID } from "expo-crypto";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  FadeIn,
  FadeInUp,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import {
  Banner,
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Row,
  Txt,
} from "../../design/kit";
import { ValuePulse } from "../../design/ValuePulse";
import { StateReveal } from "../../design/StateReveal";
import { SuccessCheck } from "../../design/SuccessCheck";
import { MotionIcon } from "../../design/MotionIcon";
import { timing } from "../../design/motion";
import { useCorners, usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { radius, space, touch } from "../../design/tokens";
import {
  claimClubGoal,
  claimClubReward,
  claimReward,
  loadProgramme,
  redeemGoalVoucher,
  saveClubPreference,
  type GoalVoucher,
  type Programme,
  type Reward,
  type RewardRecipient,
} from "../programme";
import { ServerError } from "../api";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { ClubGarden } from "../storefront/ClubGarden";
import { VoucherList, VoucherSheet } from "../storefront/GoalVouchers";
import { goalVoucher, voucherCredit, voucherValue } from "../storefront/vouchers";
import {
  clubLevel,
  clubRewards,
  goalClaimAction,
  rewardFilters,
  rewardProgress,
  rewardStages,
  validRecipient,
  type RewardFilter,
} from "../storefront/club";
import {
  goalProgress,
  pointsHistory,
  programmeDate,
  type PointsFilter,
} from "../storefront/pointsHistory";
type Claim = Programme["claims"][number];
type Pending = {
  id: string;
  reward: string;
  cost: number;
  recipient?: RewardRecipient;
  goal?: string;
};
const tabs = {
  store: "المتجر",
  goals: "أهدافي",
  claims: "استبدالاتي",
  history: "السجل",
};
const pointFilters: Record<PointsFilter, string> = {
  all: "الكل",
  earned: "المكتسبة",
  redeemed: "الاستبدال",
  expired: "المنتهية",
  reversed: "المعكوسة", released:"تحرير الحجز",
};
function ClubTabs({ value, onChange }: { value: keyof typeof tabs; onChange: (value: keyof typeof tabs) => void }) {
  const c = usePalette();
  const corners = useCorners();
  const [width, setWidth] = useState(0);
  const position = useSharedValue(0);
  const ids = Object.keys(tabs) as (keyof typeof tabs)[];
  const index = ids.indexOf(value);
  useEffect(() => { position.set(timing(index * width / ids.length, 180)); }, [index, width, position, ids.length]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: -position.value }] }));
  return <View accessibilityRole="tablist" onLayout={(event) => setWidth(Math.max(0, event.nativeEvent.layout.width - space.sm))}
    style={{ flexDirection: "row-reverse", padding: space.xs, borderRadius: corners.md, backgroundColor: c.surfaceAlt, position: "relative" }}>
    {width > 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", top: space.xs, bottom: space.xs, right: space.xs,
      width: width / ids.length, borderRadius: corners.sm, backgroundColor: c.brand }, indicator]} />}
    {ids.map((id) => <Pressable key={id} accessibilityRole="tab" accessibilityLabel={tabs[id]} accessibilityState={{ selected: value === id }} aria-selected={value === id}
      onPress={() => onChange(id)} style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", paddingHorizontal: space.xs, paddingVertical: space.sm, opacity: pressed ? 0.7 : 1 })}>
      <Txt kind="small" style={{ textAlign: "center", fontFamily: "ArabicBold", color: value === id ? c.onBrand : c.inkSoft }}>{tabs[id]}</Txt>
    </Pressable>)}
  </View>;
}
function ClubEmpty({ filtered, reset, goals }: { filtered: boolean; reset: () => void; goals: () => void }) {
  const c = usePalette();
  const corners = useCorners();
  return <StateReveal><Card style={{ alignItems: "center", gap: space.md, paddingVertical: space.xl }}>
    <View accessible={false} style={{ width: 64, height: 64, borderRadius: corners.lg, backgroundColor: c.goldSoft, alignItems: "center", justifyContent: "center" }}>
      <Gift size={30} color={c.goldInk} strokeWidth={1.6} />
    </View>
    <Txt kind="heading" style={{ textAlign: "center" }}>{filtered ? "لا مكافآت تطابق بحثك" : "مكافآتكِ القادمة تبدأ هنا"}</Txt>
    <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>{filtered ? "غيّري كلمة البحث أو أعيدي عرض جميع الأقسام." : "تظهر هنا الجوائز التي تتيحها الإدارة. تابعي إنجازكِ وأهدافكِ في هذه الأثناء."}</Txt>
    <Button small variant="secondary" title={filtered ? "مسح البحث والفلاتر" : "اكتشفي أهدافكِ"} onPress={filtered ? reset : goals} />
  </Card></StateReveal>;
}
function Progress({ value, label }: { value: number; label: string }) {
  const c = usePalette(),
    p = useSharedValue(0);
  useEffect(() => {
    p.set(timing(Math.max(0, Math.min(1, value)), 360));
  }, [p, value]);
  const fill = useAnimatedStyle(() => ({
    width: `${p.value * 100}%` as `${number}%`,
  }));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={{
        height: 8,
        borderRadius: 4,
        overflow: "hidden",
        backgroundColor: c.line,
      }}
    >
      <Animated.View
        style={[
          {
            height: 8,
            backgroundColor: c.brand,
            alignSelf: "flex-end",
            borderRadius: 4,
          },
          fill,
        ]}
      />
    </View>
  );
}
function RewardArt({
  reward,
  compact = false,
}: {
  reward: Reward;
  compact?: boolean;
}) {
  const c = usePalette();
  return reward.image_url ? (
    <Image
      source={{ uri: reward.image_url }}
      accessibilityLabel={reward.name}
      contentFit="contain"
      transition={0}
      style={{
        width: compact ? 64 : "100%",
        height: compact ? 64 : 140,
        borderRadius: radius.md,
        backgroundColor: c.surfaceAlt,
      }}
    />
  ) : (
    <LinearGradient
      colors={[c.brandSoft, c.surfaceAlt]}
      style={{
        height: compact ? 64 : 140,
        width: compact ? 64 : "100%",
        borderRadius: radius.md,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Gift color={c.brand} size={compact ? 30 : 48} aria-hidden />
    </LinearGradient>
  );
}
export function ProgrammeScreen({
  owner,
  hidden,
  name = "",
  onChange,
}: {
  owner: string;
  hidden: boolean;
  name?: string;
  onChange?: () => void;
}) {
  const c = usePalette(),
    s = useStyles(),
    dimensions = useWindowDimensions(),
    columns = dimensions.width >= 400 && dimensions.fontScale <= 1.15;
  const [data, setData] = useState<Programme | null>(),
    [tab, setTab] = useState<keyof typeof tabs>("store"),
    [filter, setFilter] = useState<RewardFilter>("all"),
    [search, setSearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<PointsFilter>("all"),
    [offer, setOffer] = useState<Reward>(),
    [goalOffer, setGoalOffer] = useState<string>(),
    [selected, setSelected] = useState<Claim>(),
    [pending, setPending] = useState<Pending>(),
    [voucher, setVoucher] = useState<GoalVoucher>(),
    [voucherError, setVoucherError] = useState("");
  const toast = useToast();
  const [recipient, setRecipient] = useState<RewardRecipient>({
      name,
      phone: "",
      address: "",
    }),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [settings, setSettings] = useState(false),
    [levelDetails, setLevelDetails] = useState(false),
    [now, setNow] = useState(() => Date.now());
  const running = useRef(false),
    mounted = useRef(true),
    generation = useRef(0),
    key = "claim." + owner,
    hasClub = data?.club_schema === 1,
    level = data ? clubLevel(data) : null,
    target = data?.target;
  const gardenProgress = target?.available_now
      ? rewardProgress(data!.available, target)
      : (level?.progress ?? 0),
    offers = data ? clubRewards(data, filter, search) : [],
    history = data
      ? pointsHistory(data, now).filter(
          (r) => historyFilter === "all" || r.kind === historyFilter,
        )
      : [];
  function accept(next: Programme) {
    if (mounted.current) {
      setData(next);
      onChange?.();
    }
  }
  async function refresh() {
    if (running.current) return;
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const next = await loadProgramme();
      if (mounted.current && request === generation.current) setData(next);
    } catch (e) {
      if (mounted.current && request === generation.current)
        setError((e as Error).message);
    } finally {
      if (mounted.current && request === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    const request = ++generation.current;
    void Promise.all([loadProgramme(), vault.get<Pending>(key)])
      .then(([next, saved]) => {
        if (mounted.current && request === generation.current) {
          setData(next);
          setPending(saved ?? undefined);
        }
      })
      .catch((e: Error) => {
        if (mounted.current && request === generation.current)
          setError(e.message);
      })
      .finally(() => {
        if (mounted.current && request === generation.current)
          setLoading(false);
      });
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
  }, [key]);
  async function preference(
    action: string,
    reward: string | null = null,
    value: string | null = null,
  ) {
    if (running.current) return;
    running.current = true;
    ++generation.current;
    setBusy(true);
    setError("");
    try {
      accept(await saveClubPreference(action, reward, value));
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy(false);
        setLoading(false);
      }
    }
  }
  async function redeem() {
    if (running.current || (!offer && !pending)) return;
    if (!pending && goalOffer && goalClaimAction(data?.goals.find((g) => g.id === goalOffer), now) !== "claim") {
      setOffer(undefined);
      setGoalOffer(undefined);
      setError("تغيّر استحقاق جائزة التحدي أو انتهت مهلة المطالبة. حدّثي أهدافكِ لمراجعتها.");
      return;
    }
    running.current = true;
    ++generation.current;
    setBusy(true);
    setError("");
    const claim = pending ?? {
      id: randomUUID(),
      reward: offer!.id,
      cost: offer!.points,
      goal: goalOffer,
      recipient: {
        ...recipient,
        expected_cash: offer!.cash,
        expected_terms: offer!.terms ?? "",
        expected_delivery: offer!.delivery_method ?? "",
      },
    };
    try {
      await vault.set(key, claim);
      if (mounted.current) setPending(claim);
      const next = claim.goal
        ? await claimClubGoal(
            claim.id,
            claim.goal,
            claim.recipient ?? recipient,
          )
        : hasClub
          ? await claimClubReward(
              claim.id,
              claim.reward,
              claim.cost,
              claim.recipient ?? recipient,
            )
          : await claimReward(claim.id, claim.reward, claim.cost);
      await vault.remove(key).catch(() => {});
      if (mounted.current) {
        accept(next);
        setPending(undefined);
        setOffer(undefined);
        setGoalOffer(undefined);
        setSelected(next.claims.find((x) => x.id === claim.id));
        setTab("claims");
        setNotice("سُجّل الاستبدال بنجاح. تابعي رحلة جائزتك من استبدالاتي.");
      }
    } catch (e) {
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(key).catch(() => {});
        if (mounted.current) setPending(undefined);
      }
      if (mounted.current) setError((e as Error).message);
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy(false);
        setLoading(false);
      }
    }
  }
  async function applyVoucher(order: string | null) {
    if (running.current || !voucher) return;
    running.current = true;
    ++generation.current;
    setBusy(true);
    setVoucherError("");
    const used = voucher;
    let definitive = false;
    try {
      const next = await redeemGoalVoucher(used.id, order);
      if (!mounted.current) return;
      accept(next);
      setVoucher(undefined);
      const done = next.vouchers?.find((v) => v.id === used.id);
      const amount = Number(done?.amount ?? voucherCredit(used, next.voucher_orders?.find((o) => o.id === order)));
      toast.show({ title: "أُضيفت قيمة القسيمة إلى رصيدك", message: hidden ? used.code : `${formatMoney(amount)} · ${used.code}`, meaning: "done" });
    } catch (e) {
      definitive = e instanceof ServerError && e.definitive;
      if (mounted.current) setVoucherError((e as Error).message);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
    // A refusal (used elsewhere, expired, goal changed after returns) refreshes the cards to the server's truth.
    if (definitive && mounted.current) void refresh();
  }
  const review = (r: Reward) => {
    setError("");
    setGoalOffer(undefined);
    setOffer(r);
  };
  return (
    <ScrollView
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void refresh()}
          tintColor={c.brand}
        />
      }
    >
      <LinearGradient colors={[c.heroFrom, c.heroTo]} style={s.hero}>
        <View style={s.row}>
          <View style={s.flex}>
            <Txt kind="small" tone="onHero">نادي NatureCare</Txt>
            <Txt kind="heading" tone="onHero">كل إنجاز يقرّبكِ</Txt>
          </View>
          <View accessible={false} style={{ width: 48, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: c.heroFrom }}>
            <Star color={c.goldSoft} size={25} strokeWidth={1.6} />
          </View>
        </View>
        <View style={[s.row, { alignItems: "baseline" }]}>
          <ValuePulse value={data?.available ?? "—"}><Txt kind="display" tone="onHero">{data ? data.available.toLocaleString("ar-SY") : "—"}</Txt></ValuePulse>
          <Txt kind="small" tone="onHero">نقطة متاحة</Txt>
        </View>
        {hasClub && <View style={s.heroMetrics}>
          <Txt kind="caption" tone="onHero">متوقعة {data?.expected ?? "—"}</Txt>
          <Txt kind="caption" tone="onHero">محجوزة {data?.reserved ?? "—"}</Txt>
        </View>}
      </LinearGradient>
      {loading && !data && <SkeletonList count={3} lines={2} />}
      {!!error && (
        <Banner
          tone="warning"
          message={error}
          action={
            !offer
              ? { title: "إعادة المحاولة", onPress: () => void refresh() }
              : undefined
          }
        />
      )}
      {!!notice && <Banner tone="success" message={notice} />}
      {data === null && <Empty title="برنامج النقاط غير مفعّل" />}
      {!!data?.debt && (
        <Banner
          tone="warning"
          message={`يُسوّى عجز ${data.debt} نقطة من اكتسابك القادم.`}
        />
      )}
      {pending && !offer && (
        <Button
          title="التحقق من الاستبدال السابق"
          loading={busy}
          onPress={() => void redeem()}
        />
      )}
      {!!data?.expiring && tab === "store" && (
        <Card>
          <Txt kind="small" tone="warning">
            {data.expiring} نقطة تنتهي خلال ٣٠ يوماً
          </Txt>
          {!!data.next_expiry && (
            <Txt kind="caption" tone="soft">
              أقرب انتهاء {programmeDate(data.next_expiry)} · دمشق
            </Txt>
          )}
          <Button
            title="مكافآت أستطيع الاستفادة منها"
            small
            variant="secondary"
            onPress={() => setFilter("available")}
          />
        </Card>
      )}
      {data && (
        <>
          <ClubTabs value={tab} onChange={setTab} />
          <Animated.View
            key={tab}
            entering={FadeIn.duration(140).reduceMotion(ReduceMotion.System)}
            style={s.section}
          >
            {tab === "store" && (
              <>
                {target && (
                  <Card>
                    <View style={s.row}>
                      <RewardArt reward={target} compact />
                      <View style={s.flex}>
                        <Txt kind="caption" tone="brand">
                          مكافأتي القادمة
                        </Txt>
                        <Txt kind="heading">{target.name}</Txt>
                      </View>
                      <Target color={c.brand} size={23} aria-hidden />
                    </View>
                    <Progress
                      value={rewardProgress(data.available, target)}
                      label={`التقدم نحو ${target.name}`}
                    />
                    <Txt kind="small" tone="soft">
                      {!target.available_now
                        ? "الجائزة غير متاحة حالياً؛ اختاري هدفاً آخر."
                        : data.available >= target.points
                          ? "وصلتِ إلى هدفك! راجعي الاستبدال."
                          : `باقي لكِ ${target.points - data.available} نقطة`}
                    </Txt>
                    {!!target.available_now && (
                      <Button
                        title="عرض مكافأتي"
                        small
                        variant="secondary"
                        onPress={() => review(target)}
                      />
                    )}
                  </Card>
                )}
                <Field
                  icon={Search}
                  label="ابحثي عن مكافأة"
                  value={search}
                  onChangeText={setSearch}
                  placeholder="منتج، حقيبة، رصيد…"
                />
                <RtlRail contentContainerStyle={s.strip}>
                  {(Object.keys(rewardFilters) as RewardFilter[]).map((id) => (
                    <Chip
                      key={id}
                      title={rewardFilters[id]}
                      active={filter === id}
                      onPress={() => setFilter(id)}
                    />
                  ))}
                </RtlRail>
                {!offers.length && (
                  <ClubEmpty filtered={!!search.trim() || filter !== "all"}
                    reset={() => { setSearch(""); setFilter("all"); }} goals={() => setTab("goals")} />
                )}
                <View style={s.grid}>
                  {offers.map((r, index) => (
                    <Animated.View
                      key={r.id}
                      style={columns ? s.column : s.full}
                      entering={FadeInUp.duration(220)
                        .delay(Math.min(index, 5) * 40)
                        .reduceMotion(ReduceMotion.System)}
                    >
                      <Card style={{ height: "100%" }}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`تفاصيل ${r.name}`}
                          onPress={() => review(r)}
                          style={({ pressed }) => pressed && s.pressed}
                        >
                          <RewardArt reward={r} />
                        </Pressable>
                        <View style={s.row}>
                          <View style={s.flex}>
                            <Txt kind="caption" tone="soft">
                              {r.category === "sales"
                                ? "أدوات تساعدكِ على البيع"
                                : r.kind === "cash"
                                  ? "رصيد مالي"
                                  : r.kind === "product"
                                    ? "منتج NatureCare"
                                    : "هدية أو خدمة"}
                            </Txt>
                            <Txt kind="heading">{r.name}</Txt>
                          </View>
                          {hasClub && (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`${data.favourites?.includes(r.id) ? "إزالة من" : "إضافة إلى"} المفضلة: ${r.name}`}
                              accessibilityState={{
                                selected: data.favourites?.includes(r.id),
                                disabled: busy,
                              }}
                              disabled={busy}
                              style={s.iconButton}
                              onPress={() =>
                                void preference(
                                  "favourite",
                                  r.id,
                                  String(!data.favourites?.includes(r.id)),
                                )
                              }
                            >
                              {({ pressed }) => (
                                <MotionIcon
                                  icon={Heart}
                                  color={c.brand}
                                  fill={
                                    data.favourites?.includes(r.id)
                                      ? c.brand
                                      : "none"
                                  }
                                  size={21}
                                  pressed={pressed}
                                />
                              )}
                            </Pressable>
                          )}
                        </View>
                        <Txt kind="heading" tone="brand">
                          {r.points.toLocaleString("ar-SY")} نقطة
                        </Txt>
                        <Txt
                          kind="caption"
                          tone={r.quantity === 0 ? "warning" : "soft"}
                        >
                          {r.quantity === 0
                            ? "بانتظار عودة التوفر"
                            : r.points <= data.available
                              ? "متاحة برصيدك الآن"
                              : `تحتاجين ${r.points - data.available} نقطة إضافية`}
                        </Txt>
                        <Button
                          title="اكتشفي المكافأة"
                          variant="secondary"
                          small
                          onPress={() => review(r)}
                        />
                      </Card>
                    </Animated.View>
                  ))}
                </View>
              </>
            )}
            {tab === "goals" && (
              <>
                {hasClub && (
                  <Card>
                    <View style={s.row}>
                      <Trophy color={c.goldInk} size={26} aria-hidden />
                      <View style={s.flex}>
                        <Txt kind="caption" tone="soft">
                          مستواكِ خلال آخر {data.level_days} يوماً
                        </Txt>
                        <Txt kind="title">
                          {level?.current?.title ?? "بداية"}
                        </Txt>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="تفضيلات نادي NatureCare"
                        style={s.iconButton}
                        onPress={() => setSettings(true)}
                      >
                        <Settings2 color={c.brand} size={22} />
                      </Pressable>
                    </View>
                    <Progress
                      value={level?.progress ?? 0}
                      label="التقدم للمستوى التالي"
                    />
                    <Txt kind="small" tone="soft">
                      {level?.next
                        ? `${Math.max(0, level.next.threshold - (data.level_points ?? 0))} نقطة إنجاز للوصول إلى ${level.next.title}`
                        : "وصلتِ إلى أعلى مستوى تقدير"}
                    </Txt>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: levelDetails }}
                      onPress={() => setLevelDetails((value) => !value)} style={({ pressed }) => ({ minHeight: touch, flexDirection: "row-reverse", gap: space.sm, alignItems: "center", opacity: pressed ? 0.7 : 1 })}>
                      <Txt kind="small" tone="brand">كيف يُحسب مستواي؟</Txt><ChevronDown color={c.brand} size={18} style={{ transform: [{ rotate: levelDetails ? "180deg" : "0deg" }] }} />
                    </Pressable>
                    {levelDetails && <StateReveal><Txt kind="caption" tone="soft">الاستبدال لا يخفض مستواكِ. يُحسب صافي الاكتساب بعد المرتجعات ضمن الفترة.</Txt></StateReveal>}
                    {!!level?.current?.benefits && (
                      <Txt kind="small">{level.current.benefits}</Txt>
                    )}
                    {data.preferences?.garden !== "hide" && (
                      <ClubGarden
                        personalTarget={!!target?.available_now}
                        progress={gardenProgress}
                        compact={data.preferences?.garden !== "show"}
                      />
                    )}
                  </Card>
                )}
                <VoucherList data={data} now={now} hidden={hidden} busy={busy}
                  onUse={(v) => { setVoucherError(""); setVoucher(v); }} />
                <Txt kind="heading" accessibilityRole="header">
                  تحديات تصنع فرقاً
                </Txt>
                {!data.goals.length && (
                  <Empty
                    title="بانتظار تحديك القادم"
                    body="تظهر هنا التحديات التي تطلقها الإدارة لحسابك أو فريقك."
                  />
                )}
                {data.goals.map((g) => (
                  <Card key={g.id}>
                    <View style={s.row}>
                      <Target color={c.brand} size={24} aria-hidden />
                      <Txt kind="heading" style={s.flex}>
                        {g.title}
                      </Txt>
                    </View>
                    <Txt kind="heading" tone="brand">
                      {g.progress.toLocaleString("ar-SY")} من {g.target.toLocaleString("ar-SY")}
                    </Txt>
                    <Progress
                      value={goalProgress(g.progress, g.target) / 100}
                      label={`تقدم ${g.title}`}
                    />
                    <Txt kind="small">{g.reward}</Txt>
                    {!!goalVoucher(g) && (() => {
                      const earned = data.vouchers?.find((v) => v.goal_id === g.id);
                      return (
                        <View style={s.voucherLine}>
                          <TicketPercent size={18} color={c.goldInk} strokeWidth={1.7} aria-hidden />
                          <Txt kind="caption" tone={earned ? "success" : "gold"} style={s.flex}>
                            {earned
                              ? `حصلتِ على قسيمة هذا الهدف · تجدينها في قسائمي`
                              : `قسيمة عند الإنجاز: ${voucherValue(goalVoucher(g))} · صالحة ${goalVoucher(g)!.days} يوماً`}
                          </Txt>
                        </View>
                      );
                    })()}
                    {g.metric === "team_orders" && (
                      <Txt kind="caption" tone="soft">
                        مساهمتكِ {g.contribution ?? 0} طلب · الحد الأدنى{" "}
                        {g.minimum_contribution ?? 1}
                      </Txt>
                    )}
                    <Txt kind="caption" tone="soft">
                      {programmeDate(g.ends_at)} · دمشق ·{" "}
                      {Date.parse(g.ends_at) <= now
                        ? "انتهت الفترة"
                        : "الاحتساب من التسليم بعد معالجة المرتجعات"}
                    </Txt>
                    {goalClaimAction(g, now) === "claim" && (
                        <Button
                          title="المطالبة بجائزة التحدي"
                          small
                          disabled={busy || !!pending}
                          onPress={() => {
                            setGoalOffer(g.id);
                            setOffer({ ...g.prize!, points: 0 });
                            setError("");
                          }}
                        />
                      )}
                    {goalClaimAction(g, now) === "track" && (
                      <Button
                        title="متابعة جائزة التحدي"
                        small
                        variant="secondary"
                        onPress={() => setTab("claims")}
                      />
                    )}
                  </Card>
                ))}
              </>
            )}
            {tab === "claims" && (
              <>
                {!data.claims.length && (
                  <Empty
                    title="أول مكافأة بانتظاركِ"
                    body="بعد الاستبدال تظهر هنا مراحل تجهيز الجائزة وتسليمها."
                  />
                )}
                {data.claims.map((x) => (
                  <Pressable
                    key={x.id}
                    accessibilityRole="button"
                    accessibilityLabel={`تفاصيل الجائزة ${x.reward_name}`}
                    onPress={() => setSelected(x)}
                    style={({ pressed }) => pressed && s.pressed}
                  >
                    <Card>
                      <View style={s.row}>
                        <Gift color={c.brand} size={24} aria-hidden />
                        <View style={s.flex}>
                          <Txt kind="heading">{x.reward_name}</Txt>
                          <Txt kind="caption" tone="soft">
                            {x.request_no
                              ? `طلب جائزة #${x.request_no}`
                              : programmeDate(x.created_at)}
                          </Txt>
                        </View>
                      </View>
                      <Txt
                        kind="small"
                        tone={x.state === "fulfilled" ? "success" : "soft"}
                      >
                        {x.kind === "cash" && x.state === "fulfilled"
                          ? "أُضيف الرصيد إلى محفظتك"
                          : rewardStages[x.stage ?? x.state]}
                      </Txt>
                      <Txt kind="caption" tone="soft">
                        {x.cost ? `${x.cost} نقطة` : "جائزة تحدٍ دون خصم نقاط"} ·
                        عرض التفاصيل
                      </Txt>
                    </Card>
                  </Pressable>
                ))}
              </>
            )}
            {tab === "history" && (
              <>
                <RtlRail contentContainerStyle={s.strip}>
                  {(Object.keys(pointFilters) as PointsFilter[]).map((id) => (
                    <Chip
                      key={id}
                      title={pointFilters[id]}
                      active={historyFilter === id}
                      onPress={() => setHistoryFilter(id)}
                    />
                  ))}
                </RtlRail>
                {!history.length && (
                  <Empty title="لا توجد حركات في هذه الفئة" />
                )}
                {history.map((r) => (
                  <View key={r.id} style={s.historyRow}>
                    <View style={s.flex}>
                      <Txt kind="small">{r.title}</Txt>
                      <Txt kind="caption" tone="soft">
                        {programmeDate(r.at)} · دمشق
                      </Txt>
                      {!!r.detail && (
                        <Txt kind="caption" tone="soft">
                          {r.detail}
                        </Txt>
                      )}
                    </View>
                    <Txt
                      kind="small"
                      tone={r.kind === "earned" || r.kind === "released" ? "success" : "soft"}
                    >
                      {r.kind === "earned" || r.kind === "released" ? "+" : "−"}
                      {r.points}
                    </Txt>
                    {!!r.claim && (
                      <Button
                        title="تفاصيل"
                        small
                        variant="ghost"
                        onPress={() =>
                          setSelected(data.claims.find((x) => x.id === r.claim))
                        }
                      />
                    )}
                  </View>
                ))}
              </>
            )}
          </Animated.View>
        </>
      )}
      {offer && (
        <Sheet
          title="مكافأتك من NatureCare"
          busy={busy}
          onClose={() => setOffer(undefined)}
          footer={<Button
            title={
              pending
                ? "التحقق من الاستبدال السابق"
                : offer.quantity === 0
                  ? "الجائزة غير متوفرة"
                  : offer.points > (data?.available ?? 0)
                    ? "تحتاجين نقاطاً إضافية"
                    : "تأكيد الاستبدال"
            }
            send
            loading={busy}
            disabled={
              !pending &&
              (offer.quantity <= 0 ||
                offer.points > (data?.available ?? 0) ||
                (hasClub &&
                  offer.kind !== "cash" &&
                  !validRecipient(
                    recipient.name,
                    recipient.phone,
                    recipient.address,
                  )))
            }
            onPress={() => void redeem()}
          />}
        >
          <RewardArt reward={offer} />
          <Txt kind="title">{offer.name}</Txt>
          <Txt kind="small" tone="soft">
            {offer.description}
          </Txt>
          <Row label="النقاط المطلوبة" value={`${offer.points} نقطة`} strong />
          <Row
            label="رصيدكِ بعد الاستبدال"
            value={`${Math.max(0, (data?.available ?? 0) - offer.points)} نقطة`}
          />
          {offer.kind === "cash" && (
            <Row
              label="المبلغ المضاف للمحفظة"
              value={hidden ? "••••" : formatMoney(offer.cash)}
            />
          )}
          <Txt kind="small">
            {offer.delivery_method ||
              (offer.kind === "cash"
                ? "إضافة فورية إلى المحفظة بعد التأكيد"
                : "تنسيق الاستلام مع الإدارة")}
          </Txt>
          {!!offer.terms && (
            <Txt kind="small" tone="soft">
              {offer.terms}
            </Txt>
          )}
          {hasClub && offer.kind !== "cash" && (
            <>
              <Field
                label="اسم مستلمة الجائزة"
                value={recipient.name}
                maxLength={120}
                onChangeText={(v) => setRecipient((r) => ({ ...r, name: v }))}
              />
              <Field
                label="رقم التواصل"
                value={recipient.phone}
                maxLength={16}
                keyboardType="phone-pad"
                ltr
                onChangeText={(v) =>
                  setRecipient((r) => ({
                    ...r,
                    phone: v.replace(/[\s()-]/g, ""),
                  }))
                }
              />
              <Field
                label="عنوان استلام الجائزة"
                value={recipient.address}
                maxLength={500}
                multiline
                onChangeText={(v) =>
                  setRecipient((r) => ({ ...r, address: v }))
                }
              />
            </>
          )}
          {!!error && <Banner tone="warning" message={error} />}

          {hasClub && !goalOffer && (
            <Button
              title={
                data?.preferences?.target_reward === offer.id
                  ? "إزالة من هدفي"
                  : "هذه مكافأتي القادمة"
              }
              variant="secondary"
              loading={busy}
              onPress={() =>
                void preference(
                  "target",
                  data?.preferences?.target_reward === offer.id
                    ? null
                    : offer.id,
                )
              }
            />
          )}
          <Txt kind="caption" tone="soft">
            اختيار هدف لا يحجز نقاطاً أو مخزوناً. تُحجز النقاط عند الاستبدال؛
            إعادتها عند الإلغاء تخضع لصلاحية دفعاتها.
          </Txt>
        </Sheet>
      )}
      {selected && (
        <Sheet
          title={`رحلة جائزتك${selected.request_no ? ` #${selected.request_no}` : ""}`}
          onClose={() => setSelected(undefined)}
        >
          {selected.state === "fulfilled" ? (
            <SuccessCheck size={48} />
          ) : (
            <Gift size={36} color={c.brand} />
          )}
          <Txt kind="title">{selected.reward_name}</Txt>
          <Row
            label="الحالة"
            value={
              selected.kind === "cash" && selected.state === "fulfilled"
                ? "أُضيف الرصيد للمحفظة"
                : rewardStages[selected.stage ?? selected.state]
            }
            strong
          />
          {selected.state !== "rejected" &&
            selected.kind !== "cash" &&
            (
              ["pending", "preparing", "with_captain", "fulfilled"] as const
            ).map((stage, index) => (
              <View key={stage} style={s.row}>
                <View
                  style={[
                    s.step,
                    {
                      backgroundColor:
                        index <=
                        [
                          "pending",
                          "preparing",
                          "with_captain",
                          "fulfilled",
                        ].indexOf(selected.stage ?? selected.state)
                          ? c.brand
                          : c.line,
                    },
                  ]}
                />
                <Txt kind="small">{rewardStages[stage]}</Txt>
              </View>
            ))}
          <Row label="النقاط" value={String(selected.cost)} />
          <Row label="تاريخ الطلب" value={programmeDate(selected.created_at)} />
          {!!selected.address && (
            <Txt kind="small">
              {selected.recipient_name} · {selected.phone}
              {"\n"}
              {selected.address}
            </Txt>
          )}
          {!!selected.note && <Txt kind="small">{selected.note}</Txt>}
          <Txt kind="caption" tone="soft" selectable>
            مرجع الاستبدال {selected.id}
          </Txt>
          <Button title="تم" onPress={() => setSelected(undefined)} />
        </Sheet>
      )}
      {voucher && data && (
        <VoucherSheet voucher={voucher} data={data} hidden={hidden} busy={busy} error={voucherError}
          onClose={() => setVoucher(undefined)} onConfirm={(order) => void applyVoucher(order)} />
      )}
      {settings && data && (
        <Sheet
          title="تفضيلات نادي NatureCare"
          busy={busy}
          onClose={() => setSettings(false)}
        >
          <Txt kind="heading">حديقة إنجازك</Txt>
          {(
            [
              ["show", "عرض كامل"],
              ["compact", "عرض مختصر"],
              ["hide", "إخفاء الحديقة"],
            ] as const
          ).map(([id, title]) => (
            <Chip
              key={id}
              title={title}
              active={data.preferences?.garden === id}
              disabled={busy}
              onPress={() => void preference("garden", null, id)}
            />
          ))}
          <Button
            title={
              data.preferences?.expiry_reminders
                ? "إيقاف تنبيه انتهاء النقاط"
                : "تفعيل تنبيه انتهاء النقاط"
            }
            variant="secondary"
            loading={busy}
            onPress={() =>
              void preference(
                "reminders",
                null,
                String(!data.preferences?.expiry_reminders),
              )
            }
          />
          <Button
            title={
              data.preferences?.account_target
                ? "إخفاء هدفي من حسابي"
                : "إظهار هدفي في حسابي"
            }
            variant="secondary"
            loading={busy}
            onPress={() =>
              void preference(
                "account_target",
                null,
                String(!data.preferences?.account_target),
              )
            }
          />
          <Txt kind="caption" tone="soft">
            تنبيه مجمّع واحد يومياً، وفق إشعارات الحساب.
          </Txt>
          {[3, 7, 14, 30].map((days) => (
            <Chip
              key={days}
              title={`قبل ${days} أيام`}
              active={data.preferences?.remind_days === days}
              disabled={busy}
              onPress={() => void preference("remind_days", null, String(days))}
            />
          ))}
          <Button title="تم" onPress={() => setSettings(false)} />
        </Sheet>
      )}
    </ScrollView>
  );
}
const useStyles = themedStyles((c, corners) =>
  StyleSheet.create({
    page: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
    hero: { padding: space.lg, gap: space.xs, borderRadius: corners.lg },
    heroMetrics: {
      ...rtlRow,
      flexWrap: "wrap",
      gap: space.lg,
      paddingTop: space.xs,
    },
    row: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
    flex: { flex: 1, minWidth: 0 },
    strip: { ...rtlRow, gap: space.sm, paddingVertical: space.xs },
    section: { gap: space.md },
    grid: { ...rtlRow, alignItems: "stretch", flexWrap: "wrap", gap: space.md },
    column: { width: "48%", flexGrow: 1, maxWidth: "49%" },
    full: { width: "100%" },
    iconButton: {
      width: touch,
      height: touch,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.pill,
    },
    pressed: { opacity: 0.72 },
    historyRow: {
      ...rtlRow,
      gap: space.sm,
      flexWrap: "wrap",
      padding: space.lg,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radius.md,
      backgroundColor: c.surface,
    },
    tabs: { ...rtlRow, gap: space.xs },
    tab: {
      flex: 1,
      minWidth: 0,
      minHeight: touch,
      justifyContent: "center",
      padding: space.sm,
      borderWidth: 1,
      borderColor: c.fieldLine,
      borderRadius: radius.pill,
    },
    step: { width: 12, height: 12, borderRadius: 6 },
    voucherLine: { ...rtlRow, gap: space.sm, paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: corners.sm, backgroundColor: c.goldSoft },
  }),
);
