// The hub of «استثماري»: the wallet card, its quick entries, the details strip and the destinations.
//
// Five figures, five places: the available balance alone on the card; what waits for verification under a dashed line
// on the same card, said to be outside the balance; and active principal, held, recovered principal and realized
// profit each in its own tile under «تفاصيل استثماراتي», none of them drawn as money to spend. Every figure is the
// server's; the counter on the card rolls only from one server value to the next and ends on it.
//
// InvestTab is what the «استثماري» tab of NatureCare Plus mounts: the introduction as it was while the section is off
// or missing, the hub once the server opens it.
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path } from "react-native-svg";
import {
  ArrowDownToLine, ArrowLeftRight, Boxes, ClipboardList, Eye, EyeOff, Hourglass, Info, Layers, Lock, PackageSearch, ReceiptText, RotateCcw, ShieldAlert, Sprout, TrendingUp, UsersRound, PauseCircle } from "lucide-react-native";
import { PumpCounter, QuickActions, SkeletonBlock, StageTrack, StatePanel, SyncChip, useToast, WalletEntry, type StagePart } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, useCorners, usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { LiveBrandMark } from "../BrandLogo";
import { InvestIntro } from "../plus/Intros";
import { IconButton } from "../storefront/controls";
import { financialDeposit, limitedHome, stoppedHome } from "./gate";
import { pendingDecisionsNote, positionsCount, requestsCount, WALLET_NAME } from "./labels";
import { EntryRow, FigureTile, LoadProblem, money, Panel, rtl, SectionTitle, spokenMoney, StaleNote } from "./parts";
import type { InvestRoute } from "./routes";
import { useForeground, useInvestGate, useInvestHide } from "./session";
import type { OpenHome } from "./types";
import { progressModel } from "./view";

const softIn = { animationName: { from: { opacity: 0.4 }, to: { opacity: 1 } }, animationDuration: 180, animationTimingFunction: "ease-out" } as const;
const stageTones: StagePart["tone"][] = ["idle", "info", "gold", "done"];

/** «محفظة استثماراتي» as a card: the brand, the wallet's name, the available balance, and what is still being verified. */
export function WalletCard({ home, hidden, hideForced, onToggleHide, sync, onPending }: {
  home: OpenHome; hidden: boolean; hideForced: boolean; onToggleHide: () => void; sync: "fresh" | "refreshing" | "stale"; onPending: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const toast = useToast();
  const wallet = home.wallet;
  const pending = wallet.pending_deposit_count > 0;
  const asOf = home.as_of ? formatDate(home.as_of).split(" · ")[1] : "";
  return (
    <View testID="invest-wallet-card" style={styles.cardShell}>
      <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={styles.cardFace}>
        {/* The bag's gold as two quiet arcs and a leaf: the card's own art, never moving. */}
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 320 200" preserveAspectRatio="xMinYMin slice" aria-hidden>
          <Circle cx={18} cy={186} r={92} stroke={color.gold} strokeWidth={1.2} fill="none" opacity={0.22} />
          <Circle cx={18} cy={186} r={128} stroke={color.gold} strokeWidth={1} fill="none" opacity={0.12} />
          <Path d="M36 150 C36 118 56 98 84 94 C84 126 66 146 36 150 Z" fill={color.gold} opacity={0.1} />
        </Svg>
        <View style={[rtl, { gap: space.sm }]}>
          <LiveBrandMark size={38} animated={false} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt kind="caption" tone="onHero" style={styles.brandWord} maxFontSizeMultiplier={1.2}>NatureCare</Txt>
            <Txt tone="onHero" accessibilityRole="header" style={{ fontFamily: "ArabicBold" }} numberOfLines={1}>{WALLET_NAME}</Txt>
          </View>
          <IconButton dark icon={hidden ? EyeOff : Eye} label={hidden ? "إظهار مبالغ المحفظة" : "إخفاء مبالغ المحفظة"}
            onPress={() => {
              if (hideForced) toast.show({ title: "المبالغ مخفية من إعدادات «حسابي»", message: "أظهريها من هناك لتظهر هنا أيضاً.", meaning: "info" });
              else onToggleHide();
            }} />
        </View>
        <View style={{ gap: 2, marginTop: space.md }}>
          <Txt kind="small" tone="onHero" style={{ opacity: 0.82 }}>الرصيد المتاح</Txt>
          <PumpCounter testID="invest-available" value={wallet.available} color={color.onHero} size={34} hidden={hidden} currency={home.currency}
            accessibilityLabel={`الرصيد المتاح في ${WALLET_NAME}: ${spokenMoney(wallet.available, home.currency, hidden)}`} style={{ alignSelf: "flex-end" }} />
          {wallet.withdrawable !== wallet.available && (
            <Txt kind="caption" tone="onHero" style={{ opacity: 0.82 }} testID="invest-withdrawable">يمكن تحويله إلى الرصيد المالي الآن: {money(wallet.withdrawable, home.currency, hidden)}</Txt>
          )}
        </View>
        <View style={[rtl, { marginTop: space.md, gap: space.sm }]}>
          <SyncChip onDark testID="invest-sync" state={sync}
            label={sync === "refreshing" ? "جارٍ التحديث" : sync === "stale" ? "آخر نسخة وصلت" : asOf ? `محدّث ${asOf}` : "محدّث"} />
        </View>
        {pending && (
          <Pressable testID="invest-pending" accessibilityRole="button" onPress={onPending} style={({ pressed }) => [styles.pending, pressed && { opacity: 0.8 }]}
            accessibilityLabel={`بانتظار التحقق: ${spokenMoney(wallet.pending_deposits, home.currency, hidden)} في ${requestsCount(wallet.pending_deposit_count)}. لا تدخل في رصيدكِ المتاح قبل تأكيدها.`}
            accessibilityHint="يفتح طلبات الإيداع">
            <View style={styles.pendingIcon}><Hourglass size={16} color={color.gold} strokeWidth={2} aria-hidden /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt kind="small" tone="onHero" style={{ fontFamily: "ArabicBold" }}>بانتظار التحقق · {money(wallet.pending_deposits, home.currency, hidden)}</Txt>
              <Txt kind="caption" tone="onHero" style={{ opacity: 0.78 }}>{requestsCount(wallet.pending_deposit_count)} · خارج الرصيد المتاح حتى التأكيد</Txt>
            </View>
          </Pressable>
        )}
      </LinearGradient>
    </View>
  );
}

export type HubProps = {
  home: OpenHome; hidden: boolean; hideForced: boolean; onToggleHide: () => void; stale: boolean; refreshing: boolean; onRetry: () => void;
  onOpen: (route: InvestRoute) => void;
};

/** The hub's content (the wallet, the entries, the details, the destinations), for a scroll view its host provides. */
export function Hub({ home, hidden, hideForced, onToggleHide, stale, refreshing, onRetry, onOpen }: HubProps) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const { wallet, features, currency } = home;
  // No longer eligible, or the section is stopped, and she still has money here: she follows what is hers and moves
  // the available money out; nothing that brings new money in is offered (the server refuses it anyway).
  const limited = limitedHome(home);
  const stopped = stoppedHome(home);
  const canDeposit = !limited && (financialDeposit(home) || features.cash_deposit || features.shamcash);
  const pieces = progressModel(home.positions ? {
    waiting: home.positions.pieces_waiting, reserved: home.positions.pieces_reserved,
    awaiting_settlement: home.positions.pieces_awaiting_settlement, settled: home.positions.pieces_settled,
  } : null);
  const amount = (n: number) => money(n, currency, hidden);
  const spoken = (n: number) => spokenMoney(n, currency, hidden);
  return (
    <Animated.View testID="invest-hub" style={[{ gap: space.lg }, !reduced && softIn]}>
      <WalletCard home={home} hidden={hidden} hideForced={hideForced} onToggleHide={onToggleHide} sync={stale ? "stale" : refreshing ? "refreshing" : "fresh"}
        onPending={() => onOpen({ k: "deposits" })} />
      <QuickActions items={[
        // A limited hub has no deposit at all (it is not shown disabled: nothing new is on offer there).
        ...(limited ? [] : [{ key: "deposit", label: "إيداع", accent: true, testID: "invest-action-deposit", disabled: !canDeposit, hint: canDeposit ? undefined : "الإيداع غير متاح حالياً",
          icon: (ink: string) => <ArrowDownToLine size={24} color={ink} strokeWidth={2} />, onPress: () => onOpen({ k: "depositNew" }) }]),
        { key: "transfer", label: limited ? "تحويل إلى رصيدي" : "تحويل", testID: "invest-action-transfer", disabled: !features.transfers, hint: features.transfers ? undefined : "التحويل الداخلي غير متاح حالياً",
          icon: (ink) => <ArrowLeftRight size={24} color={ink} strokeWidth={2} />, onPress: () => onOpen(limited ? { k: "transfer", direction: "to_wallet" } : { k: "transfer" }) },
        { key: "statement", label: "السجل", testID: "invest-action-statement", icon: (ink) => <ReceiptText size={24} color={ink} strokeWidth={2} />, onPress: () => onOpen({ k: "statement" }) },
        { key: "deposits", label: "طلبات الإيداع", testID: "invest-action-deposits", badge: wallet.pending_deposit_count || undefined,
          icon: (ink) => <ClipboardList size={24} color={ink} strokeWidth={2} />, onPress: () => onOpen({ k: "deposits" }) },
      ]} />
      {stale && <StaleNote onRetry={onRetry} />}
      {stopped && (
        <Panel tone="gold" testID="invest-stopped" style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: space.sm, padding: space.md }}>
          <PauseCircle size={20} color={color.goldInk} strokeWidth={2} aria-hidden style={{ marginTop: 2 }} />
          <View style={{ flex: 1, gap: space.xs }}>
            <Txt kind="small" style={{ fontFamily: "ArabicBold" }} accessibilityRole="header">القسم موقوف مؤقتاً</Txt>
            <Txt kind="small" tone="soft">القسم موقوف مؤقتاً؛ مالكِ محفوظ ويمكنكِ تحويله إلى رصيدكِ ومتابعة مشاركاتكِ.</Txt>
          </View>
        </Panel>
      )}
      {limited && !stopped && (
        <Panel tone="gold" testID="invest-limited" style={{ gap: space.xs, padding: space.md }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>حسابكِ غير مؤهل لمشاركات أو إيداعات جديدة الآن</Txt>
          {!!home.reason && <Txt kind="small" tone="soft">{home.reason}</Txt>}
          <Txt kind="small" tone="soft">ما سُجِّل في محفظتكِ محفوظ: تتابعين مشاركاتكِ وسجلّكِ، ويمكنكِ تحويل المتاح إلى رصيدكِ المالي.</Txt>
        </Panel>
      )}
      {home.rules?.pending_decisions && !limited && (
        <Panel tone="soft" testID="invest-pending-decisions" style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: space.sm, padding: space.md }}>
          <Info size={18} color={color.inkSoft} strokeWidth={2} aria-hidden style={{ marginTop: 3 }} />
          <Txt kind="small" tone="soft" style={{ flex: 1 }}>{pendingDecisionsNote}</Txt>
        </Panel>
      )}
      <View style={{ gap: space.sm }}>
        <SectionTitle title="تفاصيل استثماراتي" note="أرقام للمتابعة، وليست رصيداً إضافياً." />
        <View testID="invest-details" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
          <FigureTile testID="invest-active-principal" icon={Sprout} label="رأس المال النشط" value={amount(wallet.active_principal)} spoken={spoken(wallet.active_principal)} note="مموّل في مشاركات ولم يُسترد بعد" />
          <FigureTile testID="invest-held" icon={Lock} tone="gold" label="محجوز لاكتتاب" value={amount(wallet.held)} spoken={spoken(wallet.held)} note="حصص تنتظر تفعيل فرصتها" />
          <FigureTile testID="invest-recovered" icon={RotateCcw} label="الأصل المسترد" value={amount(wallet.recovered_principal)} spoken={spoken(wallet.recovered_principal)} note="عاد إلى المتاح حتى الآن" />
          <FigureTile testID="invest-profit" icon={TrendingUp} tone="success" label="الربح المحقق" value={amount(wallet.realized_profit)} spoken={spoken(wallet.realized_profit)} note="صُرف إلى المتاح حتى الآن" />
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <SectionTitle title={limited ? "مشاركاتي" : "وجهات الاستثمار"} />
        {!limited && features.selected && <EntryRow testID="invest-go-products" icon={PackageSearch} title="استثماري المختار" body="اختاري منتجاً وموّلي عدداً من قطعه" onPress={() => onOpen({ k: "products" })} />}
        {!limited && features.collective && <EntryRow testID="invest-go-campaigns" icon={UsersRound} title="الفرص الجماعية" body="اكتتبي بحصص في دفعة منتج واحدة" onPress={() => onOpen({ k: "campaigns" })} />}
        {!limited && features.baskets && <EntryRow testID="invest-go-baskets" icon={Boxes} title="السلال" body="عدة منتجات بتأكيد واحد: الكل أو لا شيء" onPress={() => onOpen({ k: "baskets" })} />}
        <EntryRow testID="invest-go-positions" icon={Layers} title="مشاركاتي" onPress={() => onOpen({ k: "positions" })}
          // A stopped section's answer carries no counts: nothing is claimed about them then.
          body={!home.positions ? "متابعة مشاركاتكِ القائمة وما عاد منها"
            : home.positions.active || home.positions.completed ? `${positionsCount(home.positions.active)} نشطة · ${home.positions.completed} مكتملة` : "لا توجد مشاركات بعد"} />
        {pieces.total > 0 && (
          <Panel testID="invest-pieces" style={{ padding: space.md, gap: space.sm }}>
            <Txt kind="small" tone="soft">أين وصلت قطعكِ المموّلة</Txt>
            <StageTrack compact unit="قطعة" parts={pieces.parts.map((part, i) => ({ key: part.key, label: part.label, count: part.count, tone: stageTones[i] }))} />
          </Panel>
        )}
      </View>
    </Animated.View>
  );
}

/** The hub while its first answer is on its way: the same shapes, no figures. */
export function HubSkeleton() {
  const styles = useStyles();
  const corners = useCorners();
  return (
    <View testID="invest-hub-skeleton" accessible accessibilityLabel="جارٍ تحميل محفظة استثماراتي" accessibilityState={{ busy: true }} style={{ gap: space.lg }}>
      <View style={[styles.cardShell, styles.cardFace, styles.skeletonCard]}>
        <View style={[rtl, { gap: space.sm }]}><SkeletonBlock width={38} height={38} radius={12} /><View style={{ flex: 1, gap: 8 }}><SkeletonBlock width="30%" height={10} /><SkeletonBlock width="46%" height={14} /></View></View>
        <View style={{ gap: 10, marginTop: space.lg }}><SkeletonBlock width="26%" height={11} /><SkeletonBlock width="58%" height={30} /></View>
        <View style={{ marginTop: space.md }}><SkeletonBlock width="32%" height={22} radius={11} /></View>
      </View>
      <View style={[rtl, { justifyContent: "space-between" }]}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={{ flex: 1, alignItems: "center", gap: 8 }}><SkeletonBlock width={56} height={56} radius={28} /><SkeletonBlock width={44} height={10} /></View>)}
      </View>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={[styles.skeletonTile, { borderRadius: corners.md }]}><SkeletonBlock width="60%" height={11} /><SkeletonBlock width="72%" height={16} /></View>)}
      </View>
    </View>
  );
}

/**
 * The «استثماري» tab of NatureCare Plus. Off or missing on the server: the introduction, exactly as before (no button,
 * no figure). Open: the hub; every entry opens the section's own screens through `onOpen`.
 */
export function InvestTab({ owner, hidden, turn = 0, onOpen }: { owner: string; hidden: boolean; turn?: number; onOpen: (route: InvestRoute) => void }) {
  const color = usePalette();
  const reading = useInvestGate(owner, turn);
  const hide = useInvestHide(owner, hidden);
  const foreground = useForeground();
  // A first answer that never comes is not a spinner forever: the skeleton gives way to a retry after the read fails.
  const [asked, setAsked] = useState(false);
  const retrying = asked && reading.loading;
  const retry = () => { setAsked(true); void reading.refresh(); };
  if (reading.view === "intro") return <InvestIntro />;
  if (reading.view === "skeleton") return <HubSkeleton />;
  if (reading.view === "ineligible") return (
    <StatePanel testID="invest-ineligible" tone="neutral" icon={<ShieldAlert size={28} color={color.brand} strokeWidth={1.8} />} title="القسم غير متاح لحسابكِ"
      body={reading.gate?.k === "ineligible" ? reading.gate.reason : undefined} />
  );
  if (reading.view === "error" || !reading.home) return (
    <LoadProblem connection={reading.gate?.k === "error" ? reading.gate.connection : true} message={reading.gate?.k === "error" ? reading.gate.message : ""} onRetry={retry} busy={retrying} />
  );
  return <Hub home={reading.home} hidden={hide.hidden} hideForced={hide.forced} onToggleHide={hide.toggle} stale={reading.stale} refreshing={reading.loading && foreground}
    onRetry={retry} onOpen={onOpen} />;
}

/** The supervisor's way in: shown only once the server says the section is open for her (or stopped while she still
 * has money in it); nothing at all otherwise. The figure is the server's available balance, hidden with the rest of
 * her amounts (her own switch, the app's setting, or the wallet lock). */
export function LeaderInvestEntry({ owner, hidden, onOpen }: { owner: string; hidden: boolean; onOpen: () => void }) {
  const reading = useInvestGate(owner);
  const hide = useInvestHide(owner, hidden);
  if (reading.view !== "hub" || !reading.home) return null;
  const home = reading.home;
  return (
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
      <WalletEntry testID="invest-leader-entry" title="استثماري" caption="محفظة استثماراتي ومشاركاتكِ" figureLabel="الرصيد المتاح" figure={money(home.wallet.available, home.currency, hide.hidden)}
        note={stoppedHome(home) ? "القسم موقوف مؤقتاً؛ مالكِ محفوظ." : reading.stale ? "آخر نسخة وصلت" : undefined}
        icon={(ink) => <TrendingUp size={22} color={ink} strokeWidth={2} />} onPress={onOpen}
        accessibilityLabel={`استثماري. الرصيد المتاح في ${WALLET_NAME}: ${spokenMoney(home.wallet.available, home.currency, hide.hidden)}`} accessibilityHint="يفتح محفظة استثماراتي ومشاركاتكِ" />
    </View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  cardShell: { borderRadius: corners.xl, overflow: "hidden", borderWidth: 1, borderColor: color.heroTo },
  cardFace: { padding: space.lg, minHeight: 196 },
  brandWord: { fontFamily: "Wordmark", fontSize: 12, lineHeight: 16, letterSpacing: 0.3, opacity: 0.85, writingDirection: "ltr", textAlign: "right" },
  pending: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm, marginTop: space.md, paddingTop: space.md, minHeight: touch,
    borderTopWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.28)" },
  pendingIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  skeletonCard: { backgroundColor: color.surfaceAlt, borderColor: color.line },
  skeletonTile: { flexBasis: "47%", flexGrow: 1, minWidth: 140, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface, padding: space.md, gap: 10 },
}));
