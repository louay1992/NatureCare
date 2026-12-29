// The panels of the home's hero stage (owner's brief and decisions, 8 December 2026). Every panel is drawn on one
// template of four lines inside the stage's fixed frame (HeroStage): what it is (a small mark and its name, with one
// fact on the far side), the headline or the figure, one supporting line or drawing, and one action. Lines arrive one
// after another (`StageRise`), figures draw in with their line (ring, bars, rolling counter), and a live countdown
// ticks only while its panel is in front. A panel with nothing true to say is not built (homeStage.ts).
//
// Colour, 60/30/10: the brand's deep green band carries the stage; light text and veils are the 30; each panel's accent
// (gold for money, mint for a delivery or a goal, amber for what runs out, sky for lists, rose for people, lilac for
// points) is the 10 — in its glow, its figure and its one highlighted word.
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Share, StyleSheet, View } from "react-native";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowLeft, ArrowUpLeft, ChartNoAxesColumnIncreasing, Check, Crown, Leaf, Megaphone, PartyPopper, ReceiptText,
  Repeat2, TrendingUp, Wallet, type LucideIcon,
} from "lucide-react-native";
import { Award, ClipboardList, Gift, Share2, Percent, Smartphone, Sparkles, Tag, Target, Truck } from "../../design/icons/pathGlyphs";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { withAlpha } from "@naturecare/ui";
import { StageRise, useStageEntry, type StagePanel } from "@naturecare/ui/src/HeroStage";
import { StageBars, StageRing, StageRoll } from "@naturecare/ui/src/StageFigures";
import { Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { useHomeFace } from "../home/JasmineStage";
import { JasmineIcon } from "../../design/JasmineIcon";
import { usePalette, useTextScale } from "../../design/Theme";
import type { Palette } from "../../design/palettes";
import { LiveBrandMark } from "../BrandLogo";
import type { Catalog, Order, Product, Profile } from "../model";
import type { Programme } from "../programme";
import type { WalletStatement } from "./walletRecords";
import type { OpenHome } from "../invest/types";
import type { Ambience } from "../plus/ambience/model";
import type { PlusTarget } from "../plus/place";
import { coverOf, StatusBadge } from "../parts";
import { deliveredProfit } from "./orderHistory";
import { trackingPresentation, trackingRoute, type OrderTracking } from "./orderTracking";
import { DeliveryMotion, shippingMotion } from "./DeliveryMotion";
import { rtlRow } from "./controls";
import { homeCardTitles, type HomeLayout, type PersonalCard } from "./personalHome";
import {
  arrivals, bestSeller, campaignFocus, countdown, dealFocus, firstName, goalPace, greetingOf, movingStatuses, ordersSummary,
  pickupFocus, repeatCandidate, rewardFocus, salesWeek, stageOrder, tierProgress, welcomeLine,
} from "./homeStage";
import type { HomeMotion } from "./preferences";
import type { OrderGroup } from "./homeStage";
import { daysCount, deliveredCount, ordersCount } from "../goals/model";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const HOUR = 3_600_000, DAY = 24 * HOUR;
const weekday = new Intl.DateTimeFormat("ar-SY", { timeZone: "UTC", weekday: "short" });
const longDay = new Intl.DateTimeFormat("ar-SY", { timeZone: "UTC", weekday: "long" });
const shortDate = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", day: "numeric", month: "long", numberingSystem: "latn" });

/** The accents of the stage's panels, one per subject, readable on the hero band of every theme. */
export function stageAccents(palette: Palette) {
  const hex = palette.gold.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // A theme whose accent is dark (graphite, grey) takes its light hero accent instead: a glow must glow.
  return { gold: light > 0.45 ? palette.gold : palette.heroAccent, mint: "#7FD3A0", amber: "#F2B860", sky: "#86C7E8", rose: "#F2A7B6", lilac: "#C7B6F4" };
}
type Accents = ReturnType<typeof stageAccents>;

const mark = (Icon: LucideIcon) => function drawMark(size: number, color: string) { return <Icon size={size} color={color} strokeWidth={0.9} />; };
const pieces = (n: number) => (n === 1 ? "قطعة واحدة" : n === 2 ? "قطعتان" : n <= 10 ? `${n} قطع` : `${n} قطعة`);
const points = (n: number) => (n === 1 ? "نقطة واحدة" : n === 2 ? "نقطتان" : n <= 10 ? `${n} نقاط` : `${n.toLocaleString("en-US")} نقطة`);

// ───────────── The template ─────────────
function useInk() {
  const color = usePalette();
  return { color, ink: color.onHero, soft: withAlpha(color.onHero, 0.74), faint: withAlpha(color.onHero, 0.5), veil: withAlpha(color.onHero, 0.1) };
}

function Frame({ children, side, testID }: { children: React.ReactNode; side?: React.ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={styles.frame}>
      <View style={styles.copy}>{children}</View>
      {side && <View style={styles.side}>{side}</View>}
    </View>
  );
}

/** Line one: the panel's small mark and name, and one fact on the far side (a countdown, a share, a place). */
function Eyebrow({ icon: Icon, label, accent, meta, metaTone }: { icon: LucideIcon; label: string; accent: string; meta?: React.ReactNode; metaTone?: string }) {
  const { soft, veil } = useInk();
  const face = useHomeFace();
  return (
    <StageRise order={0} style={styles.eyebrow}>
      {face ? <JasmineIcon name={face.icon} size={27} /> :
        <View style={[styles.chip, { backgroundColor: veil }]}><Icon size={15} color={accent} strokeWidth={2.2} /></View>}
      <Txt kind="caption" numberOfLines={1} style={[styles.eyebrowText, face ? { color: "#ffe09f", fontFamily: font.bold } : { color: soft }]}>{label}</Txt>
      {meta != null && meta !== false && (typeof meta === "string"
        ? <Txt kind="caption" numberOfLines={1} style={[styles.meta, { color: metaTone ?? soft }]}>{meta}</Txt> : meta)}
    </StageRise>
  );
}

function Headline({ children, order = 1, lines = 2, label }: { children: React.ReactNode; order?: number; lines?: number; label?: string }) {
  return (
    <StageRise order={order}>
      <Txt kind="heading" tone="onHero" accessibilityRole="header" accessibilityLabel={label} numberOfLines={lines} style={styles.headline}>{children}</Txt>
    </StageRise>
  );
}

function Support({ children, order = 2, lines = 2, tone }: { children: React.ReactNode; order?: number; lines?: number; tone?: string }) {
  const { soft } = useInk();
  return (
    <StageRise order={order}>
      <Txt kind="small" numberOfLines={lines} style={{ color: tone ?? soft, textAlign: "right" }}>{children}</Txt>
    </StageRise>
  );
}

/** Line four: the panel's one action (a light pill, the 30 on the green), and an optional quieter second. */
function Actions({ order = 3, children }: { order?: number; children: React.ReactNode }) {
  return <StageRise order={order} style={styles.actions}>{children}</StageRise>;
}

function Action({ label, onPress, icon: Icon = ArrowLeft, quiet = false, spoken, round = false }: { label: string; onPress: () => void; icon?: LucideIcon; quiet?: boolean; spoken?: string; round?: boolean }) {
  const { color, ink, veil } = useInk();
  const face = useHomeFace();
  const fore = quiet ? ink : color.heroFrom;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken ?? label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.action, round && styles.round, { backgroundColor: quiet ? veil : face ? "#f8d991" : ink }, pressed && styles.pressed]}>
      {!round && <Txt kind="small" numberOfLines={1} style={[styles.actionText, { color: fore }]}>{label}</Txt>}
      <Icon size={round ? 18 : 16} color={fore} strokeWidth={2.2} />
    </Pressable>
  );
}

/** A thin meter that fills from the right as its line arrives. */
function Meter({ value, accent, order = 2 }: { value: number; accent: string; order?: number }) {
  const entry = useStageEntry();
  const { veil } = useInk();
  const to = Math.max(0.03, Math.min(1, Number.isFinite(value) ? value : 0));
  const share = useSharedValue(entry.animate ? 0 : to);
  useEffect(() => {
    if (entry.reduced) { share.set(to); return; }
    share.set(withDelay(entry.delay(order) + 80, withTiming(to, { duration: 760, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to]);
  const look = useAnimatedStyle(() => ({ width: `${share.get() * 100}%` }));
  return (
    <View style={[styles.meter, { backgroundColor: veil }]}>
      <Animated.View style={[styles.meterFill, { backgroundColor: accent }, look]} />
    </View>
  );
}

/** A countdown that ticks each second while its panel is in front (a waiting state), «3 أيام» beyond a day. */
function Countdown({ endsAt, accent }: { endsAt: number; accent: string }) {
  const [now, setNow] = useState(Date.now);
  const left = endsAt - now;
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), left > DAY ? Math.min(left - DAY + 50, HOUR) : 1000 - (now % 1000) + 5);
    return () => clearTimeout(timer);
  }, [left, now]);
  const text = left <= 0 ? "انتهى" : countdown(endsAt, now);
  return (
    <View accessible accessibilityLabel={left <= 0 ? "انتهى الموعد" : `ينتهي بعد ${text}`} style={[styles.timer, { borderColor: withAlpha(accent, 0.5) }]}>
      <Txt kind="caption" style={{ color: accent, fontFamily: font.bold, fontVariant: ["tabular-nums"], writingDirection: left < DAY ? "ltr" : "rtl" }}>{text}</Txt>
    </View>
  );
}

function Picture({ uri, size = 92, order = 1 }: { uri?: string | null; size?: number; order?: number }) {
  const { veil } = useInk();
  if (!uri) return null;
  return (
    <StageRise order={order}>
      <View style={[styles.picture, { width: size, height: size, backgroundColor: veil }]}>
        <Image source={uri} contentFit="cover" cachePolicy="memory-disk" recyclingKey={uri} transition={0} style={StyleSheet.absoluteFill} accessible={false} />
      </View>
    </StageRise>
  );
}

function PanelRoll(props: React.ComponentProps<typeof StageRoll>) {
  const face = useHomeFace(), scale = useTextScale(), color = usePalette();
  if (!face) return <StageRoll {...props} />;
  const size = props.size ?? 28;
  const amount = props.hidden ? 4 : Math.abs(props.value).toLocaleString("en-US").length;
  const width = size <= 20 ? 90 : 245;
  const drum = face.drum && width > amount * 16 * scale + 20;
  const adjusted = Math.min(size, Math.max(12, Math.floor((width - 25) / (amount * (drum ? .94 : .69) * scale))));
  if (!props.hidden && (props.value < 0 || amount * adjusted * .68 * scale > width)) {
    return <Txt numberOfLines={1} tone="onHero" adjustsFontSizeToFit>{props.accessibilityLabel ?? formatMoney(props.value)}</Txt>;
  }
  return <StageRoll {...props} size={adjusted} drum={drum} shade={color.heroFrom} still={face.roll === "still"}
    pace={face.roll === "meter" || face.roll === "brisk" ? face.roll : "default"} />;
}

function Figure({ label, children, order = 1 }: { label: string; children: React.ReactNode; order?: number }) {
  const { soft } = useInk();
  return (
    <StageRise order={order} style={styles.figure}>
      <Txt kind="caption" numberOfLines={1} style={{ color: soft, textAlign: "right" }}>{label}</Txt>
      {children}
    </StageRise>
  );
}

// ───────────── The data and the actions a panel needs ─────────────
export type StageData = {
  now: number;
  profile: Profile;
  catalog: Catalog;
  orders: Order[];
  cartCount: number;
  layout: HomeLayout;
  hidden: boolean;
  tracking: OrderTracking[];
  trackingStale: boolean;
  wallet?: WalletStatement | null;
  programme?: Programme | null;
  invest?: OpenHome;
  ambience?: Ambience | null;
  /** Whether the screen is wide enough and the text small enough for a picture beside the copy. */
  roomy: boolean;
};
export type StageActions = {
  customize?: () => void; toggleHidden?: () => void;
  /** The Jasmine home's saved card and counter motion. */
  motion?: { value: HomeMotion; save: (next: HomeMotion) => void };
  startOrder: () => void;
  openOrder: (id: string) => void;
  goOrders: () => void;
  openWallet: () => void; openTelecom?: () => void;
  openPickups: () => void;
  openProgramme: (target: PlusTarget) => void;
  openInvest: () => void;
  openProduct: (product: Product) => void;
};
export type BuiltPanel = StagePanel & { label?: string; key: string; urgent: boolean };

/** The welcome, then her panels in her order (the urgent ones first when she keeps «الأهم أولاً» on). */
export function buildStagePanels(data: StageData, act: StageActions, accents: Accents): BuiltPanel[] {
  const { now, orders, catalog } = data;
  const welcome: BuiltPanel = {
    id: "welcome", key: "welcome", urgent: false, accent: accents.gold, glow: { x: 0.14, y: 0.2 }, mark: mark(Leaf),
    render: () => <WelcomePanel data={data} act={act} accent={accents.gold} />,
  };
  const build: Record<PersonalCard, () => BuiltPanel | null> = {
    tracking: () => {
      if (!data.tracking.length) return null;
      const live = data.tracking.some((row) => movingStatuses.includes(row.status));
      return { id: "personal:tracking", key: "tracking", urgent: live, accent: accents.mint, glow: { x: 0.18, y: 0.3 }, mark: mark(Truck),
        render: () => <TrackingPanel orders={data.orders} roomy={data.roomy} rows={data.tracking} stale={data.trackingStale} hidden={data.hidden} open={act.openOrder} accents={accents} /> };
    },
    orders: () => {
      if (!orders.length) return null;
      const summary = ordersSummary(orders);
      const follow = summary.groups.find((group) => group.key === "follow")!.count;
      return { id: "personal:orders", key: "orders", urgent: follow > 0, accent: accents.sky, glow: { x: 0.1, y: 0.75 }, mark: mark(ClipboardList),
        render: () => <OrdersPanel roomy={data.roomy} summary={summary} act={act} accent={accents.sky} warn={accents.amber} /> };
    },
    sales: () => {
      const week = salesWeek(orders, now);
      if (!week.week && !week.todayOrders && !week.prior) return null;
      return { id: "personal:sales", key: "sales", urgent: false, accent: accents.gold, glow: { x: 0.2, y: 0.85 }, mark: mark(ChartNoAxesColumnIncreasing),
        render: () => <SalesPanel week={week} hidden={data.hidden} roomy={data.roomy} accent={accents.gold} /> };
    },
    goal: () => {
      if (!data.layout.goal) return null;
      const pace = goalPace(orders, data.layout.goal, now);
      return { id: "personal:goal", key: "goal", urgent: !pace.reached && pace.daysLeft <= 5, accent: accents.mint, glow: { x: 0.2, y: 0.5 }, mark: mark(Target),
        render: () => <GoalPanel roomy={data.roomy} pace={pace} accent={accents.mint} /> };
    },
    balance: () => {
      if (!data.wallet) return null;
      const expected = orders.filter((order) => movingStatuses.includes(order.status)).reduce((total, order) => total + deliveredProfit(order), 0);
      return { id: "personal:balance", key: "balance", urgent: false, accent: accents.gold, glow: { x: 0.12, y: 0.25 }, mark: mark(Wallet),
        render: () => <BalancePanel wallet={data.wallet!} expected={expected} hidden={data.hidden} roomy={data.roomy} act={act} accent={accents.gold} /> };
    },
    points: () => {
      const programme = data.programme;
      if (!programme || (!programme.available && !(programme.tiers ?? []).length)) return null;
      const tier = tierProgress(programme);
      const expiring = tier.expiring > 0 && tier.expiresAt && Date.parse(tier.expiresAt) - now < 7 * DAY;
      return { id: "personal:points", key: "points", urgent: !!expiring, accent: accents.lilac, glow: { x: 0.16, y: 0.22 }, mark: mark(Award),
        render: () => <PointsPanel tier={tier} now={now} act={act} accent={accents.lilac} warn={accents.amber} /> };
    },
    rewards: () => {
      const focus = rewardFocus(data.programme, now);
      if (!focus) return null;
      const urgent = focus.kind === "claim" || (focus.kind !== "goal" && focus.daysLeft <= 3) || (focus.kind === "goal" && focus.share >= 0.8);
      return { id: "personal:rewards", key: "rewards", urgent, accent: accents.gold, glow: { x: 0.22, y: 0.4 }, mark: mark(Gift),
        render: () => <RewardsPanel roomy={data.roomy} focus={focus} hidden={data.hidden} act={act} accent={accents.gold} /> };
    },
    campaigns: () => {
      const focus = campaignFocus(catalog, now);
      if (!focus) return null;
      return { id: "personal:campaigns", key: "campaigns", urgent: focus.endsAt - now < DAY, accent: accents.sky, glow: { x: 0.2, y: 0.3 }, mark: mark(Megaphone),
        render: () => <CampaignPanel focus={focus} roomy={data.roomy} act={act} accent={accents.sky} /> };
    },
    deals: () => {
      const focus = dealFocus(catalog, now);
      if (!focus) return null;
      return { id: "personal:deals", key: "deals", urgent: focus.daily || (focus.endsAt != null && focus.endsAt - now < DAY), accent: accents.amber,
        glow: { x: 0.15, y: 0.2 }, mark: mark(Percent),
        render: () => <DealPanel focus={focus} roomy={data.roomy} hidden={data.hidden} act={act} accent={accents.amber} /> };
    },
    pickup: () => {
      const focus = pickupFocus(data.wallet, now);
      if (!focus) return null;
      return { id: "personal:pickup", key: "pickup", urgent: focus.state !== "pending", accent: focus.state === "rejected" ? accents.amber : accents.mint,
        glow: { x: 0.18, y: 0.3 }, mark: mark(ReceiptText),
        render: () => <PickupPanel roomy={data.roomy} focus={focus} hidden={data.hidden} open={act.openPickups} accents={accents} /> };
    },
    bestseller: () => {
      const best = bestSeller(orders, catalog, now);
      if (!best) return null;
      return { id: "personal:bestseller", key: "bestseller", urgent: false, accent: accents.gold, glow: { x: 0.2, y: 0.25 }, mark: mark(Crown),
        render: () => <BestsellerPanel best={best} roomy={data.roomy} act={act} accent={accents.gold} /> };
    },
    repeat: () => {
      const candidate = repeatCandidate(orders, now);
      if (!candidate) return null;
      return { id: "personal:repeat", key: "repeat", urgent: false, accent: accents.rose, glow: { x: 0.16, y: 0.6 }, mark: mark(Repeat2),
        render: () => <RepeatPanel candidate={candidate} act={act} accent={accents.rose} /> };
    },
    occasion: () => {
      const ambience = data.ambience;
      if (!ambience || (ambience.layer !== "occasion" && ambience.layer !== "membership") || !(ambience.greeting || ambience.title)) return null;
      return { id: "personal:occasion", key: "occasion", urgent: true, accent: accents.gold, glow: { x: 0.5, y: 0.1 }, mark: mark(PartyPopper),
        render: () => <OccasionPanel ambience={ambience} name={firstName(data.profile.name)} accent={accents.gold} /> };
    },
    invest: () => {
      if (!data.invest) return null;
      return { id: "personal:invest", key: "invest", urgent: false, accent: accents.mint, glow: { x: 0.14, y: 0.7 }, mark: mark(TrendingUp),
        render: () => <InvestPanel home={data.invest!} hidden={data.hidden} open={act.openInvest} accent={accents.mint} /> };
    },
    arrivals: () => {
      const fresh = arrivals(catalog);
      if (!fresh.length) return null;
      return { id: "personal:arrivals", key: "arrivals", urgent: false, accent: accents.sky, glow: { x: 0.2, y: 0.2 }, mark: mark(Sparkles),
        render: () => <ArrivalsPanel products={fresh} act={act} accent={accents.sky} /> };
    },
  };
  const personal = data.layout.cards.map((card) => build[card]?.()).filter((panel): panel is BuiltPanel => !!panel);
  return [welcome, ...stageOrder(personal, data.layout.smart)];
}

// ───────────── The panels ─────────────
function WelcomePanel({ data, act, accent }: { data: StageData; act: StageActions; accent: string }) {
  const moving = data.orders.filter((order) => movingStatuses.includes(order.status)).length;
  const today = salesWeek(data.orders, data.now).todayOrders;
  const name = firstName(data.profile.name);
  const cover = data.catalog.products.map(coverOf).find(Boolean);
  return (
    <Frame side={data.roomy ? <StageRise order={1}><WelcomeArt cover={cover} accent={accent} /></StageRise> : undefined}>
      <Eyebrow icon={Leaf} label={data.profile.team || "NatureCare"} accent={accent} meta={greetingOf(data.now)} metaTone={accent} />
      <Headline>أهلاً {name || "بكِ"}</Headline>
      <Support>{welcomeLine({ moving, cartCount: data.cartCount, todayOrders: today })}</Support>
      <Actions>
        <Action label={data.cartCount ? `أكملي السلة (${data.cartCount})` : "استكشفي المنتجات"} onPress={act.startOrder} />
      </Actions>
    </Frame>
  );
}

function WelcomeArt({ cover, accent }: { cover?: string | null; accent: string }) {
  return (
    <View style={styles.art}>
      <View style={[styles.halo, { borderColor: withAlpha(accent, 0.28), backgroundColor: withAlpha(accent, 0.1) }]} />
      {cover ? <View style={styles.artPicture}><Image source={cover} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} accessible={false} /></View>
        : <LiveBrandMark size={64} animated={false} />}
    </View>
  );
}

// Use the same delivery animation as the standard theme with the matching enamel vehicle.
const JasmineTruck: LucideIcon = React.forwardRef<unknown, React.ComponentProps<LucideIcon>>(function JasmineTruck() {
  return <JasmineIcon name="truck" size={62} />;
});
function TrackingPanel({ rows, stale, hidden, open, accents, roomy, orders }: { orders: Order[]; roomy: boolean; rows: OrderTracking[]; stale: boolean; hidden: boolean; open: (id: string) => void; accents: Accents }) {
  const { soft, faint, veil, color } = useInk();
  const [at, setAt] = useState(0);
  const row = rows[at % rows.length];
  const stage = row.shipping_stage, motion = stage ? shippingMotion(stage) : null;
  const face = useHomeFace();
  const source = face && orders.find(order => order.id === row.id || order.order_no === row.order_no);
  const vehicle = face && (motion?.status ?? row.status) === "in_delivery" ? JasmineTruck : motion?.icon;
  const state = trackingPresentation(row), route = trackingRoute(row.status, stage, row.attempt_result);
  const calm = stage === "return_received" || stage === "reassigned";
  const ink = row.status === "cancelled" && !calm ? accents.rose : state.exception || calm || row.status === "returned" ? accents.amber : accents.mint;
  return (
    <Frame testID="order-tracking-card" side={<StageRise order={1}><DeliveryMotion status={motion?.status ?? row.status} icon={vehicle} ink={ink} size={56} /></StageRise>}>
      <Eyebrow icon={Truck} label="متابعة التوصيل" accent={ink}
        meta={rows.length > 1 ? <Pressable accessibilityRole="button" accessibilityLabel={`الطلب ${at % rows.length + 1} من ${rows.length}، عرض الطلب التالي`}
          onPress={() => setAt((n) => n + 1)} hitSlop={8} style={({ pressed }) => [styles.pager, { backgroundColor: pressed ? withAlpha(color.onHero, 0.2) : veil }]}>
          <Txt kind="caption" style={{ color: soft }}>الطلب {at % rows.length + 1} من {rows.length}</Txt>
        </Pressable> : stale ? "دون اتصال" : undefined} />
      <Headline lines={roomy ? 1 : 2} label={state.title}>{source && !state.exception && !state.terminal ? source.customer_name : state.title}</Headline>
      {source && !state.exception && !state.terminal && <Support lines={1}>{state.title}{!hidden && row.profit != null ? " · متوقّع " + formatMoney(row.profit) : ""}</Support>}
      <StageRise order={2}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={`مراحل الطلب ${row.order_no}`}
          accessibilityValue={{ min: 0, max: route.stops.length - 1, now: route.current, text: route.stops[route.current].label }} style={styles.route}>
          {route.stops.map((stop, i) => (
            <React.Fragment key={stop.kind}>
              {i > 0 && <View style={[styles.routeLine, { backgroundColor: stop.complete || stop.active ? ink : veil }]} />}
              <View style={[styles.routeDot, { borderColor: stop.complete || stop.active ? ink : faint }, stop.complete && { backgroundColor: ink }]}>
                {stop.complete && <Check size={9} color={color.heroFrom} strokeWidth={3} />}
              </View>
            </React.Fragment>
          ))}
        </View>
        <View style={styles.routeText}>
          <Txt kind="caption" numberOfLines={1} style={{ color: soft, flexShrink: 0 }}>#{row.order_no} ·</Txt>
          <Txt kind="caption" numberOfLines={1} style={[styles.flex, { color: soft }]}>
            {(stage ? !state.success : state.exception && !state.success) && state.detail ? state.detail : route.stops[route.current].label}
          </Txt>
          {state.success && <Txt kind="caption" testID="tracking-profit" numberOfLines={1} style={{ color: ink, fontFamily: font.bold }}>
            {hidden ? "••••" : row.profit == null ? "بانتظار التحقق" : formatMoney(row.profit)}
          </Txt>}
        </View>
      </StageRise>
      <Actions><Action label="تفاصيل الطلب" spoken={`تفاصيل الطلب ${row.order_no}`} onPress={() => open(source?.id ?? row.id)} /></Actions>
    </Frame>
  );
}

const shortGroup: Record<OrderGroup["key"], string> = { moving: "بالطريق", follow: "متابعة", delivered: "مسلّمة", stopped: "ملغاة" };
function OrdersPanel({ summary, act, accent, warn, roomy }: { roomy: boolean; summary: ReturnType<typeof ordersSummary>; act: StageActions; accent: string; warn: string }) {
  const { soft, veil } = useInk();
  const latest = summary.latest[0];
  const face = useHomeFace();
  const shown = face ? summary.groups : summary.groups.filter((group) => group.key !== "stopped" || group.count > 0).slice(0, 3);
  return (
    <Frame>
      <Eyebrow icon={ClipboardList} label={homeCardTitles.orders} accent={accent} meta={ordersCount(summary.total)} />
      <StageRise order={1} style={styles.groups}>
        {shown.map((group) => (
          <View key={group.key} accessible accessibilityLabel={`${group.label}: ${group.count}`} style={[styles.group, { backgroundColor: veil }, face && { paddingHorizontal: 4 }]}>
            <Txt kind="heading" style={{ color: group.key === "follow" && group.count ? warn : group.key === "moving" ? accent : undefined, fontFamily: font.bold }} tone="onHero">{group.count}</Txt>
            <Txt kind="caption" numberOfLines={1} style={{ color: soft }}>{face ? (group.key === "moving" ? "جارية" : group.key === "stopped" ? "متوقفة" : shortGroup[group.key]) : roomy ? group.label : shortGroup[group.key]}</Txt>
          </View>
        ))}
      </StageRise>
      {face && <StageRise order={2} style={styles.groups}>
        {summary.latest.map(order => <Pressable key={order.id} accessibilityRole="button"
          accessibilityLabel={`فتح طلب ${order.order_no}، ${order.customer_name}`} onPress={() => act.openOrder(order.id)}
          style={({ pressed }) => [styles.group, { backgroundColor: veil, minHeight: 38, justifyContent: "center" }, pressed && styles.pressed]}>
          <Txt tone="onHero" kind="small" numberOfLines={1}>{firstName(order.customer_name)} · {order.order_no}</Txt>
        </Pressable>)}
      </StageRise>}
      {!face && latest && <StageRise order={2}>
        <Pressable accessibilityRole="button" accessibilityLabel={`فتح طلب ${latest.order_no}، ${latest.customer_name}`} onPress={() => act.openOrder(latest.id)}
          style={({ pressed }) => [styles.latest, pressed && styles.pressed]}>
          <Txt kind="small" tone="onHero" numberOfLines={1} style={styles.flex}>طلب {latest.order_no} · {latest.customer_name}</Txt>
          <StatusBadge status={latest.status} />
        </Pressable>
      </StageRise>}
      <Actions><Action label="كل طلباتي" onPress={act.goOrders} quiet /></Actions>
    </Frame>
  );
}

function SalesPanel({ week, hidden, roomy, accent }: { week: ReturnType<typeof salesWeek>; hidden: boolean; roomy: boolean; accent: string }) {
  const { ink, soft, faint } = useInk();
  const face = useHomeFace();
  const [selected, select] = useState(6);
  const day = week.days[selected];
  const bars = useMemo(() => week.days.map((item, i) => ({
    key: item.key, value: item.sales, label: i === 6 ? "اليوم" : weekday.format(new Date(item.key + "T12:00:00Z")),
    spoken: `${longDay.format(new Date(item.key + "T12:00:00Z"))}، ${deliveredCount(item.orders)}${hidden ? "" : `، ${formatMoney(item.sales)}`}`,
  })), [week.days, hidden]);
  const change = (face && hidden) || week.change == null ? null : `${week.change >= 0 ? "▲" : "▼"} ${Math.abs(week.change)}%`;
  if (face) return <Frame>
    <Eyebrow icon={ChartNoAxesColumnIncreasing} label={homeCardTitles.sales} accent={accent} meta={change} />
    <Headline lines={1}>{selected === 6 ? "اليوم" : longDay.format(new Date(day.key + "T12:00:00Z"))} · {hidden ? "••••" : formatMoney(day.sales)}</Headline>
    <Support lines={1}>مبيعات الأسبوع · {hidden ? "••••" : formatMoney(week.week)}</Support>
    <StageRise order={2}><StageBars bars={hidden ? bars.map(bar => ({ ...bar, value: 0 })) : bars} selected={selected}
      onSelect={select} color={accent} idle={withAlpha(ink, .32)} height={37} order={2} labelColor={soft} /></StageRise>
    <Actions><Action label="تفصيل الربح" onPress={() => face.show("sales")} /></Actions>
  </Frame>;
  return (
    <Frame>
      <Eyebrow icon={ChartNoAxesColumnIncreasing} label={homeCardTitles.sales} accent={accent}
        meta={change ? <Txt kind="caption" accessibilityLabel={`${week.change! >= 0 ? "أعلى" : "أقل"} من الأسبوع الماضي بنسبة ${Math.abs(week.change!)}%`}
          style={[styles.meta, { color: week.change! >= 0 ? accent : soft, writingDirection: "ltr" }]}>{change}</Txt> : undefined} />
      <StageRise order={1} style={styles.figures}>
        <Figure label="طلبات اليوم" order={1}>
          <Txt kind="heading" tone="onHero" style={styles.number}>{week.todayOrders}</Txt>
        </Figure>
        <Figure label="ربح متوقّع اليوم" order={1}>
          <PanelRoll value={Math.round(week.todayProfit)} color={accent} size={20} hidden={hidden} order={1}
            accessibilityLabel={hidden ? "ربح اليوم مخفي" : `ربح متوقّع اليوم ${formatMoney(week.todayProfit)}`} />
        </Figure>
        <Figure label={selected === 6 ? "مبيعات الأسبوع" : weekday.format(new Date(day.key + "T12:00:00Z"))} order={1}>
          <Txt kind="small" numberOfLines={1} accessibilityLabel={hidden ? "المبلغ مخفي" : formatMoney(selected === 6 ? week.week : day.sales)}
            style={{ color: ink, fontFamily: font.bold, textAlign: "right" }}>
            {hidden ? "••••" : roomy ? formatMoney(selected === 6 ? week.week : day.sales) : Math.round(selected === 6 ? week.week : day.sales).toLocaleString("en-US")}
          </Txt>
        </Figure>
      </StageRise>
      <StageRise order={2}>
        <StageBars bars={bars} selected={selected} onSelect={select} color={accent} idle={withAlpha(ink, 0.26)} height={34} order={2} labelColor={faint} />
      </StageRise>
    </Frame>
  );
}

function GoalPanel({ pace, accent, roomy }: { roomy: boolean; pace: ReturnType<typeof goalPace>; accent: string }) {
  const { soft } = useInk();
  const face = useHomeFace();
  return (
    <Frame side={<StageRise order={1}>
      <StageRing value={pace.share} size={96} stroke={8} color={accent} order={1} testID="stage-goal-ring">
        <Txt kind="heading" tone="onHero" style={styles.number}>{pace.percent}%</Txt>
      </StageRing>
    </StageRise>}>
      <Eyebrow icon={Target} label={homeCardTitles.goal} accent={accent} meta={pace.daysLeft ? `${daysCount(pace.daysLeft)}${roomy ? " متبقية" : ""}` : "آخر يوم"} />
      <Headline label={`${pace.delivered} من ${pace.goal} طلباً مسلّماً`}>{pace.delivered} من {pace.goal} مسلّمة</Headline>
      <Support tone={pace.reached ? accent : soft}>
        {pace.reached ? "حقّقتِ هدف الشهر. أحسنتِ!" : `بقي ${deliveredCount(pace.remaining)} لبلوغ هدفك.`}
      </Support>
      {face ? <Actions><Action label={pace.reached ? "تفاصيل الهدف" : "خطّطي للأيام المتبقّية"} onPress={() => face.show("goal")} /></Actions> :
      roomy && <Support order={3} lines={1} tone={!pace.reached && pace.forecast >= pace.goal ? accent : undefined}>
        {!pace.reached && pace.forecast >= pace.goal ? `على وتيرتك تبلغينه بنهاية الشهر.` : `على وتيرتك: نحو ${pace.forecast} بنهاية الشهر.`}</Support>}
    </Frame>
  );
}

function BalancePanel({ wallet, expected, hidden, roomy, act, accent }: { wallet: WalletStatement; expected: number; hidden: boolean; roomy: boolean; act: StageActions; accent: string }) {
  const { ink } = useInk();
  const canPickup = wallet.settings.enabled && wallet.balance >= wallet.settings.min && wallet.balance > 0;
  return (
    <Frame>
      <Eyebrow icon={Wallet} label={homeCardTitles.balance} accent={accent} meta="المتاح الآن" />
      <StageRise order={1}>
        <PanelRoll value={Math.round(wallet.balance)} color={ink} size={30} hidden={hidden} order={1}
          accessibilityLabel={hidden ? "الرصيد مخفي" : `الرصيد المتاح ${formatMoney(wallet.balance)}`} />
      </StageRise>
      <StageRise order={2} style={styles.figures}>
        <Figure label="محجوز للقبض" order={2}><Txt kind="small" tone="onHero" style={styles.bold} numberOfLines={1}>{hidden ? "••••" : formatMoney(wallet.held)}</Txt></Figure>
        <Figure label="متوقّع من طلبات جارية" order={2}><Txt kind="small" style={[styles.bold, { color: accent }]} numberOfLines={1}>{hidden ? "••••" : formatMoney(expected)}</Txt></Figure>
      </StageRise>
      <Actions>
        <Action label="كشف الحركات" onPress={act.openWallet} />
        {act.openTelecom && <Action label="خدمات الاتصالات" icon={Smartphone} onPress={act.openTelecom} quiet round={!roomy} />}
        {canPickup && <Action label="طلب قبض" icon={ReceiptText} onPress={act.openPickups} quiet round={!roomy || !!act.openTelecom} />}
      </Actions>
    </Frame>
  );
}

function PointsPanel({ tier, now, act, accent, warn }: { tier: ReturnType<typeof tierProgress>; now: number; act: StageActions; accent: string; warn: string }) {
  const { ink, soft } = useInk();
  const expiringSoon = tier.expiring > 0 && tier.expiresAt && Date.parse(tier.expiresAt) - now < 30 * DAY;
  return (
    <Frame>
      <Eyebrow icon={Award} label={homeCardTitles.points} accent={accent} meta={tier.tier ?? undefined} metaTone={accent} />
      <StageRise order={1} style={styles.pointsLine}>
        <PanelRoll value={tier.available} color={ink} size={28} currency={false} order={1} accessibilityLabel={`رصيدك ${points(tier.available)}`} />
        <Txt kind="small" style={{ color: soft }}>{tier.available === 1 ? "نقطة" : "نقطة متاحة"}</Txt>
      </StageRise>
      <StageRise order={2} style={styles.stack}>
        {tier.next ? <>
          <Meter value={tier.share} accent={accent} order={2} />
          <Txt kind="caption" numberOfLines={1} style={{ color: soft, textAlign: "right" }}>بقي {points(tier.toNext)} لرتبة {tier.next}</Txt>
        </> : <Txt kind="caption" style={{ color: accent, textAlign: "right" }}>بلغتِ أعلى رتبة في النادي</Txt>}
        {expiringSoon && <Txt kind="caption" numberOfLines={1} style={{ color: warn, textAlign: "right" }}>
          {points(tier.expiring)} تنتهي في {shortDate.format(new Date(tier.expiresAt!))}
        </Txt>}
      </StageRise>
      <Actions><Action label="نادي النقاط" onPress={() => act.openProgramme({ tab: "rewards", section: "level" })} quiet /></Actions>
    </Frame>
  );
}

function RewardsPanel({ focus, hidden, act, accent, roomy }: { roomy: boolean; focus: NonNullable<ReturnType<typeof rewardFocus>>; hidden: boolean; act: StageActions; accent: string }) {
  const { soft } = useInk();
  if (focus.kind === "claim") {
    return (
      <Frame>
        <Eyebrow icon={Gift} label={homeCardTitles.rewards} accent={accent} meta="جاهزة" metaTone={accent} />
        <Headline>مكافأتك جاهزة للاستلام</Headline>
        <Support>{focus.goal.title}{focus.goal.reward ? ` · ${focus.goal.reward}` : ""}</Support>
        <Actions><Action label="استلمي المكافأة" icon={Gift} onPress={() => act.openProgramme({ tab: "goals", source: "company", goalId: focus.goal.id })} /></Actions>
      </Frame>
    );
  }
  if (focus.kind === "goal") {
    const { goal } = focus;
    return (
      <Frame side={<StageRise order={1}>
        <StageRing value={focus.share} size={84} stroke={7} color={accent} order={1}>
          <Txt kind="small" tone="onHero" style={styles.bold}>{Math.round(focus.share * 100)}%</Txt>
        </StageRing>
      </StageRise>}>
        <Eyebrow icon={Gift} label={homeCardTitles.rewards} accent={accent} meta={focus.daysLeft ? `${daysCount(focus.daysLeft)}${roomy ? " متبقية" : ""}` : "ينتهي اليوم"} />
        <Headline>{goal.title}</Headline>
        <Support>{goal.progress} من {goal.target}{goal.reward ? ` · ${goal.reward}` : ""}</Support>
        <Actions><Action label="تفاصيل الهدف" onPress={() => act.openProgramme({ tab: "goals", source: "company", goalId: focus.goal.id })} quiet /></Actions>
      </Frame>
    );
  }
  const { voucher } = focus;
  const value = voucher.kind === "percent" ? `خصم ${Number(voucher.value)}%` : hidden ? "قسيمة بقيمة ••••" : `قسيمة بقيمة ${formatMoney(Number(voucher.value))}`;
  return (
    <Frame>
      <Eyebrow icon={Gift} label={homeCardTitles.rewards} accent={accent} meta={focus.daysLeft ? `${daysCount(focus.daysLeft)}${roomy ? " متبقية" : ""}` : "تنتهي اليوم"} />
      <Headline>{voucher.title || value}</Headline>
      <Support tone={voucher.title ? accent : soft}>{voucher.title ? value : "استخدميها في طلبك القادم قبل انتهائها."}</Support>
      <Actions><Action label="قسائمي" onPress={() => act.openProgramme({ tab: "rewards", section: "vouchers" })} quiet /></Actions>
    </Frame>
  );
}

function CampaignPanel({ focus, roomy, act, accent }: { focus: NonNullable<ReturnType<typeof campaignFocus>>; roomy: boolean; act: StageActions; accent: string }) {
  return (
    <Frame side={roomy ? <Picture uri={coverOf(focus.product)} /> : undefined}>
      <Eyebrow icon={Megaphone} label={homeCardTitles.campaigns} accent={accent} meta={<Countdown endsAt={focus.endsAt} accent={accent} />} />
      <Headline label={`${points(focus.extra)} إضافية على ${focus.product.name}`}>
        <Txt kind="heading" style={{ color: accent }}>+{focus.extra.toLocaleString("en-US")}</Txt> نقطة على {focus.product.name}
      </Headline>
      <Support lines={1}>{focus.title}</Support>
      <Actions><Action label="عرض المنتج" onPress={() => act.openProduct(focus.product)} /></Actions>
    </Frame>
  );
}

function DealPanel({ focus, roomy, hidden, act, accent }: { focus: NonNullable<ReturnType<typeof dealFocus>>; roomy: boolean; hidden: boolean; act: StageActions; accent: string }) {
  const { soft } = useInk();
  return (
    <Frame side={roomy ? <View>
      <Picture uri={coverOf(focus.product)} />
      {focus.percent != null && <StageRise order={2} style={[styles.ribbon, { backgroundColor: accent }]}>
        <Txt kind="caption" style={styles.ribbonText}>-{focus.percent}%</Txt>
      </StageRise>}
    </View> : undefined}>
      <Eyebrow icon={Tag} label={focus.daily ? (roomy ? "عرض الـ 24 ساعة" : "عرض اليوم") : homeCardTitles.deals} accent={accent}
        meta={focus.endsAt ? <Countdown endsAt={focus.endsAt} accent={accent} /> : undefined} />
      <Headline>{focus.product.name}</Headline>
      <Support lines={1} tone={soft}>
        {focus.percent != null && !roomy ? `خصم ${focus.percent}% · ` : ""}{hidden ? "" : formatMoney(focus.product.price)}{focus.count > 1 ? ` · و${focus.count - 1 === 1 ? "عرض آخر" : ` ${focus.count - 1} عروض أخرى`}` : ""}
      </Support>
      <Actions><Action label="عرض المنتج" onPress={() => act.openProduct(focus.product)} /></Actions>
    </Frame>
  );
}

function PickupPanel({ focus, hidden, open, accents, roomy }: { roomy: boolean; focus: NonNullable<ReturnType<typeof pickupFocus>>; hidden: boolean; open: () => void; accents: Accents }) {
  const { soft, faint, veil, color } = useInk();
  const accent = focus.state === "rejected" ? accents.amber : accents.mint;
  const steps = ["الطلب", "المراجعة", focus.state === "rejected" ? "مرفوض" : "الصرف"];
  const current = focus.state === "pending" ? 1 : 2;
  const amount = hidden ? "••••" : formatMoney(focus.amount);
  return (
    <Frame>
      <Eyebrow icon={ReceiptText} label={homeCardTitles.pickup} accent={accent}
        meta={focus.state === "pending" ? "قيد المراجعة" : focus.state === "paid" ? "تم الصرف" : "مرفوض"} metaTone={accent} />
      <Headline lines={roomy ? 1 : 2}>{focus.state === "pending" ? `طلب قبض بقيمة ${amount}` : focus.state === "paid" ? `صُرف لكِ ${amount}` : `لم يُقبل طلب ${amount}`}</Headline>
      <StageRise order={2} style={styles.steps}>
        {steps.map((label, i) => (
          <View key={label} style={styles.step}>
            <View style={[styles.stepDot, { borderColor: i <= current ? accent : faint }, i < current && { backgroundColor: accent }, i === current && focus.state !== "pending" && { backgroundColor: accent }]}>
              {(i < current || focus.state !== "pending") && i <= current && <Check size={10} color={color.heroFrom} strokeWidth={3} />}
            </View>
            <Txt kind="caption" numberOfLines={1} style={{ color: i === current ? accent : soft, fontFamily: i === current ? font.bold : font.regular }}>{label}</Txt>
            {i < steps.length - 1 && <View style={[styles.stepLine, { backgroundColor: i < current ? accent : veil }]} />}
          </View>
        ))}
      </StageRise>
      <Actions><Action label="طلبات القبض" onPress={open} quiet /></Actions>
    </Frame>
  );
}

function BestsellerPanel({ best, roomy, act, accent }: { best: NonNullable<ReturnType<typeof bestSeller>>; roomy: boolean; act: StageActions; accent: string }) {
  const share = () => { void Share.share({ message: `${best.product.name}\nمن منتجات NatureCare` }).catch(() => {}); };
  return (
    <Frame side={roomy ? <Picture uri={coverOf(best.product)} /> : undefined}>
      <Eyebrow icon={Crown} label={homeCardTitles.bestseller} accent={accent} meta="هذا الشهر" />
      <Headline>{best.product.name}</Headline>
      <Support lines={1}>{pieces(best.pieces)} في {ordersCount(best.orders)}</Support>
      <Actions>
        <Action label="عرض المنتج" onPress={() => act.openProduct(best.product)} />
        <Action label="مشاركة" icon={Share2} onPress={share} quiet round={!roomy} spoken={`مشاركة ${best.product.name}`} />
      </Actions>
    </Frame>
  );
}

function RepeatPanel({ candidate, act, accent }: { candidate: NonNullable<ReturnType<typeof repeatCandidate>>; act: StageActions; accent: string }) {
  return (
    <Frame>
      <Eyebrow icon={Repeat2} label={homeCardTitles.repeat} accent={accent} meta={`قبل ${daysCount(candidate.days)}`} />
      <Headline lines={1}>{candidate.order.customer_name}</Headline>
      <Support>حان موعد طلبها التالي على الأرجح{candidate.product ? `: ${candidate.product}` : ""}.</Support>
      <Actions><Action label="فتح طلبها السابق" spoken={`فتح طلب ${candidate.order.order_no} لـ${candidate.order.customer_name}`} onPress={() => act.openOrder(candidate.order.id)} /></Actions>
    </Frame>
  );
}

function OccasionPanel({ ambience, name, accent }: { ambience: Ambience; name: string; accent: string }) {
  const title = ambience.greeting ?? ambience.title ?? "";
  const share = () => { void Share.share({ message: `${title}${ambience.subtitle ? `\n${ambience.subtitle}` : ""}` }).catch(() => {}); };
  return (
    <Frame>
      <Eyebrow icon={PartyPopper} label={ambience.layer === "membership" ? "مناسبتك معنا" : homeCardTitles.occasion} accent={accent}
        meta={ambience.years ? `${ambience.years} ${ambience.years === 1 ? "سنة" : ambience.years === 2 ? "سنتان" : ambience.years <= 10 ? "سنوات" : "سنة"}` : ambience.year ? String(ambience.year) : undefined} />
      <Headline>{title}{name && !title.includes(name) && ambience.layer === "membership" ? `، ${name}` : ""}</Headline>
      {!!(ambience.subtitle ?? ambience.title) && ambience.subtitle !== title && <Support>{ambience.subtitle ?? (ambience.greeting ? ambience.title : "")}</Support>}
      <Actions><Action label="مشاركة التهنئة" icon={Share2} onPress={share} quiet /></Actions>
    </Frame>
  );
}

function InvestPanel({ home, hidden, open, accent }: { home: OpenHome; hidden: boolean; open: () => void; accent: string }) {
  const { ink } = useInk();
  const total = Number(home.wallet.available) + Number(home.wallet.held) + Number(home.wallet.active_principal);
  return (
    <Frame>
      <Eyebrow icon={TrendingUp} label={homeCardTitles.invest} accent={accent} meta={home.positions?.active ? `${home.positions.active} مشاركة نشطة` : undefined} />
      <StageRise order={1}>
        <PanelRoll value={Math.round(total)} color={ink} size={28} hidden={hidden} order={1} currency={home.currency === "SYP" ? "ل.س" : home.currency}
          accessibilityLabel={hidden ? "قيمة المحفظة مخفية" : `قيمة محفظة الاستثمار ${formatMoney(total)}`} />
      </StageRise>
      <StageRise order={2} style={styles.figures}>
        <Figure label="أرباح محققة" order={2}><Txt kind="small" style={[styles.bold, { color: accent }]} numberOfLines={1}>{hidden ? "••••" : formatMoney(Number(home.wallet.realized_profit))}</Txt></Figure>
        <Figure label="قيد التشغيل" order={2}><Txt kind="small" tone="onHero" style={styles.bold} numberOfLines={1}>{hidden ? "••••" : formatMoney(Number(home.wallet.active_principal))}</Txt></Figure>
      </StageRise>
      <Actions><Action label="فتح استثماري" onPress={open} quiet /></Actions>
    </Frame>
  );
}

function ArrivalsPanel({ products, act, accent }: { products: Product[]; act: StageActions; accent: string }) {
  const { veil, soft } = useInk();
  return (
    <Frame>
      <Eyebrow icon={Sparkles} label={homeCardTitles.arrivals} accent={accent} meta={products.length === 1 ? "منتج جديد" : `${products.length} منتجات جديدة`} />
      <View style={styles.arrivals}>
        {products.map((product, i) => {
          const uri = coverOf(product);
          return (
            <StageRise key={product.id} order={1 + i} style={styles.arrival}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${product.name}، وصل حديثاً`} onPress={() => act.openProduct(product)}
                style={({ pressed }) => [styles.arrivalInner, pressed && styles.pressed]}>
                <View style={[styles.arrivalPicture, { backgroundColor: veil }]}>
                  {uri ? <Image source={uri} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} accessible={false} />
                    : <Sparkles size={22} color={accent} />}
                </View>
                <Txt kind="caption" numberOfLines={2} style={{ color: soft, textAlign: "center" }}>{product.name}</Txt>
              </Pressable>
            </StageRise>
          );
        })}
      </View>
    </Frame>
  );
}

// ───────────── From the catalogue, while NatureCare has no campaign running ─────────────
export function ProductPanel({ product, roomy, hidden, open, accent }: { product: Product; roomy: boolean; hidden: boolean; open: () => void; accent: string }) {
  return (
    <Frame side={roomy ? <Picture uri={coverOf(product)} size={104} /> : undefined}>
      <Eyebrow icon={Sparkles} label="من الكتالوج" accent={accent} />
      <Headline>{product.name}</Headline>
      <Support lines={1}>{hidden ? "اكتشفيه في الكتالوج" : formatMoney(product.price)}</Support>
      <Actions><Action label="عرض المنتج" spoken={`عرض المنتج: ${product.name}`} onPress={open} /></Actions>
    </Frame>
  );
}

// ───────────── A campaign from NatureCare (the feed) ─────────────
export type PromoSlide = { id: string; campaignId: string; title: string; description?: string; image?: string; action: string; web: boolean; failed: boolean };
export function PromoBackdrop({ image, from }: { image?: string; from: string }) {
  return image ? <>
    <Image source={image} contentFit="cover" cachePolicy="memory-disk" recyclingKey={image} transition={0} style={StyleSheet.absoluteFill} accessible={false} />
    <LinearGradient colors={[withAlpha(from, 0.96), withAlpha(from, 0.74), withAlpha(from, 0.12)]} locations={[0, 0.55, 1]}
      start={{ x: 1, y: 1 }} end={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
  </> : null;
}
export function PromoPanel({ slide, run, accent }: { slide: PromoSlide; run: () => void; accent: string }) {
  return (
    <Frame>
      <Eyebrow icon={Megaphone} label="من NatureCare" accent={accent} />
      <Headline label={slide.title}>{slide.title}</Headline>
      {!!slide.description && <Support>{slide.description}</Support>}
      <Actions>
        <Action label={slide.action} icon={slide.web ? ArrowUpLeft : ArrowLeft} onPress={run} />
        {slide.failed && <Txt kind="caption" tone="onHero" accessibilityLiveRegion="polite">تعذّر فتح الرابط. حاولي مجدداً.</Txt>}
      </Actions>
    </Frame>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, flexDirection: "row-reverse", alignItems: "stretch", paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md },
  copy: { flex: 1, minWidth: 0, justifyContent: "space-between", gap: 6 },
  side: { justifyContent: "center", alignItems: "center", paddingBottom: space.xs },
  eyebrow: { ...rtlRow, gap: space.xs, minHeight: 28 },
  chip: { width: 26, height: 26, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  eyebrowText: { flexShrink: 1, textAlign: "right" },
  meta: { marginRight: "auto", textAlign: "left", flexShrink: 0 },
  headline: { textAlign: "right" },
  actions: { ...rtlRow, gap: space.sm },
  round: { width: touch - 4, paddingHorizontal: 0, flexShrink: 0 },
  action: { ...rtlRow, gap: 6, minHeight: touch - 4, paddingHorizontal: space.md, borderRadius: radius.pill, justifyContent: "center", flexShrink: 1 },
  actionText: { fontFamily: font.bold, flexShrink: 1 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
  meter: { height: 6, borderRadius: 3, overflow: "hidden" },
  meterFill: { position: "absolute", top: 0, bottom: 0, right: 0, borderRadius: 3 },
  timer: { marginRight: "auto", borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, minHeight: 24, justifyContent: "center" },
  picture: { borderRadius: 20, overflow: "hidden" },
  figure: { flex: 1, minWidth: 0, gap: 0 },
  figures: { ...rtlRow, gap: space.md, alignItems: "flex-start" },
  number: { fontFamily: font.bold, fontVariant: ["tabular-nums"] },
  bold: { fontFamily: font.bold },
  flex: { flex: 1, minWidth: 0, textAlign: "right" },
  art: { width: 104, height: 104, alignItems: "center", justifyContent: "center" },
  halo: { position: "absolute", width: 104, height: 104, borderRadius: 52, borderWidth: 1 },
  artPicture: { width: 84, height: 84, borderRadius: 42, overflow: "hidden" },
  route: { ...rtlRow, alignItems: "center", marginBottom: 4 },
  routeText: { ...rtlRow, gap: space.sm },
  routeLine: { flex: 1, height: 2, borderRadius: 1 },
  routeDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  pager: { marginRight: "auto", minHeight: 28, borderRadius: radius.pill, paddingHorizontal: 10, justifyContent: "center" },
  groups: { ...rtlRow, gap: space.xs },
  group: { flex: 1, minWidth: 0, borderRadius: 14, paddingVertical: 4, paddingHorizontal: space.sm, alignItems: "flex-end" },
  latest: { ...rtlRow, gap: space.xs, minHeight: 32 },
  pointsLine: { ...rtlRow, gap: space.xs, alignItems: "flex-end" },
  stack: { gap: 4 },
  ribbon: { position: "absolute", top: -6, left: -6, borderRadius: radius.pill, paddingHorizontal: 8, minHeight: 24, justifyContent: "center" },
  ribbonText: { color: "#2A1C05", fontFamily: font.bold, writingDirection: "ltr" },
  steps: { ...rtlRow, alignItems: "center" },
  step: { flex: 1, ...rtlRow, gap: 5, alignItems: "center" },
  stepDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  stepLine: { flex: 1, height: 2, borderRadius: 1, marginHorizontal: 2 },
  arrivals: { ...rtlRow, gap: space.sm, flex: 1, alignItems: "stretch", paddingBottom: space.xs },
  arrival: { flex: 1, minWidth: 0 },
  arrivalInner: { alignItems: "center", gap: 4 },
  arrivalPicture: { width: "100%", maxWidth: 92, aspectRatio: 1.25, borderRadius: 16, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
