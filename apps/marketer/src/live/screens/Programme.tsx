import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {
  CloudOff,
  Gift,
  History,
  Hourglass,
  Search,
  Settings2,
  Star,
  Target,
  TicketPercent,
  Trophy,
  X,
} from "lucide-react-native";
import { OfferTag, PumpCounter, SkeletonBlock, StatePanel, useToast } from "@naturecare/ui";
import { randomUUID } from "expo-crypto";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  FadeIn,
  ReduceMotion,
  withTiming,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import {
  Banner,
  Button,
  Card,
  Field,
  Row,
  Txt,
} from "../../design/kit";
import { SuccessCheck } from "../../design/SuccessCheck";
import { timing } from "../../design/motion";
import { useCorners, usePalette, themedStyles, useTextScale, useThemeName } from "../../design/Theme";
import { useFeedback, useNotify } from "../../design/Feedback";
import { formatMoney, formatQty, keepUnit, pointsCount, pointsUnit } from "../../design/format";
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
import { RankScrollView, RankStage } from "../rank/RankStage";
import { RankBadge } from "../rank/RankBadge";
import { rankOf } from "../rank/rank";
import { vault } from "../vault";
import { rtlRow, Sheet } from "../storefront/controls";
import { ClubGarden } from "../storefront/ClubGarden";
import { TierCelebration } from "../storefront/TierCelebration";
import {
  CELEBRATE_AFTER_BLOOM,
  CELEBRATE_AFTER_STILL,
  celebrated,
  celebrationDue,
  readMemory,
  readTierUp,
  type CelebrationMemory,
} from "../storefront/celebration";
import type { GardenTier } from "../storefront/garden";
import { VoucherList, VoucherSheet } from "../storefront/GoalVouchers";
import { ClubSettings } from "../storefront/ClubSettings";
import { AnimatedChevron, ClubSkeleton, Collapsible, FilterRail, HistoryDayGroup, OfferCard, PopOnChange, RewardArt, RewardTag, tabular } from "../storefront/ClubParts";
import { freshVoucherIds, goalVoucher, voucherCredit, voucherValue } from "../storefront/vouchers";
import {
  clubLevel,
  clubRewards,
  goalClaimAction,
  offerBadge,
  rewardFilters,
  rewardProgress,
  rewardStages,
  stockLine,
  validRecipient,
  type RewardFilter,
} from "../storefront/club";
import {
  goalProgress,
  historyDays,
  pointsHistory,
  programmeDate,
  programmeDay,
  type PointsFilter,
} from "../storefront/pointsHistory";
type Claim = Programme["claims"][number];
/** Opened from a tier push (or its web link): the club on «أهدافي», celebrating `celebrate` unless this phone already did. */
export type ClubFocus = { tab: "goals"; celebrate?: number; at: number };
/** When the garden is shown but its bloom never reports (it could not draw), the popup still comes. */
const CELEBRATE_FALLBACK = 6000;
/** Without a garden (hidden in her preferences) the popup follows the switch to «أهدافي» after a breath. */
const CELEBRATE_WITHOUT_GARDEN = 600;
const sameMemory = (a: CelebrationMemory | null | undefined, b: CelebrationMemory | null | undefined) =>
  (a?.tier ?? null) === (b?.tier ?? null) && (a?.crossing ?? null) === (b?.crossing ?? null);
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
  reversed: "المعكوسة", released:"تحرير الحجز", adjusted: "تعديلات الإدارة",
};
const rewardOptions = (Object.keys(rewardFilters) as RewardFilter[]).map((id) => [id, rewardFilters[id]] as const);
const pointOptions = (Object.keys(pointFilters) as PointsFilter[]).map((id) => [id, pointFilters[id]] as const);
function ClubTabs({ value, onChange }: { value: keyof typeof tabs; onChange: (value: keyof typeof tabs) => void }) {
  const c = usePalette();
  const tick = useFeedback();
  const tabSize = Math.min(14, Math.round(13 * useTextScale()));
  const corners = useCorners();
  const [width, setWidth] = useState(0);
  const position = useSharedValue(0);
  const ids = Object.keys(tabs) as (keyof typeof tabs)[];
  const index = ids.indexOf(value);
  useEffect(() => { position.set(withTiming(index * width / ids.length, { duration: 150, easing: Easing.bezier(0.77, 0, 0.175, 1), reduceMotion: ReduceMotion.System })); }, [index, width, position, ids.length]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: -position.value }] }));
  return <View accessibilityRole="tablist" onLayout={(event) => setWidth(Math.max(0, event.nativeEvent.layout.width - space.sm))}
    style={{ flexDirection: "row-reverse", padding: space.xs, borderRadius: corners.md, backgroundColor: c.surfaceAlt, position: "relative" }}>
    {width > 0 && <Animated.View pointerEvents="none" style={[{ position: "absolute", top: space.xs, bottom: space.xs, right: space.xs,
      width: width / ids.length, borderRadius: corners.sm, backgroundColor: c.brand }, indicator]} />}
    {ids.map((id) => <Pressable key={id} accessibilityRole="tab" accessibilityLabel={tabs[id]} accessibilityState={{ selected: value === id }} aria-selected={value === id}
      onPress={() => { if (id !== value) tick(); onChange(id); }} style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", paddingHorizontal: space.xs, paddingVertical: space.sm, opacity: pressed ? 0.7 : 1 })}>
      {/* Four peers share the width: the label is capped at 14 so «استبدالاتي» never breaks mid-word at 360 dp and large text. */}
      <Txt kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ textAlign: "center", fontFamily: "ArabicBold", fontSize: tabSize, lineHeight: Math.round(tabSize * 1.6), color: value === id ? c.onBrand : c.inkSoft }}>{tabs[id]}</Txt>
    </Pressable>)}
  </View>;
}
function ClubEmpty({ filtered, reset, goals }: { filtered: boolean; reset: () => void; goals: () => void }) {
  const c = usePalette();
  return <StatePanel tone="gold" icon={<Gift size={28} color={c.goldInk} strokeWidth={1.6} />}
    title={filtered ? "لا مكافآت تطابق بحثك" : "مكافآتكِ القادمة تبدأ هنا"}
    body={filtered ? "غيّري كلمة البحث أو أعيدي عرض جميع الأقسام." : "تظهر هنا الجوائز التي تتيحها الإدارة. تابعي إنجازكِ وأهدافكِ في هذه الأثناء."}
    action={<Button small variant="secondary" title={filtered ? "مسح البحث والفلاتر" : "اكتشفي أهدافكِ"} onPress={filtered ? reset : goals} />} />;
}
function Progress({ value, label, track, fill: fillColor, height = 8 }: { value: number; label: string; track?: string; fill?: string; height?: number }) {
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
        height,
        borderRadius: height / 2,
        overflow: "hidden",
        backgroundColor: track ?? c.line,
      }}
    >
      <Animated.View
        style={[
          {
            height,
            backgroundColor: fillColor ?? c.brand,
            alignSelf: "flex-end",
            borderRadius: height / 2,
          },
          fill,
        ]}
      />
    </View>
  );
}
/** The balance placeholder on the dark hero band (the kit skeleton tinted for dark surfaces). */
function SkeletonBar() {
  const c = usePalette();
  return <View style={{ opacity: 0.22, marginVertical: 4 }}><SkeletonBlock width={96} height={36} radius={radius.sm} style={{ backgroundColor: c.heroMuted }} /></View>;
}
export function ProgrammeScreen({
  owner,
  hidden,
  name = "",
  onChange,
  onNewOrder,
  focus,
  covered = false,
}: {
  owner: string;
  hidden: boolean;
  name?: string;
  onChange?: () => void;
  /** Starts a new order (the garden's growing plant offers it). */
  onNewOrder?: () => void;
  /** «أهدافي» to open on: from a tier push she opened (with its celebration if still owed) or from «رتبتي». A new `at`
   * re-applies it (the club already open). */
  focus?: ClubFocus;
  /** The notifications panel is over the club: a celebration waits until it closes. */
  covered?: boolean;
}) {
  const c = usePalette(),
    s = useStyles(),
    // Gold on the dark hero band: the light gold tone in every theme (night's goldSoft is dark).
    heroAccent = useThemeName() === "night" ? c.gold : c.goldSoft,
    // From about 1.2× text, label/value rows stack so figures keep a whole line.
    largeText = useTextScale() * useWindowDimensions().fontScale >= 1.2,
    notify = useNotify();
  const [data, setData] = useState<Programme | null>(),
    [tab, setTab] = useState<keyof typeof tabs>(() => (focus ? "goals" : "store")),
    [filter, setFilter] = useState<RewardFilter>("all"),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false);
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
  // Voucher ids she had seen before this visit (device-local): null before her first visit, undefined while loading.
  const [seenVouchers, setSeenVouchers] = useState<string[] | null>(),
    [arrived, setArrived] = useState<ReadonlySet<string>>(() => new Set());
  // The level celebration: what this phone last celebrated (undefined while it loads), the moment the owed tier's flower
  // opened in the garden, and the window itself (kept while it leaves).
  const [memory, setMemory] = useState<CelebrationMemory | null>(),
    [bloomed, setBloomed] = useState<number | null>(null),
    [party, setParty] = useState<{ tier: GardenTier; open: boolean } | null>(null);
  const reduced = useReducedMotion();
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null),
    place = useRef({ y: 0, view: 0, section: -1, card: -1, cardHeight: 0, want: false }),
    stored = useRef<CelebrationMemory | null | undefined>(undefined);
  const running = useRef(false),
    mounted = useRef(true),
    generation = useRef(0),
    focusAt = useRef(focus?.at),
    key = "claim." + owner,
    seenKey = "club.vouchers.seen." + owner,
    celebrateKey = "club.celebrated." + owner,
    hasClub = data?.club_schema === 1,
    level = data ? clubLevel(data) : null,
    target = data?.target;
  // The living rank (level points over the rolling window, never the balance), in the hero and the level card.
  const rank = useMemo(() => (hasClub ? rankOf(data) : null), [data, hasClub]);
  const gardenProgress = target?.available_now
      ? rewardProgress(data!.available, target)
      : (level?.progress ?? 0);
  // Derived during render (no effect + state): filtered offers, favourites, history by day and new vouchers.
  const offers = useMemo(() => (data ? clubRewards(data, filter, search) : []), [data, filter, search]),
    favourites = useMemo(() => new Set(data?.favourites ?? []), [data?.favourites]),
    days = useMemo(() => (data ? historyDays(pointsHistory(data, now).filter((r) => historyFilter === "all" || r.kind === historyFilter), now) : []),
      [data, now, historyFilter]),
    goalsWithVoucher = useMemo(() => new Set((data?.vouchers ?? []).map((v) => v.goal_id)), [data?.vouchers]),
    fresh = useMemo(() => (seenVouchers === undefined ? new Set<string>() : freshVoucherIds(data?.vouchers, seenVouchers, now)),
      [data?.vouchers, seenVouchers, now]);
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
    // Independent reads in parallel; the seen-voucher list is a convenience and never fails the load.
    void Promise.all([loadProgramme(), vault.get<Pending>(key), vault.get<string[]>(seenKey).catch(() => null)])
      .then(([next, saved, seen]) => {
        if (mounted.current && request === generation.current) {
          setData(next);
          setPending(saved ?? undefined);
          setSeenVouchers(Array.isArray(seen) ? seen : null);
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
  }, [key, seenKey]);
  // The celebration memory is read on its own: a refresh (a push opened while the club loads) never discards it.
  useEffect(() => {
    let live = true;
    void vault.get<unknown>(celebrateKey).then(readMemory, () => null).then((value) => {
      if (!live) return;
      stored.current = value;
      setMemory(value);
    });
    return () => { live = false; };
  }, [celebrateKey]);
  useEffect(() => {
    if (memory === undefined || sameMemory(memory, stored.current)) return;
    stored.current = memory;
    if (memory) void vault.set(celebrateKey, memory).catch(() => {});
  }, [memory, celebrateKey]);
  // A push opened: «أهدافي» at once, and the newest programme when the club was already open (a first load reads it).
  const [focusSeen, setFocusSeen] = useState(focus?.at);
  if (focus && focus.at !== focusSeen) {
    setFocusSeen(focus.at);
    setTab("goals");
  }
  useEffect(() => {
    if (!focus || focusAt.current === focus.at) return;
    focusAt.current = focus.at;
    void refresh();
    // Only a new opening re-applies the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.at]);
  // Once per tier up (celebration.ts), derived during render: the tier owed now (none while its window is up), and where
  // nothing is owed, the memory to keep (a first visit, a fall back, a crossing adopted), stored by the effect above.
  const requested = focus?.celebrate ?? null;
  const decision = useMemo(() => (data && hasClub && memory !== undefined
    ? celebrationDue({ tiers: data.tiers, levelPoints: data.level_points ?? 0, tierUp: readTierUp(data.tier_up), memory, now, requested })
    : null), [data, hasClub, memory, now, requested]);
  if (decision && !decision.due && !party && decision.memory && !sameMemory(decision.memory, memory)) setMemory(decision.memory);
  const owed = party ? null : decision?.due ?? null, owedId = owed?.id ?? null;
  // A tier owed switches to «أهدافي». Leaving «أهدافي» forgets the bloom: coming back replays it before the window.
  const [seen, setSeen] = useState<{ owed: number | null; tab: string }>({ owed: null, tab });
  if (seen.owed !== owedId || seen.tab !== tab) {
    setSeen({ owed: owedId, tab });
    if (owedId != null && seen.owed !== owedId) setTab("goals");
    if (bloomed != null && (seen.owed !== owedId || tab !== "goals")) setBloomed(null);
  }
  const gardenShown = tab === "goals" && hasClub && !!data?.tiers?.length && data?.preferences?.garden !== "hide";
  useEffect(() => {
    if (!owed || tab !== "goals" || covered) return;
    const wait = bloomed === owed.id ? (reduced ? CELEBRATE_AFTER_STILL : CELEBRATE_AFTER_BLOOM)
      : gardenShown ? CELEBRATE_FALLBACK : CELEBRATE_WITHOUT_GARDEN;
    const timer = setTimeout(() => { if (mounted.current) setParty({ tier: owed, open: true }); }, wait);
    return () => clearTimeout(timer);
  }, [owed, tab, covered, bloomed, gardenShown, reduced]);
  const onCelebrate = useCallback((tier: GardenTier) => setBloomed(tier.id), []);
  // The level card (and its garden) scrolls into view when a celebration starts below the fold; never past its top.
  const revealGarden = useCallback(() => {
    const p = place.current;
    if (!p.want || p.section < 0 || p.card < 0 || !p.view) return;
    p.want = false;
    const top = p.section + p.card, bottom = top + p.cardHeight;
    let y = p.y;
    if (bottom > y + p.view - space.md) y = bottom - p.view + space.md;
    if (top < y + space.md) y = top - space.md;
    y = Math.max(0, y);
    if (Math.abs(y - p.y) > 1) scroller.current?.scrollTo({ y, animated: !reduced });
  }, [reduced]);
  useEffect(() => {
    if (owedId == null) return;
    place.current.want = true;
    revealGarden();
  }, [owedId, revealGarden]);
  useEffect(() => { if (tab !== "goals") place.current.card = -1; }, [tab]);
  function shown(tier: GardenTier) {
    notify(true);
    setMemory(celebrated(tier, readTierUp(data?.tier_up), memory ?? null));
  }
  // Once «أهدافي» shows the vouchers, remember them as seen for the next visit. «جديدة» stays for this visit.
  const voucherIds = data?.vouchers?.map((v) => v.id).join(",");
  useEffect(() => {
    if (tab !== "goals" || voucherIds === undefined || seenVouchers === undefined) return;
    // A union with what was already seen: a shorter list (an empty answer, a voucher removed) never un-sees one.
    const seen = [...new Set([...(seenVouchers ?? []), ...(voucherIds ? voucherIds.split(",") : [])])].slice(-500);
    void vault.set(seenKey, seen).catch(() => {});
  }, [tab, voucherIds, seenVouchers, seenKey]);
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
        notify(true);
      }
    } catch (e) {
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(key).catch(() => {});
        if (mounted.current) setPending(undefined);
      }
      // The sheet stays open with the recipient draft and the message beside the action; the button retries.
      if (mounted.current) { setError((e as Error).message); notify(false); }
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
      notify(true);
      toast.show({ title: "أُضيفت قيمة القسيمة إلى رصيدك", message: hidden ? used.code : `${formatMoney(amount)} · ${used.code}`, meaning: "done" });
    } catch (e) {
      definitive = e instanceof ServerError && e.definitive;
      if (mounted.current) { setVoucherError((e as Error).message); notify(false); }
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
  // Stable callbacks for the memoised cards and rows: they read the latest handlers through a ref updated after render.
  const handlers = useRef({ review, preference, favourites, claims: data?.claims ?? [] });
  useEffect(() => { handlers.current = { review, preference, favourites, claims: data?.claims ?? [] }; });
  const onReview = useCallback((r: Reward) => handlers.current.review(r), []),
    onFavourite = useCallback((r: Reward) => {
      void handlers.current.preference("favourite", r.id, String(!handlers.current.favourites.has(r.id)));
    }, []),
    onClaim = useCallback((id: string) => setSelected(handlers.current.claims.find((x) => x.id === id)), []),
    onUseVoucher = useCallback((v: GoalVoucher) => { setVoucherError(""); setVoucher(v); }, []),
    onArrived = useCallback((id: string) => setArrived((prev) => (prev.has(id) ? prev : new Set(prev).add(id))), []);
  const firstLoad = data === undefined;
  const affordable = tab === "store" && filter === "available";
  return (
    // Nothing plays unseen under the notifications panel. A tier up upgrades the level card while its plant blooms,
    // before the celebration opens, so the card never names the tier she has left.
    <RankStage account={owner} place="club" active={!covered} rank={rank} trusted={!!rank} loading={firstLoad && loading} failed={firstLoad && !loading && !!error}
      retry={() => void refresh()} onGoals={() => setTab("goals")}>
    <RankScrollView
      ref={scroller}
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={64}
      onScroll={(e) => { place.current.y = e.nativeEvent.contentOffset.y; }}
      onLayout={(e) => { place.current.view = e.nativeEvent.layout.height; revealGarden(); }}
      refreshControl={
        <RefreshControl
          refreshing={loading && !firstLoad}
          onRefresh={() => void refresh()}
          tintColor={c.brand}
        />
      }
    >
      {/* Compact hero: the balance as a pump counter, the tier and its progress, what is reserved or expected, one action. */}
      <LinearGradient colors={[c.heroFrom, c.heroTo]} style={s.hero}>
        <View style={[s.row, { alignItems: "center", flexWrap: "nowrap", zIndex: 2 }]}>
          <PopOnChange value={data?.available ?? -1} style={s.heroTile}>
            <Star color={heroAccent} fill={data && data.available > 0 ? heroAccent : "none"} size={24} strokeWidth={1.7} aria-hidden />
          </PopOnChange>
          {/* The one live summary of the screen: the balance is announced as a sentence, never a bare number. */}
          <View style={s.flex} accessibilityLiveRegion="polite">
            <Txt kind="caption" tone="onHero">رصيدكِ المتاح</Txt>
            <View style={[s.row, { alignItems: "flex-end", flexWrap: "nowrap", gap: space.xs }]}>
              {data ? <PumpCounter value={data.available} currency={false} color={c.onHero} size={32} accessibilityLabel={`رصيدك ${pointsCount(data.available)} متاحة`} />
                : firstLoad && loading ? <View accessible accessibilityLabel="جارٍ تحميل رصيد النقاط"><SkeletonBar /></View> : <Txt kind="title" tone="onHero">—</Txt>}
              {!!data && <Txt kind="small" tone="onHero" aria-hidden importantForAccessibility="no" style={{ paddingBottom: 6 }}>{pointsUnit(data.available)}</Txt>}
            </View>
          </View>
          {!!rank && (
            <View style={s.rankSlot}>
              <RankBadge rank={rank} tone="hero" slot="hero" priority={1} style={{ alignSelf: "center" }} testID="rank-badge-hero" />
            </View>
          )}
        </View>
        {/* Spendable points only: achievement (tier) progress lives in the goals tab, so 130 never reads as needing 860. */}
        {!!data && (
          <View style={[s.row, { alignItems: "center", justifyContent: "space-between" }]}>
            {hasClub && <View style={s.heroMetrics}>
              <Txt kind="caption" tone="onHero" style={tabular}>محجوزة {formatQty(data.reserved ?? 0)}</Txt>
              <Txt kind="caption" tone="onHero" style={tabular}>متوقعة {formatQty(data.expected ?? 0)}</Txt>
            </View>}
            {data.rewards.length > 0 && (
              // A toggle for the «برصيدي الآن» filter: on, the store shows what her balance covers; off, everything.
              <Pressable accessibilityRole="button" accessibilityState={{ selected: affordable }} aria-pressed={affordable} hitSlop={4}
                onPress={() => { setTab("store"); setSearch(""); setFilter(affordable ? "all" : "available"); }}
                style={({ pressed }) => [s.heroAction, affordable && { backgroundColor: heroAccent }, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
                <Gift size={16} color={c.heroFrom} strokeWidth={2} aria-hidden />
                <Txt kind="small" style={{ fontFamily: "ArabicBold", color: c.heroFrom }}>{affordable ? "كل المكافآت" : "برصيدي الآن"}</Txt>
              </Pressable>
            )}
          </View>
        )}
      </LinearGradient>
      {firstLoad && loading && <ClubSkeleton />}
      {firstLoad && !loading && !!error && (
        <StatePanel tone="problem" icon={<CloudOff size={28} color={c.danger} strokeWidth={1.6} />} title="تعذّر تحميل نادي NatureCare"
          body={`${error} تحقّقي من الاتصال ثم أعيدي المحاولة.`}
          action={<Button small title="إعادة المحاولة" onPress={() => void refresh()} />} />
      )}
      {!firstLoad && !!error && (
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
      {data === null && (
        <StatePanel icon={<Star size={28} color={c.brand} strokeWidth={1.6} />} title="برنامج النقاط غير مفعّل"
          body="حين تفعّل الإدارة نادي NatureCare تظهر هنا نقاطكِ ومكافآتكِ وأهدافكِ."
          action={<Button small variant="secondary" title="تحقّقي مجدداً" loading={loading} onPress={() => void refresh()} />} />
      )}
      {!!data?.debt && (
        <Banner
          tone="warning"
          message={`يُسوّى عجز ${pointsCount(data.debt)} من اكتسابك القادم.`}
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
            {pointsCount(data.expiring)} تنتهي خلال 30 يوماً
          </Txt>
          {!!data.next_expiry && (
            <Txt kind="caption" tone="soft">
              أقرب انتهاء {programmeDay(data.next_expiry, now)}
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
            onLayout={(e) => { place.current.section = e.nativeEvent.layout.y; revealGarden(); }}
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
                          : `باقي لكِ ${pointsCount(target.points - data.available)}`}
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
                {/* With nothing in the catalogue, search and filters have nothing to act on: the empty panel alone. */}
                {data.rewards.length > 0 && <>
                  {/* Search opens on demand (the store is short): the rewards keep the first screen. */}
                  {(searchOpen || !!search) && (
                    <Field
                      icon={Search}
                      label="ابحثي عن مكافأة"
                      hideLabel
                      autoFocus={searchOpen && !search}
                      value={search}
                      onChangeText={setSearch}
                      placeholder="ابحثي عن منتج، حقيبة، رصيد…"
                    />
                  )}
                  <View style={[s.row, { flexWrap: "nowrap", alignItems: "center", gap: space.xs }]}>
                    <Pressable accessibilityRole="button" accessibilityLabel={searchOpen || search ? "إغلاق البحث" : "ابحثي عن مكافأة"}
                      accessibilityState={{ expanded: searchOpen || !!search }} aria-expanded={searchOpen || !!search}
                      onPress={() => { if (searchOpen || search) { setSearch(""); setSearchOpen(false); } else setSearchOpen(true); }}
                      style={({ pressed }) => [s.searchToggle, { backgroundColor: pressed ? c.surfaceAlt : c.surface }]}>
                      {searchOpen || search ? <X size={20} color={c.brand} aria-hidden /> : <Search size={20} color={c.brand} aria-hidden />}
                    </Pressable>
                    <View style={s.flex}><FilterRail options={rewardOptions} value={filter} onChange={setFilter} /></View>
                  </View>
                </>}
                {!offers.length && (
                  <ClubEmpty filtered={!!search.trim() || filter !== "all"}
                    reset={() => { setSearch(""); setFilter("all"); }} goals={() => setTab("goals")} />
                )}
                <View style={s.list}>
                  {offers.map((r) => (
                    <OfferCard key={r.id} reward={r} available={data.available} favourite={favourites.has(r.id)} club={hasClub}
                      busy={busy} onReview={onReview} onFavourite={onFavourite} />
                  ))}
                </View>
              </>
            )}
            {tab === "goals" && (
              <>
                {hasClub && (
                  <View onLayout={(e) => { place.current.card = e.nativeEvent.layout.y; place.current.cardHeight = e.nativeEvent.layout.height; revealGarden(); }}>
                  <Card>
                    <View style={s.row}>
                      {rank ? (
                        <RankBadge rank={rank} size="large" tone="surface" slot="level" priority={2} style={s.flex}
                          caption={`مستواكِ خلال آخر ${data.level_days} يوماً`} testID="rank-badge-level" />
                      ) : (
                        <>
                          <Trophy color={c.goldInk} size={26} aria-hidden />
                          <View style={s.flex}>
                            <Txt kind="caption" tone="soft">
                              مستواكِ خلال آخر {data.level_days} يوماً
                            </Txt>
                            <Txt kind="title">
                              {level?.current?.title ?? "بداية"}
                            </Txt>
                          </View>
                        </>
                      )}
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
                        ? `${pointsCount(Math.max(0, level.next.threshold - (data.level_points ?? 0)))} إنجاز للوصول إلى ${level.next.title}`
                        : "وصلتِ إلى أعلى مستوى تقدير"}
                    </Txt>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: levelDetails }} aria-expanded={levelDetails}
                      onPress={() => setLevelDetails((value) => !value)} style={({ pressed }) => ({ minHeight: touch, flexDirection: "row-reverse", gap: space.sm, alignItems: "center", opacity: pressed ? 0.7 : 1 })}>
                      <Txt kind="small" tone="brand">كيف يُحسب مستواي؟</Txt><AnimatedChevron open={levelDetails} color={c.brand} />
                    </Pressable>
                    <Collapsible open={levelDetails}><Txt kind="caption" tone="soft">يُحسب مستواكِ من صافي نقاط الإنجاز خلال آخر {data.level_days} يوماً: نقاط الطلبات المسلَّمة بعد معالجة المرتجعات، مع تعديلات الإدارة إضافةً وخصماً. الاستبدال لا يخفض مستواكِ. وتُحتسب التحديات كذلك من تاريخ التسليم بعد معالجة المرتجعات.</Txt></Collapsible>
                    {!!level?.current?.benefits && (
                      <Txt kind="small">{level.current.benefits}</Txt>
                    )}
                    {data.preferences?.garden !== "hide" && (
                      <ClubGarden
                        personalTarget={!!target?.available_now}
                        progress={gardenProgress}
                        compact={data.preferences?.garden !== "show"}
                        tiers={data.tiers}
                        levelPoints={data.level_points}
                        levelDays={data.level_days}
                        memoryKey={owner}
                        header={false}
                        onNewOrder={onNewOrder}
                        celebrate={owed}
                        onCelebrate={onCelebrate}
                      />
                    )}
                  </Card>
                  </View>
                )}
                <VoucherList data={data} now={now} hidden={hidden} busy={busy} fresh={fresh} arrived={arrived}
                  onUse={onUseVoucher} onArrived={onArrived} />
                <Txt kind="heading" accessibilityRole="header">
                  تحديات تصنع فرقاً
                </Txt>
                {!data.goals.length && (
                  <StatePanel icon={<Target size={28} color={c.brand} strokeWidth={1.6} />} title="بانتظار تحديك القادم"
                    body="تظهر هنا التحديات التي تطلقها الإدارة لحسابك أو فريقك. حتى ذلك الحين، نقاطكِ تنتظركِ في المتجر."
                    action={<Button small variant="secondary" title="تصفّحي متجر النقاط" onPress={() => setTab("store")} />} />
                )}
                {data.goals.map((g) => (
                  <Card key={g.id}>
                    <View style={s.row}>
                      <Target color={c.brand} size={24} aria-hidden />
                      <Txt kind="heading" style={s.flex}>
                        {g.title}
                      </Txt>
                    </View>
                    <Txt kind="heading" tone="brand" style={tabular}>
                      {formatQty(g.progress)} من {formatQty(g.target)}
                    </Txt>
                    <Progress
                      value={goalProgress(g.progress, g.target) / 100}
                      label={`تقدم ${g.title}`}
                    />
                    <Txt kind="small">{g.reward}</Txt>
                    {!!goalVoucher(g) && (() => {
                      const earned = goalsWithVoucher.has(g.id);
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
                      {Date.parse(g.ends_at) <= now ? `انتهت الفترة ${programmeDay(g.ends_at, now)}` : `حتى ${programmeDay(g.ends_at, now)}`}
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
                  <StatePanel tone="gold" icon={<Gift size={28} color={c.goldInk} strokeWidth={1.6} />} title="أول مكافأة بانتظاركِ"
                    body="بعد الاستبدال تظهر هنا مراحل تجهيز الجائزة وتسليمها."
                    action={<Button small variant="secondary" title="تصفّحي متجر النقاط" onPress={() => setTab("store")} />} />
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
                        {x.cost ? pointsCount(x.cost) : "جائزة تحدٍ دون خصم نقاط"} ·
                        عرض التفاصيل
                      </Txt>
                    </Card>
                  </Pressable>
                ))}
              </>
            )}
            {tab === "history" && (
              <>
                <FilterRail options={pointOptions} value={historyFilter} onChange={setHistoryFilter} />
                {!days.length && (
                  <StatePanel icon={<History size={28} color={c.brand} strokeWidth={1.6} />}
                    title={historyFilter === "all" ? "سجل نقاطكِ يبدأ مع أول طلب مسلَّم" : `لا حركات في «${pointFilters[historyFilter]}»`}
                    body={historyFilter === "all" ? "تُسجَّل هنا كل نقطة تكسبينها أو تستبدلينها أو تنتهي صلاحيتها، مع تعديلات الإدارة وسببها." : "جرّبي فئة أخرى، أو اعرضي كل الحركات."}
                    action={historyFilter === "all"
                      ? <Button small variant="secondary" title="تصفّحي متجر النقاط" onPress={() => setTab("store")} />
                      : <Button small variant="secondary" title="عرض كل الحركات" onPress={() => setHistoryFilter("all")} />} />
                )}
                {days.map((day) => <HistoryDayGroup key={day.key} day={day} onClaim={onClaim} />)}
              </>
            )}
          </Animated.View>
        </>
      )}
      {offer && (
        <Sheet
          title="مكافأتك"
          busy={busy}
          onClose={() => setOffer(undefined)}
          footer={offer.quantity <= 0 && !pending && hasClub && !goalOffer ? (
            // Sold out: the useful action is to aim for it; the unavailable state is said once, in the banner.
            <Button
              title={data?.preferences?.target_reward === offer.id ? "إزالة من هدفي" : "هذه مكافأتي القادمة"}
              loading={busy}
              onPress={() => void preference("target", data?.preferences?.target_reward === offer.id ? null : offer.id)}
            />
          ) : <Button
            title={
              pending
                ? "التحقق من الاستبدال السابق"
                : offer.quantity <= 0
                  ? "نفدت الكمية"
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
          <View style={{ opacity: offer.quantity <= 0 ? 0.5 : 1 }}><RewardArt reward={offer} featured={offerBadge(offer) === "featured" && offer.quantity > 0} /></View>
          {offer.quantity <= 0 ? <OfferTag label="نفدت" tone="attention" accessibilityLabel="نفدت الكمية" />
            : !!offerBadge(offer) && <RewardTag badge={offerBadge(offer)!} />}
          <Txt kind="title">{offer.name}</Txt>
          {/* The subtitle would repeat the status of a sold-out or limited reward; the tag and the stock line say it. */}
          {offer.quantity > 0 && offerBadge(offer) !== "limited" && !!offer.description && (
            <Txt kind="small" tone="soft">{offer.description}</Txt>
          )}
          {offer.quantity <= 0 && !pending && (
            <Banner tone="warning" animate={false} message="نفدت الكمية حالياً، فلا يمكن استبدالها الآن. اجعليها مكافأتكِ القادمة لتجديها أولاً حين تعود." />
          )}
          <Row label="النقاط المطلوبة" value={keepUnit(pointsCount(offer.points))} strong stacked={largeText} />
          {offer.quantity > 0 && <Row
            label="رصيدكِ بعد الاستبدال"
            value={keepUnit(pointsCount(Math.max(0, (data?.available ?? 0) - offer.points)))}
            stacked={largeText}
          />}
          {offerBadge(offer) === "limited" && offer.quantity > 0 && (
            <View style={[s.row, { alignItems: "center", gap: space.xs }]}>
              <Hourglass size={16} color={c.warning} strokeWidth={1.8} aria-hidden />
              <Txt kind="small" tone="warning" style={[tabular, { fontFamily: "ArabicBold" }]}>{keepUnit(stockLine(offer.quantity))}</Txt>
            </View>
          )}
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
          {/* Nothing to deliver while it is sold out: no recipient form. */}
          {hasClub && offer.kind !== "cash" && offer.quantity > 0 && (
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

          {hasClub && !goalOffer && offer.quantity > 0 && (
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
          <Row label="النقاط" value={formatQty(selected.cost)} />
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
        <VoucherSheet voucher={voucher} data={data} now={now} hidden={hidden} busy={busy} error={voucherError}
          onClose={() => setVoucher(undefined)} onConfirm={(order) => void applyVoucher(order)} />
      )}
      {settings && data && (
        <ClubSettings preferences={data.preferences} close={() => setSettings(false)}
          accept={(next) => { ++generation.current; accept(next); }} />
      )}
      {party && data?.tiers && (
        <TierCelebration tier={party.tier} tiers={data.tiers} visible={party.open && !covered}
          onShown={() => shown(party.tier)}
          onClose={() => setParty((current) => current && { ...current, open: false })}
          onHidden={() => { setParty(null); setBloomed(null); }} />
      )}
    </RankScrollView>
    </RankStage>
  );
}
const useStyles = themedStyles((c, corners) =>
  StyleSheet.create({
    page: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
    hero: { padding: space.lg, gap: space.sm, borderRadius: corners.lg },
    heroTile: { width: 44, height: 44, borderRadius: corners.md, alignItems: "center", justifyContent: "center", backgroundColor: c.heroFrom },
    rankSlot: { flexShrink: 1, maxWidth: "46%", alignItems: "center" },
    heroAction: { ...rtlRow, gap: space.sm, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", minHeight: 40,
      paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: c.onHero, borderCurve: "continuous" },
    heroMetrics: {
      ...rtlRow,
      flexWrap: "wrap",
      gap: space.lg,
    },
    row: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
    flex: { flex: 1, minWidth: 0 },
    strip: { ...rtlRow, gap: space.sm, paddingVertical: space.xs },
    section: { gap: space.md },
    list: { gap: space.sm },
    searchToggle: { width: touch, height: touch, borderRadius: radius.pill, borderWidth: 1, borderColor: c.lineStrong, alignItems: "center", justifyContent: "center" },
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
