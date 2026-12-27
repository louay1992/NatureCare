// The hub of «استثماري»: the wallet card, its quick entries, the details strip and the destinations.
//
// Five figures, five places: the available balance alone on the card; what waits for verification under a dashed line
// on the same card, said to be outside the balance; and active principal, held, recovered principal and realized
// profit each in its own tile under «تفاصيل استثماراتي», none of them drawn as money to spend. Every figure is the
// server's; the counter on the card rolls only from one server value to the next and ends on it.
//
// InvestTab is what the «استثماري» tab of NatureCare Plus mounts: the introduction as it was while the section is off
// or missing, the hub once the server opens it.
import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { PlusScene, SceneAmount } from "../goals/PlusScene";
import {
  ArrowDownToLine, ArrowLeftRight, Boxes, ClipboardList, Eye, EyeOff, Hourglass, Info, Layers, Lock, PackageSearch, ReceiptText, RotateCcw, ShieldAlert, Sprout, TrendingUp, UsersRound, PauseCircle } from "lucide-react-native";
import { type QuickActionItem, SkeletonBlock, StageTrack, StatePanel, SyncChip, useToast, WalletEntry, type StagePart } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, useCorners, usePalette, useTextScale } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { InvestIntro } from "../plus/Intros";
import { Sheet } from "../storefront/controls";
import { financialDeposit, limitedHome, stoppedHome } from "./gate";
import { pendingDecisionsNote, positionsCount, requestsCount, WALLET_NAME } from "./labels";
import { EntryRow, Line, LoadProblem, money, Panel, rtl, SectionTitle, spokenMoney, StaleNote } from "./parts";
import type { InvestRoute } from "./routes";
import { useForeground, useInvestGate, useInvestHide } from "./session";
import type { OpenHome } from "./types";
import { progressModel } from "./view";

const softIn = { animationName: { from: { opacity: 0.4 }, to: { opacity: 1 } }, animationDuration: 180, animationTimingFunction: "ease-out" } as const;
const stageTones: StagePart["tone"][] = ["idle", "info", "gold", "done"];

/** «محفظة استثماراتي» with its own visibility switch, available balance and pending confirmations. */
export function WalletCard({ home, hidden, hideForced, onToggleHide, sync, onPending }: {
  home: OpenHome; hidden: boolean; hideForced: boolean; onToggleHide: () => void; sync: "fresh" | "refreshing" | "stale"; onPending: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const toast = useToast();
  const wallet = home.wallet;
  const pending = wallet.pending_deposit_count > 0;
  const asOf = home.as_of ? formatDate(home.as_of).split(" · ")[1] : "";
  const Visibility = hidden ? EyeOff : Eye;
  const toggle = <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "إظهار مبالغ المحفظة" : "إخفاء مبالغ المحفظة"}
    style={({ pressed }) => [styles.eye, pressed && { opacity: 0.75 }]} hitSlop={5}
    onPress={() => {
      if (hideForced) toast.show({ title: "المبالغ مخفية من إعدادات «حسابي»", message: "أظهريها من هناك لتظهر هنا أيضاً.", meaning: "info" });
      else onToggleHide();
    }}>
    <Visibility size={19} color="white" aria-hidden />
  </Pressable>;
  return <PlusScene scene="invest" testID="invest-wallet-card" title={WALLET_NAME} overlay={toggle}
    extra={pending || sync !== "fresh" ? <>
        {sync !== "fresh" && <View style={[rtl, { marginTop: space.sm }]}>
          <SyncChip onDark testID="invest-sync" state={sync}
            label={sync === "refreshing" ? "جارٍ التحديث" : asOf ? `آخر نسخة وصلت · ${asOf}` : "آخر نسخة وصلت"} />
        </View>}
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
    </> : undefined}>
    <SceneAmount value={wallet.available} size={26} hidden={hidden} currency={home.currency} testID="invest-available"
      label={`الرصيد المتاح في ${WALLET_NAME}: ${spokenMoney(wallet.available, home.currency, hidden)}`} />
    <Txt kind="caption" tone="onHero">الرصيد المتاح للمشاركة والتحويل</Txt>
    {wallet.withdrawable !== wallet.available && (
      <Txt kind="caption" tone="onHero" testID="invest-withdrawable">يمكن تحويله إلى الرصيد المالي الآن: {money(wallet.withdrawable, home.currency, hidden)}</Txt>
    )}
  </PlusScene>;
}

function WalletActions({ items }: { items: QuickActionItem[] }) {
  const c = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  return <View style={[rtl, { gap: 4, alignItems: "flex-start" }]}>
    {items.map((item) => <Pressable key={item.key} accessibilityRole="button" testID={item.testID}
      accessibilityState={{ disabled: !!item.disabled }} disabled={item.disabled} onPress={item.onPress} accessibilityHint={item.hint}
      accessibilityLabel={item.label + (item.badge ? `، ${item.badge}` : "")} style={[styles.item, item.disabled && { opacity: 0.58 }]}>
      {({ pressed }) => <>
        <Animated.View style={[styles.glyph, item.accent && { backgroundColor: c.brand, borderColor: c.brand },
          { transform: [{ scale: pressed && !reduced ? 0.96 : 1 }], transitionDuration: reduced ? 0 : 140, transitionProperty: "transform", opacity: pressed ? 0.8 : 1 }]}>
          {item.icon(item.accent ? c.onBrand : c.brand)}
          {!!item.badge && <View style={styles.badge}><Txt kind="caption" style={styles.count}>{item.badge > 99 ? "99+" : item.badge}</Txt></View>}
        </Animated.View>
        <Txt kind="caption" style={styles.itemLabel}>{item.label}</Txt>
      </>}
    </Pressable>)}
  </View>;
}

const figures = [
  { id: "active-principal", field: "active_principal", icon: Sprout, label: "رأس المال النشط", note: "قيمة القطع المموّلة التي لم يُستردّ أصلها بعد." },
  { id: "held", field: "held", icon: Lock, label: "محجوز لاكتتاب", note: "قيمة حصص تنتظر تفعيل الفرصة." },
  { id: "recovered", field: "recovered_principal", icon: RotateCcw, label: "الأصل المسترد", note: "ما عاد من أصل استثماراتكِ وأضيف للمتاح." },
  { id: "profit", field: "realized_profit", icon: TrendingUp, label: "الربح المحقق", note: "ربح ما سُوّي من المبيعات وأضيف للمتاح." },
] as const;

function InvestmentFigures({ home, hidden, onPositions }: { home: OpenHome; hidden: boolean; onPositions: () => void }) {
  const c = usePalette();
  const styles = useStyles();
  const scale = useTextScale();
  const [open, setOpen] = useState(false);
  const close = useRef<(() => void) | null>(null);
  const follow = useRef(false);
  const show = () => setOpen(true);
  const { wallet, currency } = home;
  const { width, fontScale } = useWindowDimensions();
  const longAmount = figures.some(({ field }) => money(wallet[field], currency, hidden).length * 11 * fontScale * scale > width / 2 - 51);
  const stack = scale * fontScale > 1.1 || longAmount;
  return <View style={{ gap: space.sm }}>
    <SectionTitle title="تفاصيل استثماراتي" action={
      <Pressable testID="invest-explain" style={({pressed})=>pressed&&{opacity:.63}} accessibilityRole="button" onPress={show} hitSlop={8}>
        <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>كيف تُحسب؟</Txt>
      </Pressable>} />
    <View testID="invest-details" style={styles.stats}>
      {figures.map(({ id, field, icon: Icon, label, note }) =>
        <Pressable key={id} testID={"invest-" + id} accessibilityRole="button" onPress={show}
          accessibilityLabel={`${label}: ${spokenMoney(wallet[field], currency, hidden)}. ${note}`} accessibilityHint="كيف تُحسب الأرقام؟"
          style={({ pressed }) => [styles.stat, stack && { flexBasis: "100%" }, pressed && { backgroundColor: c.surfaceAlt }]}>
          <View style={[rtl, { gap: 6 }]}>
            <Icon size={16} color={field === "held" ? c.goldInk : c.brand} aria-hidden />
            <Txt kind="caption" tone="soft" style={{ flex: 1 }}>{label}</Txt>
          </View>
          <Txt numeric tone={field === "realized_profit" ? "brand" : "ink"}
            style={{ fontSize: Math.round(18 * scale), lineHeight: Math.round(27 * scale), fontFamily: font.bold }}>
            {money(wallet[field], currency, hidden)}
          </Txt>
        </Pressable>)}
    </View>
    {open && <Sheet title="تفاصيل استثماراتي" closeRef={close} onClose={() => {
      setOpen(false);
      if (follow.current) { follow.current = false; onPositions(); }
    }} footer={<Button title="عرض مشاركاتي" onPress={() => { follow.current = true; close.current?.(); }} />}>
      <View testID="invest-explanation" style={{ gap: space.md }}>
        {figures.map(({ field, label, note }) => <Line key={field} label={label} value={money(wallet[field], currency, hidden)} note={note} />)}
        <Panel tone="soft"><Txt kind="small">هذه مؤشرات للمتابعة فقط. لا تُضاف إلى المتاح مرة أخرى.</Txt></Panel>
      </View>
    </Sheet>}
  </View>;
}

export type HubProps = {
  home: OpenHome; hidden: boolean; hideForced: boolean; onToggleHide: () => void; stale: boolean; refreshing: boolean; onRetry: () => void;
  onOpen: (route: InvestRoute) => void;
};

/** The hub's content (the wallet, the entries, the details, the destinations), for a scroll view its host provides. */
export function Hub({ home, hidden, hideForced, onToggleHide, stale, refreshing, onRetry, onOpen }: HubProps) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const { wallet, features } = home;
  // No longer eligible, or the section is stopped, and she still has money here: she follows what is hers and moves
  // the available money out; nothing that brings new money in is offered (the server refuses it anyway).
  const limited = limitedHome(home);
  const stopped = stoppedHome(home);
  const canDeposit = !limited && (financialDeposit(home) || features.cash_deposit || features.shamcash);
  const pieces = progressModel(home.positions ? {
    waiting: home.positions.pieces_waiting, reserved: home.positions.pieces_reserved,
    awaiting_settlement: home.positions.pieces_awaiting_settlement, settled: home.positions.pieces_settled,
  } : null);
  return (
    <Animated.View testID="invest-hub" style={[{ gap: 14 }, !reduced && softIn]}>
      <WalletCard home={home} hidden={hidden} hideForced={hideForced} onToggleHide={onToggleHide} sync={stale ? "stale" : refreshing ? "refreshing" : "fresh"}
        onPending={() => onOpen({ k: "deposits" })} />
      <WalletActions items={[
        // A limited hub has no deposit at all (it is not shown disabled: nothing new is on offer there).
        ...(limited ? [] : [{ key: "deposit", label: "إيداع", accent: true, testID: "invest-action-deposit", disabled: !canDeposit, hint: canDeposit ? undefined : "الإيداع غير متاح حالياً",
          icon: (ink: string) => <ArrowDownToLine size={21} color={ink} strokeWidth={2} />, onPress: () => onOpen({ k: "depositNew" }) }]),
        { key: "transfer", label: limited ? "تحويل إلى رصيدي" : "تحويل", testID: "invest-action-transfer", disabled: !features.transfers, hint: features.transfers ? undefined : "التحويل الداخلي غير متاح حالياً",
          icon: (ink) => <ArrowLeftRight size={21} color={ink} strokeWidth={2} />, onPress: () => onOpen(limited ? { k: "transfer", direction: "to_wallet" } : { k: "transfer" }) },
        { key: "statement", label: "السجل", testID: "invest-action-statement", icon: (ink) => <ReceiptText size={21} color={ink} strokeWidth={2} />, onPress: () => onOpen({ k: "statement" }) },
        { key: "deposits", label: "طلبات الإيداع", testID: "invest-action-deposits", badge: wallet.pending_deposit_count || undefined,
          icon: (ink) => <ClipboardList size={21} color={ink} strokeWidth={2} />, onPress: () => onOpen({ k: "deposits" }) },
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
      <InvestmentFigures home={home} hidden={hidden} onPositions={() => onOpen({ k: "positions" })} />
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
  cardFace: { padding: space.lg, minHeight: 158 },
  eye: { position: "absolute", left: 10, top: 10, backgroundColor: "rgba(8,47,40,0.68)", borderWidth: 1, borderColor: "rgba(255,255,255,0.36)",
    width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  item: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  glyph: { width: 49, height: 49, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: color.surface,
    borderWidth: 1, borderColor: color.line, boxShadow: "0 3px 7px rgba(21,61,42,0.03)" },
  itemLabel: { textAlign: "center", fontFamily: font.bold, fontSize: 12, maxWidth: "100%" },
  badge: { position: "absolute", left: -4, top: -3, minWidth: 20, minHeight: 20, borderRadius: 12, borderWidth: 1, borderColor: color.surface,
    paddingHorizontal: space.xs, alignItems: "center", justifyContent: "center", backgroundColor: color.danger },
  count: { color: color.surface, fontSize: 11, lineHeight: 17, fontFamily: font.bold },
  stats: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 1, borderRadius: 22, borderCurve: "continuous", overflow: "hidden",
    borderWidth: 1, borderColor: color.line, backgroundColor: color.line },
  stat: { flexBasis: "47%", minWidth: 123, flexGrow: 1, gap: 4, backgroundColor: color.surface, paddingVertical: 13, paddingHorizontal: 15 },
  pending: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm, marginTop: space.md, paddingTop: space.md, minHeight: touch,
    borderTopWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.28)" },
  pendingIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  skeletonCard: { backgroundColor: color.surfaceAlt, borderColor: color.line },
  skeletonTile: { flexBasis: "47%", flexGrow: 1, minWidth: 140, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface, padding: space.md, gap: 10 },
}));
