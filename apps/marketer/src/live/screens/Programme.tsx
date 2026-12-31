// NatureCare Plus (the route keeps its old name, `programme`, and this screen its old entry, ProgrammeScreen, so every
// link to the club opens Plus). A compact membership card leads to «مكافآتي — الأهداف — استثماري» and, when available,
// the independent «إعلاناتي» tab. This file holds the data, the server actions and the
// celebration; the pieces live in ../plus: the header, the tabs, «مكافآتي» (points, «خطوتكِ الأقرب», «منذ زيارتكِ», the
// store, «مستواي» with the level and the garden, vouchers, claims, history), the introduction pages of
// «أهدافي» and «استثماري» (owner's brief 1.2: everything that works lives in «مكافآتي»), and the sheets.
// The motion map is plus/motion.ts.
//
// - Where it opens (plus/place.ts): an explicit destination (a notification, the tier push, «رتبتي», a shortcut) wins;
//   otherwise the place she last chose herself, kept per account on this phone; otherwise «مكافآتي» › the store.
// - One source, the programme (marketer_club_refresh, or marketer_programme on an older server). If it fails, the
//   membership card keeps her name, «استثماري» and the goals introduction stay, and each data section offers a retry;
//   with an earlier copy from this session the screen shows it, marked as not current, and never celebrates from it.
// - Server truth only: a redeem keeps its id until the server answers (a lost answer is checked with the same id, never
//   charged twice); vouchers, favourites and the next reward go through the existing contracts; preferences are saved
//   atomically (ClubSettings); money is masked when amounts are hidden or the wallet is locked.
import React, { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { AppState, View, ScrollView, StyleSheet, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { CloudOff, Gift, Megaphone, Star, Target, TrendingUp } from "lucide-react-native";
import { Landing, PORTAL_MOTION, RefreshControl, StatePanel, useToast } from "@naturecare/ui";
import { randomUUID } from "expo-crypto";
import Animated, { LinearTransition, ReduceMotion } from "react-native-reanimated";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { Banner, Button, Txt } from "../../design/kit";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { useNotify } from "../../design/Feedback";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import {
  claimClubGoal,
  claimClubReward,
  claimReward,
  loadProgramme,
  redeemGoalVoucher,
  saveClubPreference,
  type Goal,
  type GoalVoucher,
  type Programme,
  type Reward,
  type RewardRecipient,
} from "../programme";
import { rpc, ServerError } from "../api";
import { marketerAccount } from "../account";
import { useActivities } from "../plus/unified/useActivities";
import { MonthlyActivityEntry } from "../plus/monthly/MonthlyActivityEntry";
import { RankScrollView, RankStage } from "../rank/RankStage";
import { rankOf } from "../rank/rank";
import { vault } from "../vault";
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
import { VoucherSheet } from "../storefront/GoalVouchers";
import { ClubSettings } from "../storefront/ClubSettings";
import { ClubSkeleton } from "../storefront/ClubParts";
import { WebRefreshBar } from "../storefront/WebRefresh";
import { freshVoucherIds } from "../storefront/vouchers";
import { clubLevel, clubRewards, rewardProgress, type RewardFilter } from "../storefront/club";
import { historyDays, pointsHistory, type PointsFilter } from "../storefront/pointsHistory";
import { historyClockKey } from "../plus/historyClock";
import { focusPlace, openingPlace, plusPlaceKey, readPlace, type PlusFocus, type PlusPlace, type PlusTab, type RewardsSection } from "../plus/place";
import { PlusHeader } from "../plus/PlusHeader";
import { plusClosed, plusOpened, plusSettled, plusShown, setCardAway, useCoversScene } from "../plus/ambience/screen";
import { screenSettled } from "../plus/ambience/plan";
import { PlusTabs, type TabItem } from "../plus/PlusTabs";
import { RewardsTab } from "../plus/RewardsTab";
import { useWheelState } from "../plus/rewardWheel";
import type { RewardsLayout } from "../storefront/preferences";
import { LevelSection } from "../plus/LevelSection";
import { NearestStepCard, SinceVisitCard } from "../plus/Summary";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import { nearestStep, plusVisitKey, readVisit, sinceVisit, type NearestStep, type VisitEvent } from "../plus/summary";
import { InvestIntro } from "../plus/Intros";
import { GoalGifts, GoalPrizeFlow } from "../goals/GoalPrizeFlow";
import { giftAvailable, nextCompanyTick, otherVoucherOrder, showGoalGift, tearable, voucherAvailable, type PrizeTarget } from "../goals/companyRewards";
import { CompanyGoals } from "../goals/CompanyGoals";
import { GoalsHome, forgetGoalsBrowse } from "../goals/GoalsHome";
import { MyGoals } from "../goals/MyGoals";
import { webUnpin } from "../web/unpinLayer";
import { TeamChallenges } from "../goals/TeamChallenges";
import { SupervisorChallenges } from "../goals/SupervisorChallenges";
import { SupportInbox } from "../goals/SupportInbox";
import { InvestTab } from "../invest/Hub";
import type { InvestRoute } from "../invest/routes";
import { useInvestOpen } from "../invest/session";
import { Sheet } from "../storefront/controls";
import { PLUS_MOTION } from "../plus/motion";
import { VEIL } from "../plus/portal/PortalFlight";
import { useAdsAvailability } from "../ads/Presentation";

type Claim = Programme["claims"][number];
// Keep one animation definition across data arrivals. Only a new top-level tab enters.
const tabArrival = {
  animationName: { from: { opacity: 0.88 }, to: { opacity: 1 } },
  animationDuration: PLUS_MOTION.content, animationTimingFunction: "ease-out",
} as const;
/** Plus arriving from the floating portal: the membership card, the tabs and the content rise into place one after the
 * other (50 ms apart, 200 ms each, 10 dp) as the portal's surface melts away over them. They mount under the surface,
 * so they wait a moment of its melt (40 ms): they rise in sight, not under it. */
const portalArrival = (step: number) => ({ from: { y: 10 }, ms: 200, delay: VEIL.rise + step * PORTAL_MOTION.stagger } as const);
/** The card grows when a seasonal scene with a title arrives (or shrinks when it ends): the card's frame, the tabs and the
 * content glide to their new places instead of jumping (none of this under reduced motion). */
const glide = LinearTransition.duration(220).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
/** The screen's own push (Shell's screenTransition, 190 ms) has ended: the card's scene may start. */
const ARRIVED_MS = 220;
/** The place each account chose in this app session (the process), so a return visit knows it at once. */
const sessionPlaces = new Map<string, PlusPlace>();
/** The programme Plus last read for each account in this app session: a return visit shows it at once (marked as not
 * current) while it reads again, instead of a skeleton. In memory only, never stored. */
const sessionCopies = new Map<string, Programme | null>();
/** Logout: the account's place and copy leave with it (the device copy of the place is removed by App). */
export const forgetPlusPlace = (owner: string) => { sessionPlaces.delete(owner); sessionCopies.delete(owner); forgetGoalsBrowse(owner); };

/** Where a link opens Plus: a section of «مكافآتي» («مستواي» for a tier push, celebrating `celebrate` unless this phone
 * already did, or for «رتبتي»; a reward request, a voucher, the history), or one of the two introduction tabs. A new `at` re-applies it while Plus is open. */
const DrawRoom=React.lazy(()=>import("../plus/unified/DrawRoom"));
export type ClubFocus = PlusFocus;
/** When the garden is shown but its bloom never reports (it could not draw), the popup still comes. */
const CELEBRATE_FALLBACK = 6000;
/** Without a garden (hidden in her preferences) the popup follows the switch to «مستواي» after a breath. */
const CELEBRATE_WITHOUT_GARDEN = 600;
const sameMemory = (a: CelebrationMemory | null | undefined, b: CelebrationMemory | null | undefined) =>
  (a?.tier ?? null) === (b?.tier ?? null) && (a?.crossing ?? null) === (b?.crossing ?? null);
type Pending = { id: string; reward: string; cost: number; recipient?: RewardRecipient; goal?: string };

const TABS: readonly TabItem<PlusTab>[] = [
  { key: "rewards", label: "مكافآتي", icon: Gift },
  { key: "goals", label: "الأهداف", caption:"أهدافي", icon: Target },
  { key: "invest", label: "استثماري", icon: TrendingUp, hint: "قسم قيد الإعداد" },
];
/** Once the server has opened the section for this account, the tab is no longer announced as under preparation. */
const OPEN_TABS: readonly TabItem<PlusTab>[] = TABS.map((item) => (item.key === "invest" ? { ...item, hint: "محفظة استثماراتي ومشاركاتكِ" } : item));
const ADS_TAB: TabItem<PlusTab | "ads"> = { key: "ads", label: "إعلاناتي", icon: Megaphone, testID: "plus-nav-ads" };

export function ProgrammeScreen({
  owner,
  revised,
  supervisor = false,
  walletLock,
  requireVerification,
  hidden,
  name = "",
  onChange,
  onNewOrder,
  onOpenOrder,
  focus,
  covered = false,
  cached,
  arrival,
  portal,
  onInvest,
  onAds,
  assistant,
  onStudio,
  onMonthly,
  onWallet,
  rewardsLayout = "cards",
  onRewardsLayout,
}: {
  owner: string;
  /** The club lane (Shell): the card's scene is asked again when a sync moves it. */
  revised?: number;
  /** Only the active team supervisor manages challenges. A marketer holding a team deputy post remains a member. */
  supervisor?: boolean;
  walletLock?: boolean;
  requireVerification?: boolean;
  onMonthly?: () => void;
  hidden: boolean;
  name?: string;
  onChange?: () => void;
  /** Starts a new order (the garden's growing plant offers it). */
  onNewOrder?: () => void;
  /** Opens one of her orders («خطوتكِ الأقرب» in «أهدافي»). */
  onOpenOrder?: (orderId: string) => void;
  /** Where to open (a notification, the tier push, «رتبتي», a shortcut). A new `at` re-applies it while Plus is open. */
  focus?: ClubFocus;
  /** The notifications panel is over Plus: a celebration waits until it closes, and the rank plays nothing. */
  covered?: boolean;
  /** The programme as last read in this session (the account overview): shown, marked as not current, if Plus cannot
   * read it now. Never celebrated from. */
  cached?: Programme | null;
  /** Opened from the floating portal (with motion): the content arrives in turn under the portal's surface. */
  arrival?: "portal";
  /** The floating logo's memory on this phone, for its two choices in «تفضيلات NatureCare Plus». */
  portal?: ComponentProps<typeof ClubSettings>["portal"];
  /** Opens a screen of the investment section from the «استثماري» tab. Without it the tab stays the introduction. */
  onInvest?: (route: InvestRoute) => void;
  assistant?: ()=>void;
  onStudio?: () => void;
  onAds?: () => void;
  /** Opens the real financial balance through the shell's existing wallet protection. */
  onWallet?: () => void;
  /** How the store shows its rewards («بطاقات» by default), one choice per account kept by the shell with «تفضيلات العرض».
   * null: not read from this phone yet (the store waits, so a saved «قائمة» never flashes the cards first). */
  rewardsLayout?: RewardsLayout | null;
  onRewardsLayout?: (next: RewardsLayout) => void;
}) {
  const c = usePalette(),
    s = useStyles(),
    // From about 1.2× text, label/value rows stack so figures keep a whole line.
    largeText = useTextScale() * useWindowDimensions().fontScale >= 1.2,
    notify = useNotify();
  // What the server returned (undefined before its first answer), and whether a read has failed in this visit.
  const [fetched, setFetched] = useState<Programme | null>(),
    // The copy this session already read, taken once at mount.
    [seed] = useState(() => (sessionCopies.has(owner) ? sessionCopies.get(owner) : undefined)),
    [filter, setFilter] = useState<RewardFilter>("all"),
    [search, setSearch] = useState(""),
    [searchOpen, setSearchOpen] = useState(false),
    // The reward she is browsing in the store, kept by id across the two views, the sections and the reward sheet. A new
    // filter or search starts its results from the first reward.
    [rewardFocus, setRewardFocus] = useState<string>();
  const [historyFilter, setHistoryFilter] = useState<PointsFilter>("all"),
    [offer, setOffer] = useState<Reward>(),
    [goalOffer, setGoalOffer] = useState<string>(),
    [selected, setSelected] = useState<Claim>(),
    [pending, setPending] = useState<Pending>(),
    [retryId, setRetryId] = useState<string>(),
    [prize, setPrize] = useState<PrizeTarget>(),
    [voucher, setVoucher] = useState<GoalVoucher>(),
    [voucherError, setVoucherError] = useState("");
  // The recipient form and claim details are downloaded only when opened on the web.
  const [rewardSheets, setRewardSheets] = useState<typeof import("../plus/Sheets")>();
  const [sheetsLoadError, setSheetsLoadError] = useState(false);
  const loadRewardSheets = useCallback(() => {
    void import("../plus/Sheets").then(setRewardSheets, () => setSheetsLoadError(true));
  }, []);
  const needsRewardSheets = !!offer || !!selected;
  useEffect(() => {
    if (needsRewardSheets && !rewardSheets) loadRewardSheets();
  }, [needsRewardSheets, rewardSheets, loadRewardSheets]);
  const RewardSheet = rewardSheets?.RewardSheet, ClaimSheet = rewardSheets?.ClaimSheet;
  const dismissSheetsPlaceholder = () => { setOffer(undefined); setSelected(undefined); return true; };
  const toast = useToast();
  const [recipient, setRecipient] = useState<RewardRecipient>({ name, phone: "", address: "" }),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    // Which server action is running, so only its own button shows the spinner (choosing a target never looks like spending).
    [acting, setActing] = useState<"redeem" | "preference" | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [settings, setSettings] = useState(false),
    [now, setNow] = useState(() => Date.now());
  // Where she is: the destination asked for, or (once read) the place she last chose on this phone. `decided`: she, a link
  // or a celebration chose the tab before the remembered place was read, which then must not take her back.
  // The place she chose earlier in this app session is known at once (no wait on the device read on a return visit).
  // Only an explicit level tap opts into the interactive garden on Android. Keep this out of
  // sessionPlaces and the vault: a notification or automatic tier-up must never restore a WebView.
  const [nav, setNav] = useState<{ place: PlusPlace; decided: boolean; ready: boolean; gardenChosen?: boolean }>(() => {
    const known = sessionPlaces.get(owner) ?? null;
    return { place: openingPlace(focus, known), decided: !!focus, ready: !!focus || !!known };
  });
  const [sectionTurn, setSectionTurn] = useState(0);
  const investOpen = useInvestOpen(owner);
  const adsAvailable = useAdsAvailability(owner, !!onAds, sectionTurn);
  const regularTabs = investOpen && onInvest ? OPEN_TABS : TABS;
  const tabs: TabItem<PlusTab | "ads" | "ask">[] = [
    ...regularTabs.slice(0,2),
    ...(assistant ? [{key:"ask" as const, label:supervisor?"اسألي وردة":"اسألي زهرة",flower:true,testID:"nature-ai-open"}]:[]),
    ...regularTabs.slice(2),...(adsAvailable?[ADS_TAB]:[])
  ];
  const place = nav.place, placeReady = nav.ready, tab = place.tab;
  // Shown: the server's answer, or after a failed read the copy from earlier in this session (marked as not current).
  // Shown: the server's answer; until it comes (or when the read fails) the copy already read in this session, marked as
  // not current (the rank stays at rest, nothing is celebrated or marked seen from it). The skeleton only without a copy.
  const data = fetched !== undefined ? fetched : seed !== undefined ? seed : cached !== undefined ? cached : undefined;
  const stale = fetched === undefined && data !== undefined;
  // Voucher ids she had seen before this visit (device-local): null before her first visit, undefined while loading.
  const [seenVouchers, setSeenVouchers] = useState<string[] | null>(),
    [arrived, setArrived] = useState<ReadonlySet<string>>(() => new Set());
  // The level celebration: what this phone last celebrated (undefined while it loads), the moment the owed tier's flower
  // opened in the garden, and the window itself (kept while it leaves).
  const [memory, setMemory] = useState<CelebrationMemory | null>(),
    [bloomed, setBloomed] = useState<number | null>(null),
    [party, setParty] = useState<{ tier: GardenTier; open: boolean } | null>(null);
  // The system setting, read again from the browser on the web export (Reanimated's hook may miss it there).
  const reduced = useReducedMotionSetting();
  // The portal's arrival plays for the first moment only (what mounts later, a tab or a section, has its own fade), and
  // the first tab's own fade gives way to it.
  const [byPortal] = useState(arrival === "portal");
  const [arriving, setArriving] = useState(byPortal);
  useEffect(() => {
    if (!arriving) return;
    const timer = setTimeout(() => setArriving(false), 700);
    return () => clearTimeout(timer);
  }, [arriving]);
  const [firstTab] = useState(nav.place.tab);
  const [tabChanged, setTabChanged] = useState(false);
  if (!tabChanged && nav.place.tab !== firstTab) setTabChanged(true);
  const enter = (step: number) => ({ ...portalArrival(step), play: arriving });
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null),
    layout = useRef({ y: 0, view: 0, tabs: -1, section: -1, sections: -1, card: -1, cardHeight: 0, want: false }),
    stored = useRef<CelebrationMemory | null | undefined>(undefined);
  // The card's seasonal scene: it starts once this screen has arrived and its programme is current, empty or failed, and
  // holds while the card has scrolled away (published to the scene only: crossing 150 points re-renders nothing here).
  const [sceneToken] = useState(plusOpened);
  const [pushed, setPushed] = useState(false);
  useEffect(() => {
    plusShown(sceneToken);
    const timer = setTimeout(() => setPushed(true), reduced ? 0 : ARRIVED_MS);
    return () => { clearTimeout(timer); plusClosed(sceneToken); };
  }, [sceneToken]); // eslint-disable-line react-hooks/exhaustive-deps -- once per screen
  const sceneReady = screenSettled(byPortal ? !arriving : pushed, { fetched: fetched !== undefined, failed: !loading && !!error });
  useEffect(() => { if (sceneReady) plusSettled(sceneToken); }, [sceneReady, sceneToken]);
  // A window over Plus that is not one of its own sheets: «تفضيلات NatureCare Plus».
  useCoversScene((settings || !!prize) && !!data);
  const running = useRef(false),
    mounted = useRef(true),
    generation = useRef(0),
    focusAt = useRef(focus?.at),
    key = "claim." + owner,
    seenKey = "club.vouchers.seen." + owner,
    celebrateKey = "club.celebrated." + owner,
    placeKey = plusPlaceKey(owner),
    hasClub = data?.club_schema === 1,
    target = data?.target;
  // The living rank (level points over the rolling window, never the balance), in the membership card and the level card.
  const rank = useMemo(() => (hasClub ? rankOf(data) : null), [data, hasClub]);
  // Start only once she reaches rewards. Keep these subscriptions for this Plus visit
  // (Shell keys it by owner). Changing tabs must not abort and restart the same reads.
  // Refreshes, server revisions, foreground events and campaign boundaries still apply.
  const visitingRewards = tab === "rewards" && placeReady;
  const [visitedRewards, setVisitedRewards] = useState(visitingRewards);
  if (visitingRewards && !visitedRewards) setVisitedRewards(true);
  const watchRewards = visitingRewards || visitedRewards;
  const rewardWheel = useWheelState(watchRewards && hasClub, owner, revised, sectionTurn);
  const activities = useActivities(owner, watchRewards, revised, sectionTurn);
  const {launch}=activities;
  const notified=useRef<number|null>(null);
  useEffect(()=>{
    if(focus?.tab==="rewards"&&focus.event&&notified.current!==focus.at){
      notified.current=focus.at;launch(focus.event);
    }
  },[focus,launch]);
  useCoversScene(!!activities.room);
  const gardenProgress = target?.available_now ? rewardProgress(data!.available, target) : data ? clubLevel(data).progress : 0;
  // The history's own clock (the Damascus day and the expiries passed), not the minute tick: between its steps the days
  // keep their identity and the memoised day groups do not render again every minute while she reads.
  const historyKey = historyClockKey(data, now);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const historyNow = useMemo(() => now, [historyKey]);
  // Derived during render (no effect + state): filtered offers, favourites, history by day and new vouchers.
  const offers = useMemo(() => (data ? clubRewards(data, filter, search) : []), [data, filter, search]),
    favourites = useMemo(() => new Set(data?.favourites ?? []), [data?.favourites]),
    days = useMemo(() => (data ? historyDays(pointsHistory(data, historyNow).filter((r) => historyFilter === "all" || r.kind === historyFilter), historyNow) : []),
      [data, historyNow, historyFilter]),
    fresh = useMemo(() => (seenVouchers === undefined ? new Set<string>() : freshVoucherIds(data?.vouchers, seenVouchers, now)),
      [data?.vouchers, seenVouchers, now]);
  // A new filter, search or refresh keeps the reward she was on when it is still among the results; otherwise the
  // gallery starts from the first result.
  const shownFocus = rewardFocus && offers.some((r) => r.id === rewardFocus) ? rewardFocus : undefined;
  /** Before the results change, hold on to the reward on screen now (the first one when she has not moved), so a reward
   *  she left two filters ago never comes back in its place. */
  const keepShown = () => setRewardFocus(shownFocus ?? offers[0]?.id);

  // ---- where she is ----
  /** A place chosen for her (a link, a celebration, a redeem): shown, never remembered. */
  const go = useCallback((tab: PlusTab, section?: RewardsSection) => {
    setNav((n) => ({
      ...n, decided: true, gardenChosen: tab === "rewards" && section === "level",
      place: n.place.tab === tab && (!section || n.place.section === section) ? n.place : { tab, section: section ?? n.place.section },
    }));
  }, []);
  /** A place she chose herself (a tab or a section tapped): shown and remembered for this account on this phone. */
  const choose = useCallback((tab: PlusTab, section?: RewardsSection) => {
    const next = { tab, section: section ?? place.section };
    setNav((n) => ({ ...n, decided: true, gardenChosen: tab === "rewards" && section === "level", place: next }));
    sessionPlaces.set(owner, next);
    void vault.set(placeKey, next).catch(() => {});
  }, [placeKey, owner, place.section]);
  useEffect(() => {
    let live = true;
    void vault.get<unknown>(placeKey).then(readPlace, () => null).then((saved) => {
      if (!live) return;
      // A destination (or a tap) already decided the tab; the remembered section still serves «مكافآتي» later.
      setNav((n) => ({ ...n, ready: true, place: !saved ? n.place : !n.decided ? saved : n.place.tab === "rewards" ? n.place : { ...n.place, section: saved.section } }));
    });
    return () => { live = false; };
  }, [placeKey]);
  // Her last visit (this phone, this account): «منذ زيارتكِ» lists what happened after it; this visit is kept for the next.
  const [lastVisit, setLastVisit] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const visitKey = plusVisitKey(owner);
    void vault.get<unknown>(visitKey).then((raw) => readVisit(raw), () => null).then((previous) => {
      if (live) setLastVisit(previous);
    });
    return () => { live = false; };
  }, [owner]);
  // A link opened while Plus is open: its place at once (derived state), the newest programme in an effect below.
  const [focusSeen, setFocusSeen] = useState(focus?.at);
  const [wantClaim, setWantClaim] = useState<number | null>(focus?.tab === "rewards" ? focus.claimNo ?? null : null);
  if (focus && focus.at !== focusSeen) {
    setFocusSeen(focus.at);
    setNav((n) => ({ place: focusPlace(focus, n.place), decided: true, ready: true }));
    setWantClaim(focus.tab === "rewards" ? focus.claimNo ?? null : null);
  }
  // A notice about one reward request opens its journey once it is in her list.
  if (wantClaim != null && data) {
    setWantClaim(null);
    const found = data.claims.find((x) => x.request_no === wantClaim);
    if (found) setSelected(found);
  }
  // A new tab starts at its top, a new section of «مكافآتي» at its own row: when she had scrolled past them, the page
  // comes back to them (never mid-way down an unrelated list).
  const shownTab = useRef(tab);
  useEffect(() => {
    const l = layout.current;
    const sectionOnly = shownTab.current === tab;
    shownTab.current = tab;
    const top = sectionOnly && l.sections >= 0 && l.section >= 0 ? l.section + l.sections : 0;
    if (top >= 0 && l.y > top) scroller.current?.scrollTo({ y: Math.max(0, top - space.sm), animated: false });
  }, [tab, place.section]);

  // ---- data ----
  /** Every answer of the server: shown, and kept as this session's copy for the next visit. */
  function setData(next: Programme | null) {
    sessionCopies.set(owner, next);
    setFetched(next);
  }
  function accept(next: Programme) {
    if (mounted.current) {
      setData(next);
      onChange?.();
    }
  }
  /** A failed read: the message; the copy from earlier in this session (if any) stays shown, marked as not current. */
  // «أهدافي» and «تحديات فريقي» read their own part of the server; a refresh of the screen refreshes them too.
  const [goalsTick, setGoalsTick] = useState(0);
  function fallBack(message: string) {
    setError(message);
  }
  async function refresh() {
    if (running.current) return;
    setGoalsTick((n) => n + 1);
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const next = await loadProgramme();
      if (mounted.current && request === generation.current) setData(next);
    } catch (e) {
      if (mounted.current && request === generation.current) fallBack((e as Error).message);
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
        if (mounted.current && request === generation.current) {
          fallBack(e.message);
          // The unconfirmed redeem and the seen vouchers are on this phone: read them even when the server is not there.
          void vault.get<Pending>(key).then((saved) => { if (mounted.current) setPending(saved ?? undefined); }, () => {});
          void vault.get<string[]>(seenKey).then((seen) => { if (mounted.current) setSeenVouchers(Array.isArray(seen) ? seen : null); }, () => {
            if (mounted.current) setSeenVouchers(null);
          });
        }
      })
      .finally(() => {
        if (mounted.current && request === generation.current) setLoading(false);
      });
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") setNow(Date.now()); });
    return () => {
      mounted.current = false;
      subscription.remove();
    };
    // The account's keys only: a new account is a new screen (Shell keys Plus by owner).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, seenKey]);
  // Advance display time only. Neither boundary changes nor the foreground listener poll the server.
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, nextCompanyTick(data, now) - Date.now()));
    return () => clearTimeout(timer);
  }, [data, now]);
  // The recipient's phone starts as her own account's number, like her name (she can change both); never over what she typed.
  useEffect(() => {
    let live = true;
    void marketerAccount().then((account) => {
      const phone = (account?.phone ?? "").replace(/[\s()-]/g, "");
      if (live && /^\+?[0-9]{8,15}$/.test(phone)) setRecipient((r) => (r.phone ? r : { ...r, phone }));
    }, () => {});
    return () => { live = false; };
  }, []);
  // The celebration memory is read on its own: a refresh (a push opened while Plus loads) never discards it.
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
  useEffect(() => {
    if (!focus || focusAt.current === focus.at) return;
    focusAt.current = focus.at;
    void refresh();
    // Only a new opening re-applies the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.at]);

  // ---- the level celebration (#140) ----
  // Once per tier up (celebration.ts), derived during render: the tier owed now (none while its window is up, none from a
  // copy that is not current), and where nothing is owed, the memory to keep (a first visit, a fall back, a crossing
  // adopted), stored by the effect above.
  const requested = focus?.tab === "rewards" ? focus.celebrate ?? null : null;
  const decision = useMemo(() => (data && hasClub && !stale && memory !== undefined
    ? celebrationDue({ tiers: data.tiers, levelPoints: data.level_points ?? 0, tierUp: readTierUp(data.tier_up), memory, now, requested })
    : null), [data, hasClub, stale, memory, now, requested]);
  if (decision && !decision.due && !party && decision.memory && !sameMemory(decision.memory, memory)) setMemory(decision.memory);
  // A tier owed stays owed until its popup has been shown (celebrated() writes the memory): a render without a decision
  // (the notification centre over Plus, a copy that is not current yet) never drops it, never lets the remembered place
  // take over, and the header keeps the old tier (RankStage holds it).
  const [sticky, setSticky] = useState<GardenTier | null>(null);
  const due = decision?.due ?? null;
  // A tap while the plant is still blooming does not queue a WebView under the departing popup.
  if (party && nav.gardenChosen) setNav((n) => ({ ...n, gardenChosen: false }));
  if (party && sticky) setSticky(null);
  else if (!party && due && sticky?.id !== due.id) setSticky(due);
  else if (!party && sticky && decision && !due && !stale && !covered) setSticky(null);
  const owed = party ? null : due ?? sticky, owedId = owed?.id ?? null;
  // A copy that is not current yet may already show a tier still to celebrate: it opens «أهدافي» at once (never the
  // remembered tab first), and the celebration itself waits for the server's answer.
  const ahead = useMemo(() => (!owed && !party && stale && data && hasClub && memory !== undefined
    ? celebrationDue({ tiers: data.tiers, levelPoints: data.level_points ?? 0, tierUp: readTierUp(data.tier_up), memory, now, requested }).due
    : null), [owed, party, stale, data, hasClub, memory, now, requested]);
  const leadId = owedId ?? ahead?.id ?? null;
  // The membership card shows the tier last celebrated until the popup for the new one opens (the level card plays the
  // upgrade first, as the garden blooms).
  const headerRank = useMemo(() => {
    const before = leadId != null && memory ? data?.tiers?.find((t) => t.id === memory.tier) : undefined;
    return before && data ? rankOf({ ...data, level_points: before.threshold }) : rank;
  }, [leadId, memory, data, rank]);
  // A tier owed switches to «مكافآتي» › «مستواي». Leaving it forgets the bloom: coming back replays it before the window.
  const levelShown = tab === "rewards" && place.section === "level";
  // A direct rank link opens the level card, which can start below the fold on
  // a narrow screen. Reserve this visit's entrance for its large badge even
  // if the header lays out first while the account and card are loading.
  const levelEntry = levelShown && focus?.tab === "rewards" && focus.section === "level" ? focus.at : null;
  const [seen, setSeen] = useState<{ owed: number | null; level: boolean }>({ owed: null, level: levelShown });
  if (seen.owed !== leadId || seen.level !== levelShown) {
    setSeen({ owed: leadId, level: levelShown });
    if (leadId != null && seen.owed !== leadId) setNav((n) => ({ ...n, decided: true, gardenChosen: false, place: { tab: "rewards", section: "level" } }));
    if (bloomed != null && (seen.owed !== leadId || !levelShown)) setBloomed(null);
  }
  const gardenShown = levelShown && hasClub && !!data?.tiers?.length && data?.preferences?.garden !== "hide";
  useEffect(() => {
    if (!owed || !levelShown || covered) return;
    const wait = bloomed === owed.id ? (reduced ? CELEBRATE_AFTER_STILL : CELEBRATE_AFTER_BLOOM)
      : gardenShown ? CELEBRATE_FALLBACK : CELEBRATE_WITHOUT_GARDEN;
    const timer = setTimeout(() => { if (mounted.current) setParty({ tier: owed, open: true }); }, wait);
    return () => clearTimeout(timer);
  }, [owed, levelShown, covered, bloomed, gardenShown, reduced]);
  const onCelebrate = useCallback((tier: GardenTier) => setBloomed(tier.id), []);
  // The level card (and its garden) scrolls into view when a celebration starts below the fold; never past its top.
  const revealGarden = useCallback(() => {
    const p = layout.current;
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
    if (owedId == null && levelEntry == null) return;
    layout.current.want = true;
    revealGarden();
  }, [owedId, levelEntry, revealGarden]);
  useEffect(() => { if (!levelShown) layout.current.card = -1; }, [levelShown]);
  function shown(tier: GardenTier) {
    notify(true);
    setMemory(celebrated(tier, readTierUp(data?.tier_up), memory ?? null));
  }
  // Once the vouchers are on screen («أهدافي», or «مكافآتي» › «قسائمي»), remember them as seen for the next visit.
  // «جديدة» stays for this visit.
  const voucherIds = data?.vouchers?.map((v) => v.id).join(",");
  const vouchersShown = tab === "rewards" && place.section === "vouchers";
  useEffect(() => {
    if (!vouchersShown || stale || voucherIds === undefined || seenVouchers === undefined) return;
    // A union with what was already seen: a shorter list (an empty answer, a voucher removed) never un-sees one.
    const seen = [...new Set([...(seenVouchers ?? []), ...(voucherIds ? voucherIds.split(",") : [])])].slice(-500);
    void vault.set(seenKey, seen).catch(() => {});
  }, [vouchersShown, stale, voucherIds, seenVouchers, seenKey]);

  // ---- server actions ----
  async function preference(action: string, reward: string | null = null, value: string | null = null) {
    if (running.current) return;
    running.current = true;
    ++generation.current;
    setBusy(true);
    setActing("preference");
    setError("");
    // A tap in the gallery or the list (a heart) has no sheet: its failure is said where she is, not in the page banner.
    const inSheet = !!offer;
    try {
      accept(await saveClubPreference(action, reward, value));
    } catch (e) {
      if (mounted.current) {
        notify(false);
        if (inSheet) setError((e as Error).message);
        else toast.show({ title: "تعذّر حفظ اختياركِ", message: (e as Error).message, meaning: "problem" });
      }
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy(false);
        setActing(null);
        setLoading(false);
      }
    }
  }
  async function redeem() {
    if (running.current || (!offer && !pending)) return;
    if (!pending && !goalOffer && offer?.eligible === false) {
      setError("هذه الجائزة غير متاحة لحسابكِ حالياً.");
      return;
    }
    const goal = goalOffer ? data?.goals.find((g) => g.id === goalOffer) : undefined;
    if (!pending && goalOffer && (!giftAvailable(goal, Date.now()) || goal?.prize?.id !== offer?.id)) {
      setOffer(undefined);
      setGoalOffer(undefined);
      setError("تغيّر استحقاق جائزة التحدي أو انتهت مهلة المطالبة. حدّثي أهدافكِ لمراجعتها.");
      return;
    }
    running.current = true;
    ++generation.current;
    setBusy(true);
    setActing("redeem");
    setError("");
    // The id is kept on the phone before the request leaves: a lost answer is checked with the same id, never charged twice.
    const claim = pending ?? {
      id: randomUUID(),
      reward: offer!.id,
      cost: offer!.points,
      goal: goalOffer,
      recipient: { ...recipient, expected_revision: offer!.revision, expected_voucher:offer!.kind==="voucher"?{kind:offer!.voucher_kind,value:offer!.voucher_value,terms:offer!.voucher_terms}:undefined, expected_cash: offer!.cash, expected_terms: offer!.terms ?? "", expected_delivery: offer!.delivery_method ?? "" },
    };
    const verify = pending && retryId !== claim.id;
    try {
      let next: Programme;
      if (verify) {
        // A status check never creates a redemption. History is bounded, so a
        // missing receipt is not a refusal and the original key must survive.
        const result = await rpc<Programme>("marketer_programme");
        if (!result) throw Error("تعذّر التحقق من طلب الاستبدال الآن.");
        if (!result.claims.some((entry) => entry.id === claim.id)) {
          if (mounted.current) {
            setRetryId(claim.id);
            setError("لم يظهر إيصال الاستبدال بعد. يمكنكِ تأكيد إرسال الطلب نفسه بالبيانات المحفوظة.");
          }
          return;
        }
        next = result;
      } else {
        setRetryId(undefined);
        await vault.set(key, claim);
        if (mounted.current) setPending(claim);
        next = claim.goal
          ? await claimClubGoal(claim.id, claim.goal, claim.recipient ?? recipient)
          : hasClub
            ? await claimClubReward(claim.id, claim.reward, claim.cost, claim.recipient ?? recipient)
            : await claimReward(claim.id, claim.reward, claim.cost);
      }
      await vault.remove(key).catch(() => {});
      if (mounted.current) {
        accept(next);
        setPending(undefined);
        setOffer(undefined);
        setGoalOffer(undefined);
        // A claim already filed from another device returns that existing request.
        const claimId = (claim.goal && next.goals.find((g) => g.id === claim.goal)?.claim_id) || claim.id;
        setSelected(next.claims.find((x) => x.id === claimId));
        go("rewards", "claims");
        setNotice(claim.goal ? "تابعي حالة طلب الجائزة في «جوائز الأهداف»."
          : verify ? "عثرنا على طلبكِ السابق. تابعي حالته من استبدالاتي." : "سُجّل الاستبدال بنجاح. تابعي رحلة جائزتكِ من استبدالاتي.");
        notify(true);
      }
    } catch (e) {
      if (!verify && e instanceof ServerError && e.definitive) {
        await vault.remove(key).catch(() => {});
        if (mounted.current) setPending(undefined);
        // The last place may have gone while she entered her address. Only close
        // a rejected gift form when a fresh read confirms it is no longer actionable.
        if (claim.goal && mounted.current) {
          const checked = await rpc<Programme>("marketer_programme").catch(() => null);
          if (!mounted.current) return;
          const current = checked?.goals.find((g) => g.id === claim.goal);
          if (checked && (!giftAvailable(current, Date.now()) || current?.prize?.id !== claim.reward)) {
            setData(checked);
            setOffer(undefined);
            setGoalOffer(undefined);
            notify(false);
            toast.show({ title: "تعذّر طلب الهدية", message: e.message, meaning: "problem" });
            return;
          }
        }
      }
      // The sheet stays open with the recipient draft and the message beside the action; the button retries.
      if (mounted.current) { setError((e as Error).message); notify(false); }
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy(false);
        setActing(null);
        setLoading(false);
      }
    }
  }
  // One owner-scoped lock shared with every other programme mutation. A missing reply
  // triggers a read, never a second spend. Only that voucher or gift's receipt counts.
  async function writeGoalPrize(
    run: () => Promise<Programme>,
    confirm: (next: Programme) => boolean,
    mismatch?: (next: Programme) => string | undefined,
  ): Promise<Programme | false> {
    if (running.current || !mounted.current) return false;
    if (!data || stale || loading) throw Error("حدّثي قسائمكِ للتحقّق من حالتها قبل المتابعة.");
    running.current = true;
    ++generation.current;
    setBusy(true);
    try {
      let next: Programme;
      try {
        next = await run();
      } catch (e) {
        const checked = await rpc<Programme>("marketer_programme").catch(() => null);
        if (!checked) throw Error("لم نتمكّن من تأكيد النتيجة. راجعي قسائمكِ قبل المحاولة مجدداً.");
        if (!confirm(checked)) { if (mounted.current) setData(checked); throw e; }
        next = checked;
      }
      if (!mounted.current) return false;
      if (!next || !confirm(next)) {
        // Another device can spend a voucher on a different order. Show its current
        // status immediately, without announcing a credit for this attempt.
        if (next) setData(next);
        throw Error((next && mismatch?.(next)) || "لم نتأكّد من نتيجة العملية. حدّثي قسائمكِ وراجعي حالتها.");
      }
      accept(next);
      return next;
    } finally {
      running.current = false;
      if (mounted.current) { setBusy(false); setLoading(false); }
    }
  }
  async function applyVoucher(order: string | null) {
    if (running.current || !voucher) return;
    if (!voucherAvailable(data?.vouchers?.find((v) => v.id === voucher.id), Date.now())) {
      setVoucherError("هذه القسيمة لم تعد متاحة للاستخدام.");
      return;
    }
    const used = voucher;
    setVoucherError("");
    try {
      const confirmed = await writeGoalPrize(
        () => redeemGoalVoucher(used.id, order),
        (next) => !!next.vouchers?.some((v) => v.id === used.id && v.state === "used" && (v.order_id ?? null) === order),
        (next) => otherVoucherOrder(next, used.id, order) ? "استُخدمت هذه القسيمة لطلب آخر. لم تُضف قيمة جديدة للطلب المحدّد." : undefined,
      );
      if (!confirmed || !mounted.current) return;
      const credit = confirmed.vouchers?.find((v) => v.id === used.id)?.amount;
      const amount = credit != null && Number.isFinite(Number(credit)) ? Number(credit) : undefined;
      setVoucher(undefined);
      notify(true);
      toast.show({ title: "أُضيفت قيمة القسيمة إلى رصيدك", message: hidden || amount === undefined ? used.code : `${formatMoney(amount)} · ${used.code}`, meaning: "done" });
    } catch (e) {
      if (mounted.current) { setVoucherError((e as Error).message); notify(false); }
    }
  }
  const review = (r: Reward) => {
    setError("");
    setGoalOffer(undefined);
    setOffer(r);
  };
  const requestGift = (g: Goal) => {
    setPrize(undefined);
    setGoalOffer(g.id);
    setOffer({ ...g.prize!, points: 0 });
    setError("");
  };
  const claimGoal = (g: Goal) => {
    const goal = data?.goals.find((candidate) => candidate.id === g.id);
    if (!goal?.prize || pending || busy || !giftAvailable(goal, Date.now())) return;
    if (goal.prize_received_at === undefined) requestGift(goal);
    else setPrize({ goalId: goal.id, rewardId: goal.prize.id, received: !!goal.prize_received_at });
  };
  const showVoucherSheet = useCallback((v: GoalVoucher) => { setPrize(undefined); setVoucherError(""); setVoucher(v); }, []);
  const visibleGifts = data?.goals.filter((g) => showGoalGift(g, now)) ?? [];
  // Stable callbacks for the memoised cards and rows: they read the latest handlers through a ref updated after render.
  const handlers = useRef({ review, preference, favourites, claims: data?.claims ?? [] });
  useEffect(() => { handlers.current = { review, preference, favourites, claims: data?.claims ?? [] }; });
  const onReview = useCallback((r: Reward) => handlers.current.review(r), []),
    onFavourite = useCallback((r: Reward) => {
      void handlers.current.preference("favourite", r.id, String(!handlers.current.favourites.has(r.id)));
    }, []),
    onClaim = useCallback((id: string) => setSelected(handlers.current.claims.find((x) => x.id === id)), []),
    onUseVoucher = useCallback((v: GoalVoucher) => {
      if (!voucherAvailable(v, Date.now())) return;
      if (v.goal_id && tearable(v)) setPrize({ goalId: v.goal_id, voucherId: v.id, received: !!v.received_at });
      else showVoucherSheet(v);
    }, [showVoucherSheet]),
    onArrived = useCallback((id: string) => setArrived((prev) => (prev.has(id) ? prev : new Set(prev).add(id))), []),
    onCardLayout = useCallback((e: LayoutChangeEvent) => {
      layout.current.card = e.nativeEvent.layout.y;
      layout.current.cardHeight = e.nativeEvent.layout.height;
      revealGarden();
    }, [revealGarden]);

  // The store's two views keep her place: the visible part of the page in the tab's own coordinates (the floating bottom bar
  // covers its last ~110 dp), and a scroll that brings a part of the tab into view.
  // For the rewards store's views: the part of the page she sees, measured on the screen (the bottom bar covers its last
  // 110 dp), and a scroll of the page by an amount.
  const rewardsViewport = useCallback((done: (view: { top: number; height: number }) => void) => {
      const page = scroller.current;
      if (!page) { done({ top: 0, height: 0 }); return; }
      page.measureInWindow((_x, y, _w, height) => done({ top: y, height: Math.max(0, height - 110) }));
    }, []),
    scrollPageBy = useCallback((dy: number) => {
      scroller.current?.scrollTo({ y: Math.max(0, layout.current.y + dy), animated: !reduced });
    }, [reduced]);

  // «خطوتكِ الأقرب» and «منذ زيارتكِ», from the server's answer only (never from a copy that is not current).
  const step = useMemo(() => (stale ? null : nearestStep(data, now, hidden)), [data, stale, now, hidden]);
  const visitEvents = useMemo(() => (stale || !lastVisit ? [] : sinceVisit(data, lastVisit, now)), [data, stale, lastVisit, now]);
  // An arriving visit summary above the tabs waits for the current press to finish so it cannot move the tabs mid-tap.
  const pressHeld = usePressHeld();
  // This visit counts for the next «منذ زيارتكِ» only once she has really seen the programme (a current answer from the
  // server), so a visit that failed to load or stayed offline never swallows what happened since the one before.
  const visitKept = useRef(false);
  useEffect(() => {
    if (visitKept.current || lastVisit === undefined || !data || stale) return;
    visitKept.current = true;
    void vault.set(plusVisitKey(owner), Date.now()).catch(() => {});
  }, [data, stale, lastVisit, owner]);
  function openVisit(event: VisitEvent) {
    if (event.kind === "voucher") { choose("rewards", "vouchers"); return; }
    if (event.kind === "level") { choose("rewards", "level"); return; }
    if (event.kind === "claim") {
      const found = data?.claims.find((x) => "claim:" + x.id === event.key);
      if (found) { setSelected(found); return; }
      choose("rewards", "claims");
      return;
    }
    choose("rewards", "history");
  }
  function takeStep(next: NearestStep) {
    if (next.action.type === "section") { choose("rewards", next.action.section); return; }
    if (next.action.type === "claimGoal") {
      const goal = data?.goals.find((g) => g.id === (next.action as { goal: string }).goal);
      if (goal) claimGoal(goal);
      return;
    }
    const reward = data?.target?.id === next.action.reward ? data.target : data?.rewards.find((r) => r.id === (next.action as { reward: string }).reward);
    if (reward) review(reward);
  }
  const firstLoad = data === undefined;
  const firstFailed = firstLoad && !loading && !!error;
  const waiting = (firstLoad && loading) || !placeReady || rewardsLayout === null;
  const failedPanel = (
    // All Arabic (the Latin brand would fall back to a system face inside an Arabic line on the web).
    <StatePanel tone="problem" icon={<CloudOff size={28} color={c.danger} strokeWidth={1.6} />} title="تعذّر تحميل نقاطكِ ومكافآتكِ"
      body="تحقّقي من الاتصال ثم أعيدي المحاولة. «استثماري» وبقية الأقسام التي لا تحتاج البيانات تبقى متاحة."
      action={<Button small title="إعادة المحاولة" onPress={() => void refresh()} />} />
  );
  const offPanel = (
    <StatePanel icon={<Star size={28} color={c.brand} strokeWidth={1.6} />} title="برنامج النقاط غير مفعّل"
      body="حين تفعّل الإدارة النقاط والمكافآت لحسابك تظهر هنا نقاطكِ ومكافآتكِ وأهدافكِ."
      action={<Button small variant="secondary" title="تحقّقي مجدداً" loading={loading} onPress={() => void refresh()} />} />
  );
  return (
    // Nothing plays unseen under the notifications panel. A tier up upgrades the level card while its plant blooms,
    // before the celebration opens, so the card never names the tier she has left.
    <RankStage account={owner} place="plus" active={!covered} rank={rank} trusted={!!rank && !stale} loading={firstLoad && loading} failed={firstFailed}
      retry={() => void refresh()} onGoals={() => go("rewards", "level")}>
    <View style={{flex:1,flexDirection:"column-reverse"}}>
    {placeReady&&<Animated.View ref={webUnpin} layout={reduced ? undefined : glide}><Landing {...enter(1)}>
      <PlusTabs dock label="أقسام NatureCare Plus" items={tabs} value={tab} onChange={(next)=>{
        if(next==="ads")onAds?.();else if(next==="ask")assistant?.();else choose(next);
      }}/>
    </Landing></Animated.View>}
    <RankScrollView
      ref={scroller}
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={64}
      onScroll={(e) => { layout.current.y = e.nativeEvent.contentOffset.y; setCardAway(sceneToken, layout.current.y > 150); }}
      onLayout={(e) => { layout.current.view = e.nativeEvent.layout.height; revealGarden(); }}
      refreshControl={<RefreshControl refreshing={loading && !firstLoad} onRefresh={() => { setSectionTurn((n) => n + 1); void refresh(); }} tintColor={c.brand} />}
    >
      <WebRefreshBar refreshing={loading && !firstLoad} onRefresh={() => { setSectionTurn((n) => n + 1); void refresh(); }} />
      {tab==="rewards"&&<Animated.View layout={reduced ? undefined : glide} ref={webUnpin}><Landing {...enter(0)}>
        <PlusHeader owner={owner} revised={revised} hidden={hidden} supervisor={supervisor} name={name} rank={headerRank} data={data} loading={firstLoad && loading} failed={firstFailed}
          onPoints={() => choose("rewards", "store")} onLevel={() => choose("rewards", "level")} bench={levelEntry != null || leadId != null || !!party}
          still={!!offer || !!selected || !!voucher || !!party?.open} />
      </Landing></Animated.View>}
      {activities.loading&&<Txt kind="small" tone="soft" accessibilityLiveRegion="polite">جارٍ فتح القرعة…</Txt>}
      {!!activities.problem&&<Banner tone="warning" message={activities.problem}/>}
      {activities.room&&<React.Suspense fallback={<Txt kind="small" tone="soft">جارٍ فتح القرعة…</Txt>}>
        <DrawRoom key={activities.room.id} state={activities.room} hidden={hidden} onClose={destination=>{
           activities.dismiss();if(destination==="vouchers")choose("rewards","vouchers");
           void refresh(); onChange?.();
        }}/>
      </React.Suspense>}
      {tab !== "goals" && !firstLoad && !!error && (
        <Banner tone="warning" message={stale ? `${error} تُعرض آخر نسخة وصلت في هذه الجلسة، وقد لا تكون محدّثة.` : error}
          action={!offer ? { title: "إعادة المحاولة", onPress: () => void refresh() } : undefined} />
      )}
      {!!notice && <Banner tone="success" message={notice} />}
      {pending && !offer && (
        <Banner tone="warning" message="لم يصلنا تأكيد استبدالكِ الأخير. التحقق يسأل الخادم عن العملية نفسها بمعرّفها، ولا يخصم نقاطاً مرة ثانية."
          action={{ title: retryId === pending.id ? "تأكيد إعادة إرسال الاستبدال" : "التحقق من الاستبدال السابق", onPress: () => void redeem() }} />
      )}
      {placeReady && (
        // Async data can resize the panel several times. Do not animate its height.
        <Animated.View key={tab} ref={webUnpin}
          style={!reduced && (!byPortal || tabChanged) && tabArrival} testID={`plus-tab-${tab}`}
          onLayout={(e) => { layout.current.section = e.nativeEvent.layout.y; revealGarden(); }}><Landing {...enter(2)} play={arriving && byPortal && !tabChanged} style={s.section}>
          {/* «استثماري»: the introduction exactly as before while the server has no section or keeps it off; the wallet
              and its entries once the server opens it for this account. */}
          {tab === "invest" && (onInvest ? <InvestTab owner={owner} hidden={hidden} turn={sectionTurn} onOpen={onInvest} /> : <InvestIntro />)}
          {/* Keep the shortcuts, gallery and measured navigation mounted across point sections. */}
          {tab === "rewards" && place.section === "store" && onMonthly && ((!data && !waiting && !!activities.state?.activities?.month) || (!!activities.state && !activities.state.activities)) && <MonthlyActivityEntry onPress={onMonthly} />}
          {tab === "rewards" && (waiting ? <ClubSkeleton layout={rewardsLayout ?? "cards"} /> : firstFailed ? failedPanel : data === null ? offPanel : data && <View style={s.section} testID={`plus-section-${place.section}`}>
              <RewardsTab activities={activities} onMonthly={onMonthly} onStudio={onStudio} data={data} hasClub={hasClub} now={now} hidden={hidden} busy={busy} owner={owner}
                wheel={rewardWheel.snapshot} onWheelState={rewardWheel.update} onWheelAward={() => void refresh()}
                onWallet={onWallet}
                section={place.section} onSection={(section) => choose("rewards", section)}
                filter={filter} setFilter={(next) => { keepShown(); setFilter(next); }}
                search={search} setSearch={(next) => { keepShown(); setSearch(next); }} searchOpen={searchOpen} setSearchOpen={setSearchOpen}
                rewardsLayout={rewardsLayout ?? "cards"} onRewardsLayout={(next) => onRewardsLayout?.(next)} rewardFocus={shownFocus} onRewardFocus={setRewardFocus}
                viewport={rewardsViewport} scrollBy={scrollPageBy}
                historyFilter={historyFilter} setHistoryFilter={setHistoryFilter} offers={offers} favourites={favourites} days={days}
                goalGifts={visibleGifts.length ? <GoalGifts goals={visibleGifts} now={now} hidden={hidden} disabled={busy || !!pending || loading || stale || !!error} onClaim={claimGoal} /> : null}
                fresh={fresh} arrived={arrived} onReview={onReview} onFavourite={onFavourite} onClaim={onClaim} onUseVoucher={onUseVoucher} onArrived={onArrived}
                onLevel={() => choose("rewards", "level")} onClearTarget={() => void preference("target", null)}
                onSectionsLayout={(y) => { layout.current.sections = y; }}
                summary={<SteadyWhilePressed held={pressHeld}><SinceVisitCard events={visitEvents} onOpen={openVisit} /></SteadyWhilePressed>}
                nearest={step ? <NearestStepCard step={step} onPress={takeStep} /> : null}
                levelName={headerRank?.tier.title}
                level={<LevelSection hidden={hidden} data={data} hasClub={hasClub} rank={rank} owner={owner}
                  gardenProgress={gardenProgress} personalTarget={!!target?.available_now} owed={owed}
                  gardenChosen={!!nav.gardenChosen && leadId == null && !party}
                  onCelebrate={onCelebrate} onCardLayout={onCardLayout} onSettings={() => setSettings(true)} onNewOrder={onNewOrder}
                  onGoals={() => go("goals")} />} />
          </View>)}
          {tab === "goals" && <GoalsHome owner={owner}
            target={focus?.tab === "goals" && focus.source ? { source: focus.source, goalId: focus.goalId, at: focus.at } : undefined}
            render={(source, browse, id) => {
              const quiet = covered || !!owed || !!party || !!ahead || !!offer || !!voucher || !!settings || !!selected;
              if (source === "personal") return <>
                <MyGoals owner={owner} hidden={hidden} now={now} refreshKey={goalsTick} quiet={quiet} browse={browse}
                  leader={supervisor} seller={supervisor} onNewOrder={onNewOrder} onOpenOrder={onOpenOrder} />
                {supervisor && <SupportInbox owner={owner} refreshKey={goalsTick} />}
              </>;
              if (source === "team") return supervisor
                ? <SupervisorChallenges owner={owner} hidden={hidden} refreshKey={goalsTick} browse={browse}
                    walletLock={walletLock} requireVerification={requireVerification} onFundsChanged={onChange} />
                : <TeamChallenges owner={owner} hidden={hidden} now={now} refreshKey={goalsTick} quiet={quiet} browse={browse} />;
              return <CompanyGoals prizeOpen={!!prize || !!voucher || (!!offer && !!goalOffer)} onVoucher={onUseVoucher} data={data} now={now} hidden={hidden} stale={stale} loading={loading} error={error}
                busy={busy || !!pending} browse={browse} requested={id}
                onRetry={() => void refresh()} onClaim={claimGoal} onTrack={() => go("rewards", "claims")} onVouchers={() => go("rewards", "vouchers")} />;
            }} />}
        </Landing></Animated.View>
      )}
      {!placeReady && <ClubSkeleton layout={rewardsLayout ?? "cards"} />}
      {needsRewardSheets && !rewardSheets && <Sheet title="تفاصيل الجائزة" onClose={dismissSheetsPlaceholder} holdClose={dismissSheetsPlaceholder}>
        <StatePanel title={sheetsLoadError ? "تعذّر فتح تفاصيل الجائزة" : "جارٍ فتح تفاصيل الجائزة…"}
          body={sheetsLoadError ? "تحققي من الاتصال وأعيدي المحاولة." : undefined}
          action={sheetsLoadError ? <Button title="إعادة المحاولة" onPress={() => { setSheetsLoadError(false); loadRewardSheets(); }} /> : undefined} />
      </Sheet>}
      {offer && RewardSheet && (
        <RewardSheet offer={offer} data={data} hasClub={hasClub} pending={!!pending} retry={!!pending && retryId === pending.id} goal={!!goalOffer} busy={busy} error={error} hidden={hidden}
          redeeming={busy && acting === "redeem"} targeting={busy && acting === "preference"}
          recipient={recipient} setRecipient={setRecipient} largeText={largeText} onClose={() => setOffer(undefined)} onRedeem={() => void redeem()}
          onTarget={(reward) => void preference("target", reward)} />
      )}
      {selected && ClaimSheet && <ClaimSheet claim={selected} hidden={hidden} onClose={() => setSelected(undefined)} />}
      {prize && data && <GoalPrizeFlow target={prize} data={data} now={now} hidden={hidden} busy={busy} write={writeGoalPrize}
        onClose={() => setPrize(undefined)} onGift={requestGift} onOrder={showVoucherSheet}
        onSave={() => { setPrize(undefined); go("rewards", "vouchers"); }} />}
      {voucher && data && (
        <VoucherSheet voucher={voucher} data={data} now={now} hidden={hidden} busy={busy} error={voucherError}
          onClose={() => setVoucher(undefined)} onConfirm={(order) => void applyVoucher(order)} />
      )}
      {settings && data && (
        <ClubSettings preferences={data.preferences} close={() => setSettings(false)} portal={portal}
          accept={(next) => { ++generation.current; accept(next); }} />
      )}
      {party && data?.tiers && (
        <TierCelebration tier={party.tier} tiers={data.tiers} visible={party.open && !covered}
          onShown={() => shown(party.tier)}
          onClose={() => setParty((current) => current && { ...current, open: false })}
          onHidden={() => { setParty(null); setBloomed(null); }} />
      )}
    </RankScrollView>
    </View>
    </RankStage>
  );
}

const useStyles = themedStyles(() =>
  StyleSheet.create({
    page: { padding: space.lg, paddingTop: 6, gap: 9, paddingBottom: space.xxl },
    section: { gap: space.md },
  }),
);
