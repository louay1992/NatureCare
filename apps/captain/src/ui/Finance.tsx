import { useLiveRevision } from "../services/liveBus";
// «حسابي» as the captain's financial centre (3.4): what he owes now and how it formed, the day's ledger with the
// balance before and after every entry, receipts, and statements (PDF and Excel) — all from the one custody ledger.
// Since 2 December 2026 it reads like a bank's home screen (owner's request, direction A «بطاقة العهدة»), without a
// bank's language of ownership: the hero card says what is owed to the administration and splits it into available and
// reserved; four quick actions; the period's money in and out; the captain's own wages apart from the custody; and the
// ledger grouped by day with the balance after every entry. Colour follows the kind of an entry, never its direction
// (paying the administration is good news, not red).
//
// Motion map: the screen's blocks rise in turn on first sight (40–60ms apart); the NatureCare logo breathes in the hero
// while the very first numbers load and rests as a faint watermark after; the balance rolls to new values; the split bar
// grows from the right; the eye turns as it hides the amounts; the period pill slides and the summary dims while new
// numbers load (keeping its context); day groups fade in one after another; «كيف تكوّن؟» builds its waterfall step by
// step; the receipt's stamp draws itself. Route transitions own opacity so the financial blocks stay visible.
// Reduced motion lands everything at once.
import { FinanceWindow } from "./FinanceWindow";
import { CashMatch } from "./WorkSections";
import { countAr, ORDERS } from "../domain/arabic";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, FlatList, Modal, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from "react-native";
import { landRun, AnimatedLogo as KitLogo, DayHeader, FilterChips, Segmented, SplitBar, StateGlyph, SyncChip, Waterfall, type QuickActionItem } from "@naturecare/ui";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import { LinearGradient } from "expo-linear-gradient";
import { Pull, type Refresh } from "./motion";
import { Button, Card, Empty, Icon, RtlStrip, Sheet, StatusBadge, Text, useFit, useLetters, useMotion, useTheme, RollingNumber } from "./primitives";
import { sizeWithin, widthOf } from "./face";
import { useAnimatedValue } from "./animation";
import { AnimatedLogo } from "./AnimatedLogo";
import { SkeletonBlock, SummaryLoading } from "./Loading";
import { StateButton } from "./StateButton";
import { api } from "../services/api";
import { base64, statementHtml, statementName, statementXlsx } from "../services/exporters";
import { money } from "../domain/model";
import {
  balanced, clock, custodySteps, damascusDay, investSummary, ledgerIcon, ledgerKindChoices, shiftDay, statementKinds, stepsGap, when,
  type AccountOverview, type CustodyLog, type CustodyRow, type Round, type StatementDoc,
} from "../domain/operations34";
import type { PeerTransfer } from "../domain/peer-transfers";
import { activeLedgerFilters, clearLedgerFilter, type LedgerFilterKey } from "../domain/filter-chips";
import type { PaymentBreakdown } from "../domain/types";
import { balanceSplit } from "../domain/carrier-accounts";

type Period = "today" | "week" | "month" | "custom";
function range(p: Period, custom: { from: string; to: string }, today: string) {
  if (p === "today") return { from: today, to: today };
  if (p === "week") return { from: shiftDay(today, -6), to: today };
  if (p === "month") return { from: today.slice(0, 8) + "01", to: today };
  return custom;
}
const periodLabel: Record<Period, string> = { today: "اليوم", week: "آخر 7 أيام", month: "هذا الشهر", custom: "فترة مخصصة" };
const dayName = (d: string, today: string) => (d === today ? "اليوم" : d === shiftDay(today, -1) ? "أمس" : d);

/** Skeleton blocks that keep the layout of what is loading (shared kit sweep; still under reduced motion). */
function Skeleton({ h, w = "100%" }: { h: number; w?: number | `${number}%` }) {
  return <SkeletonBlock height={h} width={w} radius={14} />;
}

// Digits and references keep their own direction inside an Arabic line («#1043» never turns into «1043#»).
const iso = (text: string) => "⁨" + text + "⁩";
const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const dayDate = (day: string) => { const [, m, d] = day.split("-").map(Number); return `${d}/${m}`; };
const weekday = (day: string) => weekdays[new Date(day + "T12:00:00Z").getUTCDay()];
/** «اليوم · الأربعاء 2/12», «أمس · …», or the weekday and date. */
function dayTitle(day: string, today: string) {
  const name = day === today ? "اليوم" : day === shiftDay(today, -1) ? "أمس" : "";
  return (name ? name + " · " : "") + weekday(day) + " " + dayDate(day);
}
function refOf(r: Pick<CustodyRow, "peer_reference" | "order_no" | "request_no" | "deposit_no" | "exchange_no">) {
  if (r.exchange_no) return "تبديل " + iso("#" + r.exchange_no);
  return r.peer_reference ? iso(r.peer_reference) : r.order_no ? "طلب " + iso("#" + r.order_no) : r.request_no ? "قبض " + iso("#" + r.request_no)
    : r.deposit_no ? "إيداع " + iso("#" + r.deposit_no) : "";
}
/** The colour of an entry follows its kind, never its direction: settling with the administration is good news. */
function kindTone(kind: string, colors: ReturnType<typeof useTheme>["colors"]) {
  // Cash received for a wallet is money collected, like an order's; its correction is a correction.
  if (kind === "collection" || kind === "invest_deposit") return { ink: colors.info, fill: colors.infoFill };
  if (kind === "admin_payment") return { ink: colors.green, fill: colors.successFill };
  if (kind === "adjustment" || kind === "invest_deposit_reversal") return { ink: colors.warning, fill: colors.warningFill };
  return { ink: colors.primary, fill: colors.soft };
}
/** «+100,000 ل.س»: a left-to-right mark first, so a signed amount reads in the same order as the balance above it
 *  (sign, digits, currency), never with the sign drifting after the number. */
function signedText(sign: string, text: string) {
  // Zero carries no direction: «0 د.أ», never «−0 د.أ».
  return /^0(\D|$)/.test(text) ? "\u200e" + text : "\u200e" + sign + text;
}
export const signed = (n: number, m: (n: number) => string) => signedText(Number(n) > 0 ? "+" : "−", m(Math.abs(Number(n))));

// ───────── One ledger row: kind, amount, time, references, balance before → after ─────────
export function LedgerRow({ r, currency, m, onPress }: { r: CustodyRow; currency: string; m: (n: number) => string; onPress: () => void }) {
  const { colors, s } = useTheme();
  const up = Number(r.amount) > 0;
  const tone = kindTone(r.kind, colors);
  const ref = refOf(r);
  return (
    <Pressable
      testID={"ledger-row-" + r.seq}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}، ${up ? "زيادة" : "نقص"} ${m(Math.abs(r.amount))}، ${clock(r.at)}، الرصيد قبل ${m(r.before)} وبعد ${m(r.after)}`}
      onPress={onPress}
      style={({ pressed }) => [{ paddingVertical: 10, paddingHorizontal: 4, gap: 4, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.soft : "transparent" }]}
    >
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: tone.fill }}>
          <Icon name={ledgerIcon(r.kind)} size={17} color={tone.ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontWeight: "700" }}>{r.title}{r.party ? <Text style={[s.muted, { fontWeight: "400" }]}> · {r.party}</Text> : null}</Text>
          <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>{clock(r.at)} · {iso("#" + r.seq)}{ref ? " · " + ref : ""} · {up ? "زيادة العهدة" : "نقص العهدة"}</Text>
        </View>
        <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{signed(r.amount, m)}</Text>
      </View>
      <View style={[s.row, { gap: 6, paddingStart: 44 }]}>
        <Text style={[s.muted, { fontSize: 12, fontVariant: ["tabular-nums"] }]}>قبل {m(r.before)}</Text>
        <Icon name="back" size={12} color={colors.muted} />
        <Text style={{ fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>بعد {m(r.after)}</Text>
        <View style={{ flex: 1 }} />
        {/* Only the exception carries a badge; every live entry is approved. */}
        {r.scope === "shipping" && <StatusBadge label="رصيد الشحن" tone="info" icon="truck" />}
        {r.source === "backfill" && <StatusBadge label="مُرحّل" tone="neutral" />}
      </View>
    </Pressable>
  );
}

/** A ledger entry in the financial centre: kind, who, when, the amount and the balance after it. */
export function FeedRow({ r, m, onPress }: { r: CustodyRow; m: (n: number) => string; onPress: () => void }) {
  const { colors, s } = useTheme();
  const tone = kindTone(r.kind, colors);
  const ref = refOf(r);
  return (
    <Pressable testID={"feed-row-" + r.seq} accessibilityRole="button"
      accessibilityLabel={`${r.title}${ref ? "، " + ref : ""}${r.party ? "، " + r.party : ""}، ${Number(r.amount) > 0 ? "زيادة" : "نقص"} ${m(Math.abs(r.amount))}، ${clock(r.at)}، الرصيد بعدها ${m(r.after)}`}
      onPress={onPress}
      style={({ pressed }) => [s.row, { gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: pressed ? colors.soft : "transparent" }]}>
      <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: tone.fill }}>
        <Icon name={ledgerIcon(r.kind)} size={18} color={tone.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={[s.row, { gap: 8 }]}>
          <Text numberOfLines={2} style={{ fontWeight: "700", flex: 1 }}>{r.title}</Text>
          <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{signed(r.amount, m)}</Text>
        </View>
        <View style={[s.row, { gap: 8 }]}>
          <Text numberOfLines={2} style={[s.muted, { fontSize: 12, flex: 1 }]}>{clock(r.at)}{r.scope === "shipping" ? " · شحن" : ""}{ref ? " · " + ref : ""}{r.party ? " · " + r.party : ""}</Text>
          {r.source === "backfill" ? <StatusBadge label="مُرحّل" tone="neutral" /> : <Text style={[s.muted, { fontSize: 11, fontVariant: ["tabular-nums"] }]}>الرصيد {m(r.after)}</Text>}
        </View>
      </View>
    </Pressable>
  );
}

// ───────── Receipt of one entry: a ticket with a drawn approval stamp ─────────
export function EntryReceipt({ seq, currency, m, onClose, onOrder, onPeer }: { seq: number; currency: string; m: (n: number) => string; onClose: () => void; onOrder?: (id: string) => void; onPeer?: (id: string) => void }) {
  const { colors, s } = useTheme();
  const [e, setE] = useState<CustodyRow | null>(null), [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api.custodyEntry(seq).then((x) => alive && setE(x)).catch((x) => alive && setError((x as Error).message));
    return () => { alive = false; };
  }, [seq, attempt]);
  const row = (label: string, value: string, strong = false) => (
    <View style={s.row}><Text style={[s.muted, { flex: 1 }]}>{label}</Text><Text style={{ fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"] }}>{value}</Text></View>
  );
  const tone = e ? kindTone(e.kind, colors) : null;
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => { await Clipboard.setStringAsync(text); setCopied(true); setTimeout(() => setCopied(false), 1600); };
  // The ticket's actions stay pinned under it: open what the entry belongs to, or share the receipt.
  const actions = e && (
    <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
      {!!e.order_id && !e.kind.startsWith("exchange_") && onOrder && <View style={{ flex: 1, minWidth: 120 }}><StateButton testID="receipt-open-order" outline label="فتح الطلب" icon="eye" onPress={async () => { onClose(); onOrder(e.order_id!); }} /></View>}
      {!!e.peer_transfer_id && onPeer && <View style={{ flex: 1, minWidth: 120 }}><StateButton testID="receipt-open-peer" outline label="فتح التحويل" icon="cash" onPress={async () => { onClose(); onPeer(e.peer_transfer_id!); }} /></View>}
      <View style={{ flex: 1, minWidth: 120 }}>
        <StateButton label="مشاركة الإيصال" icon="share" doneLabel="تمت المشاركة" onPress={async () => {
          await Share.share({ message: `NatureCare · ${e.reference}\n${e.title}: ${Number(e.amount) > 0 ? "+" : "−"}${money(Math.abs(e.amount), currency)}\n${when(e.at)}\nقبل ${money(e.before, currency)} · بعد ${money(e.after, currency)}\n${e.why}` });
        }} />
      </View>
    </View>
  );
  return (
    <Sheet edge title="إيصال الحركة" onClose={onClose} footer={actions || undefined}>
      {!e && !error && <View style={{ gap: 10 }}><Skeleton h={120} /><Skeleton h={28} w="60%" /><Skeleton h={90} /></View>}
      {!!error && (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>
          <StateButton outline label="إعادة المحاولة" onPress={async () => { setError(""); setAttempt((n) => n + 1); }} />
        </View>
      )}
      {e && tone && (
        <View testID="entry-receipt" style={{ gap: 0 }}>
          {/* The ticket's head: what moved, how much, and the approval stamp drawing itself. */}
          <View style={[s.card, { alignItems: "center", gap: 6, borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingVertical: 18 }]}>
            <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: tone.fill }}>
              <Icon name={ledgerIcon(e.kind)} size={24} color={tone.ink} />
            </View>
            <Text style={{ fontWeight: "700" }}>{e.title}{e.exchange_no ? " " + iso("#" + e.exchange_no) : e.order_no ? " " + iso("#" + e.order_no) : ""}</Text>
            <Text style={{ fontWeight: "700", fontSize: 30, lineHeight: 44, fontVariant: ["tabular-nums"] }}>{signed(e.amount, m)}</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>{when(e.at)}</Text>
            <View style={[s.row, { gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: e.backfilled ? colors.soft : colors.successFill }]}>
              {e.backfilled ? <Icon name="undo" size={14} color={colors.muted} /> : <StateGlyph meaning="done" size={18} />}
              <Text style={{ fontSize: 12, fontWeight: "700", color: e.backfilled ? colors.muted : colors.green }}>{e.backfilled ? "مُرحّلة من السجل السابق" : "معتمدة"}</Text>
            </View>
          </View>
          {/* The tear line: two notches and a dashed rule. */}
          <View style={{ height: 18, justifyContent: "center", backgroundColor: colors.card }}>
            {/* Notches the colour of the sheet behind the ticket, so they read as cuts. */}
            <View style={{ position: "absolute", right: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg }} />
            <View style={{ position: "absolute", left: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg }} />
            <View style={{ marginHorizontal: 16, borderTopWidth: 1, borderStyle: "dashed", borderColor: colors.rule }} />
          </View>
          <View style={[s.card, { gap: 8, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTopWidth: 0 }]}>
            <View style={[s.notice, { backgroundColor: colors.soft }]}>
              <Text style={{ fontWeight: "700", fontSize: 13 }}>لماذا تغيّر رصيدي؟</Text>
              <Text>{e.why}</Text>
            </View>
            <View style={s.row}>
              <Text style={[s.muted, { flex: 1 }]}>رقم الحركة</Text>
              <Pressable testID="receipt-copy" accessibilityRole="button" accessibilityLabel={copied ? "نُسخ رقم الحركة" : "نسخ رقم الحركة " + (e.reference || "#" + e.seq)}
                onPress={() => void copy(e.reference || "#" + e.seq)} style={[s.row, { gap: 6, minHeight: 36, paddingHorizontal: 8, borderRadius: 12, backgroundColor: colors.soft }]}>
                <Icon name={copied ? "check" : "copy"} size={14} color={colors.primary} />
                <Text style={{ fontVariant: ["tabular-nums"] }}>{e.reference || "#" + e.seq}</Text>
              </Pressable>
            </View>
            {!!e.exchange_no && row("التبديل", "#" + e.exchange_no)}
            {!!e.order_no && row("الطلب", "#" + e.order_no)}
            {!!e.request_no && row("طلب القبض", "#" + e.request_no)}
            {!!e.deposit_no && row("إيداع المحفظة", "NC-DEP-" + e.deposit_no)}
            {!!e.peer_reference && row("التحويل بين الكباتن", e.peer_reference)}
            {!!e.party && row("الطرف", e.party)}
            {e.net != null && row("الصافي للمسوّقة", m(Number(e.net)))}
            {e.fee != null && row("الأجرة", m(Number(e.fee)))}
            <View style={s.hr} />
            {row("الرصيد قبل", m(e.before))}
            {row("الرصيد بعد", m(e.after), true)}
          </View>
        </View>
      )}
    </Sheet>
  );
}

// ───────── Day ledger ─────────
export function LedgerScreen({ currency, hidden, start, investDeposits = false, backLabel, onBack, onOrder, onPeer }: {
  currency: string; hidden: boolean; start?: { from?: string; to?: string; kind?: string | null }; backLabel?: string; onBack: () => void; onOrder?: (id: string) => void;
  onPeer?: (id: string) => void;
  /** The captain has wallet deposits (investment section): the kind filter offers them. */
  investDeposits?: boolean;
}) {
  const { colors, s } = useTheme();
  const [today] = useState(() => damascusDay());
  const [day, setDay] = useState(start?.from || today);
  const [to, setTo] = useState(start?.to || start?.from || today);
  const [kind, setKind] = useState<string | null>(start?.kind || null);
  const [dir, setDir] = useState<"in" | "out" | null>(null);
  const [search, setSearch] = useState("");
  const [desc, setDesc] = useState(true);
  const [log, setLog] = useState<CustodyLog | null>(null);
  const [rows, setRows] = useState<CustodyRow[]>([]);
  const [loading, setLoading] = useState(true), [more, setMore] = useState(false), [error, setError] = useState("");
  const [receipt, setReceipt] = useState<number | null>(null);
  const read = useRef(0);
  const m = useCallback((n: number) => (hidden ? "••••" : money(n, currency)), [hidden, currency]);
  const revision=useLiveRevision("money",!receipt&&to>=today&&rows.length<=50);
  const load = useCallback(async (offset = 0) => {
    const n = ++read.current;
    if (offset) setMore(true); else setLoading(true);
    setError("");
    try {
      const l = await api.custodyLog({ from: day, to, kind, direction: dir, search: search.trim(), desc, offset, limit: 50 });
      if (n !== read.current) return;
      setLog(l);
      setRows((old) => (offset ? [...old, ...l.rows] : l.rows));
    } catch (e) {
      if (n === read.current) setError((e as Error).message);
    } finally {
      if (n === read.current) { setLoading(false); setMore(false); }
    }
  }, [day, to, kind, dir, search, desc]);
  useEffect(() => {
    const t = setTimeout(() => void load(0), search ? 280 : 0);
    return () => clearTimeout(t);
  }, [load, search,revision]);
  const single = day === to;
  const filtered = !!(kind || dir || search.trim());
  // The kind and the direction as chips above the list: the kind rail scrolls sideways and «حسابي» opens the ledger
  // already filtered, so the chosen kind may be out of view. Removing one keeps the day, the search and the sort.
  const chips = activeLedgerFilters({ kind, dir });
  const unfilter = (key: LedgerFilterKey | "all") => { const next = clearLedgerFilter({ kind, dir }, key); setKind(next.kind); setDir(next.dir); };
  const go = (by: number) => { const d = shiftDay(day, by); if (d > today) return; setDay(d); setTo(d); };
  return (
    <FinanceWindow title="الحركات" backLabel={backLabel} onBack={onBack} inline testID="ledger-screen">
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.seq)}
        contentContainerStyle={[s.content, { gap: 0 }]}
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (log && rows.length < Number(log.filtered.count) && !more && !loading) void load(rows.length); }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            {/* Date: previous, today, next; a short strip of recent days as the calendar. */}
            <View style={[s.row, { gap: 8 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="اليوم السابق" onPress={() => go(-1)} style={s.iconButton}><Icon name="chev" size={18} /></Pressable>
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={{ fontWeight: "700", fontSize: 18 }}>{single ? dayName(day, today) : `${day} ← ${to}`}</Text>
                {single && day !== today && <Text style={[s.muted, { fontSize: 12 }]}>{day}</Text>}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="اليوم التالي" disabled={day >= today} onPress={() => go(1)}
                style={[s.iconButton, { opacity: day >= today ? 0.35 : 1, transform: [{ scaleX: -1 }] }]}><Icon name="chev" size={18} /></Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, flexDirection: "row-reverse" }}>
              {Array.from({ length: 14 }, (_, i) => shiftDay(today, -i)).map((d) => (
                <Pressable key={d} accessibilityRole="radio" accessibilityState={{ checked: single && d === day }} onPress={() => { setDay(d); setTo(d); }}
                  style={{ minWidth: 52, minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: single && d === day ? colors.action : colors.card, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={{ fontSize: 11, color: single && d === day ? "#fff" : colors.muted }}>{d === today ? "اليوم" : d.slice(5, 7) + "/" + d.slice(8)}</Text>
                  <Text style={{ fontWeight: "700", color: single && d === day ? "#fff" : colors.text }}>{Number(d.slice(8))}</Text>
                </Pressable>
              ))}
            </ScrollView>
            {loading && !log ? (
              <View style={{ gap: 8 }}><Skeleton h={96} /><Skeleton h={44} /></View>
            ) : log && (
              <Card style={{ gap: 8 }}>
                <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
                  {[["رصيد البداية", m(log.opening)], ["الزيادة", "+" + m(log.day.in)], ["النقص", "−" + m(log.day.out)], ["صافي التغير", (Number(log.day.net) >= 0 ? "+" : "−") + m(Math.abs(log.day.net))],
                    [log.current && single && day === today ? "الرصيد حتى الآن" : "رصيد النهاية", m(log.closing)]].map(([k, v]) => (
                    <View key={k} style={{ minWidth: "28%", flexGrow: 1 }}>
                      <Text style={[s.muted, { fontSize: 12 }]}>{k}</Text>
                      <Text testID={"ledger-" + k} style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v}</Text>
                    </View>
                  ))}
                </View>
                <Text style={[s.muted, { fontSize: 12 }]}>
                  {log.day.count} حركة · {balanced(log) ? "البداية + الزيادة − النقص = النهاية ✓" : "يُراجع الفرق مع الإدارة"} · آخر تحديث {clock(log.as_of)}
                </Text>
              </Card>
            )}
            <View style={[s.row, s.input, { backgroundColor: colors.bg, paddingVertical: 4 }]}>
              <Icon name="search" color={colors.muted} />
              <TextInput accessibilityLabel="بحث في الحركات" placeholder="رقم طلب أو حركة أو اسم" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch}
                style={{ flex: 1, textAlign: "right", minHeight: 44, color: colors.text }} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, flexDirection: "row-reverse" }}>
              {[[null, "كل الأنواع"], ...ledgerKindChoices(investDeposits || kind === "invest_deposit")].map(([k, label]) => (
                <Pressable key={String(k)} accessibilityRole="radio" accessibilityState={{ checked: kind === k }} onPress={() => setKind(k as string | null)}
                  style={[s.chip, { backgroundColor: kind === k ? colors.action : colors.card, borderWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ color: kind === k ? "#fff" : colors.text, fontSize: 13, fontWeight: "700" }}>{label}</Text>
                </Pressable>
              ))}
              {([["in", "زيادة"], ["out", "نقص"]] as const).map(([k, label]) => (
                <Pressable key={k} accessibilityRole="switch" accessibilityState={{ checked: dir === k }} onPress={() => setDir(dir === k ? null : k)}
                  style={[s.chip, { backgroundColor: dir === k ? colors.action : colors.card, borderWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ color: dir === k ? "#fff" : colors.text, fontSize: 13, fontWeight: "700" }}>{label}</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" accessibilityLabel={desc ? "الأحدث أولاً، اضغط للأقدم أولاً" : "الأقدم أولاً، اضغط للأحدث أولاً"} onPress={() => setDesc(!desc)}
                style={[s.chip, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}>
                <Icon name="swap" size={14} />
                <Text style={{ fontSize: 13, fontWeight: "700" }}>{desc ? "الأحدث أولاً" : "الأقدم أولاً"}</Text>
              </Pressable>
            </ScrollView>
            <FilterChips items={chips} onRemove={(key) => unfilter(key as LedgerFilterKey)} onClearAll={() => unfilter("all")} testID="ledger-active-filters" />
            {filtered && log && (
              <Text style={[s.muted, { fontSize: 12 }]}>
                النتائج المفلترة: {log.filtered.count} من {log.day.count} حركة · +{m(log.filtered.in)} / −{m(log.filtered.out)}. الرصيد قبل وبعد كل حركة من الدفتر الكامل.
              </Text>
            )}
            {!!error && (
              <View style={{ gap: 6 }}>
                <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>
                <StateButton outline label="إعادة المحاولة" onPress={() => load(0)} />
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => <LedgerRow r={item} currency={currency} m={m} onPress={() => setReceipt(item.seq)} />}
        ListEmptyComponent={!loading && !error ? (
          <Empty title={filtered ? "لا حركات مطابقة" : "لا حركات في هذا اليوم"} detail={log ? `الرصيد المرحّل: ${m(log.closing)}` : ""} />
        ) : undefined}
        ListFooterComponent={more ? <Skeleton h={60} /> : undefined}
      />
      {receipt !== null && <EntryReceipt seq={receipt} currency={currency} m={m} onClose={() => setReceipt(null)} onOrder={onOrder} onPeer={onPeer} />}
    </FinanceWindow>
  );
}

// ───────── Statements ─────────
const kindHint: Record<StatementDoc["kind"], string> = {
  all: "كل حركات العهدة في الفترة، مع الرصيد الافتتاحي والختامي",
  pickups: "طلبات القبض المسلّمة: صافي المسوّقات وأجرتك",
  payments: "ما سلّمته للإدارة في الفترة",
  wages: "أجور التوصيل والقبض، وليست جزءاً من العهدة",
};
// A read-only view of the selected period. Issuing a numbered document remains a separate explicit action.
function StatementPreview({from,to,kind,m,onEntry}:{from:string;to:string;kind:StatementDoc["kind"];m:(value:number)=>string;onEntry:(id:number)=>void}) {
  const {s,colors} = useTheme();
  const [summary,setSummary] = useState<AccountOverview | null>();
  const [retry,again] = useState(0);
  const revision = useLiveRevision("money",to>=damascusDay());
  useEffect(()=>{
    let active=true;
    void api.accountOverview(from,to).then(a=>{if(active)setSummary(a);},()=>{if(active)setSummary(null);});
    return ()=>{active=false;};
  },[from,to,retry,revision]);
  if(summary===undefined)return <SummaryLoading label="جارٍ إعداد المعاينة"/>;
  if(!summary)return <Pressable onPress={()=>{setSummary(undefined);again(n=>n+1);}} accessibilityRole="button" style={[s.row,{minHeight:48,gap:8}]}>
    <Icon name="refresh"/><Text style={{flex:1}}>تعذّرت المعاينة. أعد المحاولة</Text>
  </Pressable>;
  const a=summary;
  const lines:[string,string][]=kind==="wages"?[
    ["أجور التوصيل",m(a.wages.delivery)],["أجور القبض",m(a.wages.pickup)],["إجمالي الأجور",m(Number(a.wages.delivery)+Number(a.wages.pickup))],
  ]:kind==="payments"?[["التسديدات والمصاريف المعتمدة · "+a.payments.count,m(a.payments.total)]]:
    kind==="pickups"?[["للمسوّقات",m(a.pickups.net)],["أجورك",m(a.pickups.fees)],["خرج من العهدة",m(a.pickups.deducted)]]:
    [["بداية الفترة",m(a.opening)],["دخل",m(a.flow.in)],["خرج",m(a.flow.out)],["صافي التغيّر",signed(a.flow.net,m)],["نهاية الفترة",m(a.closing)]];
  const sample=a.recent.filter(x=>kind==="all"||(kind==="payments"&&x.kind==="admin_payment")||(kind==="pickups"&&x.kind==="pickup_payout")).slice(0,4);
  return <Rise>
    <View testID="statement-summary" style={[s.card,{gap:5,padding:12}]}>
      {lines.map(([label,value],i)=><View key={label} style={[s.row,{gap:6,flexWrap:"wrap"},i===lines.length-1&&i>0&&{borderTopWidth:1,borderColor:colors.rule,paddingTop:7}]}>
        <Text style={[s.muted,{flex:1,fontSize:14}]}>{label}</Text>
        <Text style={{fontWeight:"700",fontSize:i===lines.length-1?16:14,color:i===lines.length-1?colors.primary:colors.text}}>{value}</Text>
      </View>)}
    </View>
    {!!sample.length&&<View style={{gap:6,marginTop:8}}>
      <Text style={{fontWeight:"700"}}>أحدث حركات الفترة</Text>
      <View style={[s.card,{padding:0,gap:0}]}>{sample.map(x=><FeedRow key={x.seq} r={x} m={m} onPress={()=>onEntry(x.seq)}/>)}</View>
    </View>}
  </Rise>;
}

/** «كشف حساب» (redesigned 2 December 2026): the kind and the period as segmented choices (a real calendar for a custom
 *  period), a waiting state with the NatureCare logo while it is issued, then the statement as a document: its number
 *  (copyable), the four totals, its entries (the first twenty, the rest unfold), and PDF or Excel. */
export function StatementScreen({ currency, hidden, start, onBack, onLedger }: { onLedger?:(q:{from:string;to:string;kind?:string|null})=>void; currency: string; hidden: boolean; start?: StatementDoc["kind"]; onBack: () => void }) {
  const { colors, s } = useTheme();
  const [today] = useState(() => damascusDay());
  const [kind, setKind] = useState<StatementDoc["kind"]>(start || "all");
  const [period, setPeriod] = useState<Period>("today");
  const [custom, setCustom] = useState({ from: shiftDay(today, -6), to: today });
  const [picking, setPicking] = useState(false);
  const [doc, setDoc] = useState<StatementDoc | null>(null), [error, setError] = useState(""), [issuing, setIssuing] = useState(false);
  const [all, setAll] = useState(false), [copied, setCopied] = useState(false);
  const [receipt,setReceipt] = useState<number|null>(null);
  const r = range(period, custom, today);
  const m = (n: number) => (hidden ? "••••" : money(n, currency));
  const share = async (uri: string, mime: string) => {
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: doc?.reference });
  };
  const issue = async () => {
    setError(""); setIssuing(true); setAll(false);
    try { setDoc(await api.issueStatement(r.from, r.to, kind)); }
    catch (e) { setError((e as Error).message); throw e; }
    finally { setIssuing(false); }
  };
  const rangeText = r.from === r.to ? dayTitle(r.from, today) : `${weekday(r.from)} ${dayDate(r.from)} ← ${weekday(r.to)} ${dayDate(r.to)}`;
  const rows = doc ? (all ? doc.rows : doc.rows.slice(0, 20)) : [];
  return (
    <FinanceWindow title="كشف حساب" onBack={onBack} busy={issuing} backStep={picking?()=>setPicking(false):receipt!==null?()=>setReceipt(null):undefined}>
    <ScrollView contentContainerStyle={s.content} testID="statement-screen">
      <Rise>
        <View pointerEvents={issuing?"none":"auto"} style={{ gap: 8 }}>
          <Segmented maxInTrack={4} label="نوع الكشف" value={kind} onChange={(k) => { setKind(k); setDoc(null); }} options={statementKinds.map(([k, label]) => ({
            key: k, label: label.replace(/^كشف /, ""), accessibilityLabel: label, testID: "statement-kind-" + k,
          }))} />
          {kind!=="all"&&<Text style={[s.muted,{fontSize:13}]}>{kindHint[kind]}</Text>}
          <View style={[s.row, { gap: 8 }]}>
            <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, flex: 1 }}>الفترة</Text>
            {period === "custom" && (
              <Pressable accessibilityRole="button" accessibilityLabel="تعديل الفترة" onPress={() => setPicking(true)} style={[s.row, { gap: 4, minHeight: 36, paddingHorizontal: 8 }]}>
                <Icon name="calendar" size={14} color={colors.primary} />
                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>تعديل</Text>
              </Pressable>
            )}
            <Text style={[s.muted, { fontSize: 12 }]}>{rangeText}</Text>
          </View>
          <Segmented label="فترة الكشف" maxInTrack={4} value={period} onChange={(p) => { if (p === "custom") setPicking(true); else { setPeriod(p); setDoc(null); } }} options={[
            { key: "today", label: "اليوم" }, { key: "week", label: "7 أيام", accessibilityLabel: "آخر 7 أيام" },
            { key: "month", label: "الشهر", accessibilityLabel: "هذا الشهر" }, { key: "custom", label: "فترة", accessibilityLabel: "فترة مخصصة" },
          ]} />
        </View>
      </Rise>
      {!issuing&&!doc&&<StatementPreview key={r.from+r.to} from={r.from} to={r.to} kind={kind} m={m} onEntry={setReceipt}/>}
      {issuing && !doc && (
        <View style={[s.card, { alignItems: "center", gap: 8, paddingVertical: 24 }]}>
          <AnimatedLogo size={56} mode="wait" once="captain-wait" label="جارٍ إصدار الكشف" />
          <Text style={s.muted}>جارٍ إصدار الكشف…</Text>
        </View>
      )}
      {!!error && (
        <View style={[s.notice, { backgroundColor: colors.dangerFill, gap: 6 }]}>
          <Text accessibilityRole="alert" style={{ color: colors.red, fontWeight: "700" }}>{error}</Text>
          <StateButton outline label="إعادة المحاولة" onPress={issue} />
        </View>
      )}
      {doc && (
        <Rise>
          <View testID="statement-doc" style={[s.card, { gap: 10, padding: 0, overflow: "hidden" }]}>
            <View style={{ backgroundColor: colors.navy, padding: 16, gap: 6 }}>
              <View style={[s.row, { gap: 8 }]}>
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 17, flex: 1 }}>{statementKinds.find(([k]) => k === doc.kind)?.[1]}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={copied ? "نُسخ رقم الكشف" : "نسخ رقم الكشف " + doc.reference}
                  onPress={() => { void Clipboard.setStringAsync(doc.reference).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }); }}
                  hitSlop={8} style={[s.row, { gap: 6, minHeight: 36, paddingHorizontal: 10, borderRadius: 14, backgroundColor: "rgba(255,255,255,.16)" }]}>
                  <Icon name={copied ? "check" : "copy"} size={13} color="#fff" />
                  <Text style={{ color: "#fff", fontSize: 12, fontVariant: ["tabular-nums"] }}>{doc.reference}</Text>
                </Pressable>
              </View>
              <Text style={{ color: "rgba(255,255,255,.8)", fontSize: 13 }}>{doc.captain} · {rangeText} · {doc.currency}</Text>
            </View>
            <View style={{ paddingHorizontal: 16, gap: 10 }}>
              {doc.kind === "wages" ? (
                <View style={[s.row, { gap: 8 }]}><Text style={{ flex: 1, fontWeight: "700" }}>إجمالي الأجور</Text><Text style={{ fontWeight: "700", fontSize: 18, color: colors.green }}>{m(doc.total_in)}</Text></View>
              ) : (
                <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
                  {[["الافتتاحي", m(doc.opening)], ["الزيادات", signedText("+", m(doc.total_in))], ["النقص", signedText("−", m(doc.total_out))], ["الختامي", m(doc.closing)]].map(([k, v], i) => (
                    <View key={k} style={{ minWidth: "44%", flexGrow: 1, padding: 10, borderRadius: 14, backgroundColor: i === 3 ? colors.soft : colors.bg }}>
                      <Text style={[s.muted, { fontSize: 12 }]}>{k}</Text>
                      <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v}</Text>
                    </View>
                  ))}
                </View>
              )}
              <Text style={[s.muted, { fontSize: 12 }]}>{doc.rows.length} حركة</Text>
            </View>
            {doc.rows.length ? (
              <View style={{ borderTopWidth: 1, borderColor: colors.border }}>
                {rows.map((x, i) => {
                  const tone = kindTone(x.kind, colors);
                  return (
                    <View key={i} style={[s.row, { gap: 10, paddingHorizontal: 16, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: colors.border }]}>
                      <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: tone.fill }}><Icon name={ledgerIcon(x.kind)} size={15} color={tone.ink} /></View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "700" }}>{x.title}{x.exchange_no ? " " + iso("#" + x.exchange_no) : x.order_no ? " " + iso("#" + x.order_no) : x.request_no ? " " + iso("#" + x.request_no) : ""}</Text>
                        <Text style={[s.muted, { fontSize: 11 }]}>{dayDate(damascusDay(x.at))} · {clock(x.at)}</Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{signed(x.amount, m)}</Text>
                    </View>
                  );
                })}
                {doc.rows.length > 20 && (
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)}
                    style={[s.row, { justifyContent: "center", gap: 6, minHeight: 44, borderTopWidth: 1, borderColor: colors.border }]}>
                    <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>{all ? "إظهار أقل" : `عرض كل الحركات (${doc.rows.length})`}</Text>
                    <View style={{ transform: [{ rotate: all ? "180deg" : "0deg" }] }}><Icon name="chev" size={14} color={colors.primary} /></View>
                  </Pressable>
                )}
              </View>
            ) : (
              <Text style={[s.muted, { textAlign: "center", paddingBottom: 6 }]}>لا حركات في هذه الفترة.</Text>
            )}
            <View style={[s.row, { gap: 8, padding: 16, paddingTop: 4 }]}>
              <View style={{ flex: 1 }}>
                <StateButton testID="statement-pdf" label="PDF" icon="receipt" doneLabel="تم" onPress={async () => {
                  const { uri } = await Print.printToFileAsync({ html: statementHtml(doc), base64: false });
                  const target = FileSystem.cacheDirectory + statementName(doc, "pdf");
                  await FileSystem.moveAsync({ from: uri, to: target }).catch(() => {});
                  await share(target, "application/pdf").catch(() => share(uri, "application/pdf"));
                }} />
              </View>
              <View style={{ flex: 1 }}>
                <StateButton testID="statement-xlsx" outline label="Excel" icon="chart" doneLabel="تم" onPress={async () => {
                  const target = FileSystem.cacheDirectory + statementName(doc, "xlsx");
                  await FileSystem.writeAsStringAsync(target, base64(statementXlsx(doc)), { encoding: FileSystem.EncodingType.Base64 });
                  await share(target, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
                }} />
              </View>
            </View>
          </View>
        </Rise>
      )}
    </ScrollView>
      <View style={[s.sheetFooter,s.row,{gap:8,backgroundColor:colors.bg}]}>
        <View style={{flex:1.55}}><StateButton testID="statement-preview" label={doc ? "تحديث الكشف" : "إصدار الكشف"} icon="receipt" doneLabel="جاهز" onPress={issue} /></View>
        {onLedger&&<View style={{flex:1}}><Button outline disabled={issuing} label="السجل" icon="receipt" onPress={()=>onLedger({...r,kind:kind==="pickups"?"pickup_payout":kind==="payments"?"admin_payment":null})}/></View>}
      </View>
      {receipt!==null&&<EntryReceipt seq={receipt} currency={currency} m={m} onClose={()=>setReceipt(null)}/>}
      {picking && (
        <RangeSheet today={today} initial={period === "custom" ? custom : { from: r.from, to: r.to }} onClose={() => setPicking(false)}
          onApply={(x) => { setCustom(x); setPeriod("custom"); setPicking(false); setDoc(null); }} />
      )}
    </FinanceWindow>
  );
}

// ───────── The financial centre ─────────
/** A block of the screen rising into place once, `order` steps after the first (reduced motion: at once). */
/** The period by payment method: what reached the captain in cash and in his Sham Cash, and the door fees. Details
 *  (company amount and wages per method) unfold under it. Nothing here changes the custody. */
function PaymentBreakdownCard({ pay, m, open, onToggle }: { pay: PaymentBreakdown; m: (n: number) => string; open: boolean; onToggle: () => void }) {
  const { colors, s } = useTheme();
  const total = Math.max(1, Number(pay.totals.received));
  const cashShare = Number(pay.totals.cash) / total;
  return (
    <Card style={{ gap: 10 }}>
      <Pressable testID="payment-breakdown" accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={`طرق الدفع: نقداً ${m(pay.totals.cash)}، شام كاش ${m(pay.totals.shamcash)}`} onPress={onToggle} style={[s.row, { gap: 10, minHeight: 44 }]}>
        <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}><Icon name="wallet" size={20} color={colors.primary} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontWeight: "700" }}>طرق الدفع</Text>
          <Text style={[s.muted, { fontSize: 12 }]}>نقداً {m(pay.totals.cash)} · شام كاش {m(pay.totals.shamcash)}</Text>
        </View>
        {pay.awaiting > 0 && <StatusBadge label={`${pay.awaiting} بانتظار الدفع`} tone="warning" />}
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}><Icon name="chev" size={16} color={colors.primary} /></View>
      </Pressable>
      <View accessible accessibilityLabel={`نقداً ${Math.round(cashShare * 100)}٪`} style={{ height: 8, borderRadius: 4, backgroundColor: colors.infoFill, overflow: "hidden", flexDirection: "row-reverse" }}>
        <View style={{ width: `${Math.round(cashShare * 100)}%`, backgroundColor: colors.green }} />
      </View>
      {!!pay.totals.received_admin && <Text style={{ color: colors.green, fontWeight: "700" }}>وصل للإدارة مباشرة · {m(pay.totals.received_admin)}</Text>}
      {pay.totals.door_orders > 0 && <Text style={[s.muted, { fontSize: 12 }]}>لباب المنزل: {pay.totals.door_orders} طلب · أجور إضافية {m(pay.totals.door_fees)} ضمن أجورك</Text>}
      {open && pay.methods.filter((x) => x.orders > 0).map((x) => (
        <View key={x.method} testID={"payment-method-" + x.method} style={{ gap: 2, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border }}>
          <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
            <Text style={{ fontWeight: "700" }}>{x.label} · {x.orders} طلب</Text>
            <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{m(x.received)}</Text>
          </View>
          {!!x.received_admin && <Text style={s.muted}>لدى الإدارة مباشرة · {m(x.received_admin)}</Text>}
          <Text style={[s.muted, { fontSize: 12 }]}>للإدارة {m(x.company)} · أجورك {m(x.wages)}{x.door_fees > 0 ? ` (منها لباب المنزل ${m(x.door_fees)})` : ""}</Text>
        </View>
      ))}
      {open && <Text style={[s.muted, { fontSize: 12 }]}>ما استلمته في حسابك يُسدَّد كالنقد. الحوالات المدفوعة مباشرة للإدارة لا تدخل عهدتك.</Text>}
    </Card>
  );
}

function Rise({ order = 0, children }: { order?: number; children: React.ReactNode }) {
  const motion = useMotion();
  const a = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) return;
    const reveal = Animated.timing(a, { toValue: 1, duration: 300, delay: order * 50, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: Platform.OS !== "web", isInteraction: false });
    reveal.start();
    return () => reveal.stop();
  }, [a, motion, order]);
  return <Animated.View style={motion ? { transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] } : undefined}>{children}</Animated.View>;
}

/** The eye that hides the amounts: it turns and swaps between open and struck as the amounts hide or show. */
export function EyeToggle({ hidden, onPress }: { hidden: boolean; onPress: () => void }) {
  const { s } = useTheme();
  const motion = useMotion();
  const turn = useAnimatedValue(1);
  const was = useRef(hidden);
  useEffect(() => {
    if (was.current === hidden) return;
    was.current = hidden;
    if (!motion) return;
    turn.setValue(0);
    const land = () => turn.setValue(1);
    const stop = landRun(Animated.timing(turn, { toValue: 1, duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }), land, 220);
    return () => { stop(); land(); };
  }, [hidden, motion, turn]);
  return (
    <Pressable testID="toggle-amounts" accessibilityRole="switch" accessibilityState={{ checked: hidden }} accessibilityLabel={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"}
      onPress={onPress} style={[s.iconButton,{backgroundColor:"transparent",borderWidth:0}]}>
      <Animated.View style={{ opacity: turn, transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["-35deg", "0deg"] }) },
        { scale: turn.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }}>
        <Icon name={hidden ? "eyeoff" : "eye"} color="#fff" size={20} />
      </Animated.View>
    </Pressable>
  );
}

/** A summary line: icon, title, detail, the amount, and a chevron to the entries behind it. */
function MoneyLine({ icon, title, detail, value, onPress, testID }: { icon: string; title: string; detail: string; value: string; onPress: () => void; testID?: string }) {
  const { colors, s } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`${title}: ${value}. ${detail}`} onPress={onPress}
      style={({ pressed }) => [s.row, { gap: 12, minHeight: 58, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: pressed ? colors.soft : "transparent" }]}>
      <View style={{ width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}><Icon name={icon} size={18} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={[s.row, { gap: 8 }]}>
          <Text numberOfLines={2} style={{ fontWeight: "700", flex: 1 }}>{title}</Text>
          <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{value}</Text>
        </View>
        <Text numberOfLines={3} style={[s.muted, { fontSize: 12 }]}>{detail}</Text>
      </View>
      <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={16} color={colors.muted} /></View>
    </Pressable>
  );
}

// ───────── Custom period: two dates on a month calendar (weeks start on Saturday) ─────────
const weekHead = ["س", "ح", "ن", "ث", "ر", "خ", "ج"];
const monthNames = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000) + 1;
function RangeSheet({ today, initial, onApply, onClose }: { today: string; initial: { from: string; to: string }; onApply: (r: { from: string; to: string }) => void; onClose: () => void }) {
  const { colors, s } = useTheme();
  const [month, setMonth] = useState(initial.to.slice(0, 7));
  const [from, setFrom] = useState<string | null>(initial.from), [to, setTo] = useState<string | null>(initial.to);
  const [y, mo] = month.split("-").map(Number);
  const first = `${month}-01`;
  const offset = (new Date(first + "T12:00:00Z").getUTCDay() + 1) % 7;
  const count = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  const shiftMonth = (by: number) => { const d = new Date(Date.UTC(y, mo - 1 + by, 1)); setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`); };
  const pick = (d: string) => {
    if (!from || to) { setFrom(d); setTo(null); }
    else if (d < from) setFrom(d);
    else setTo(daysBetween(from, d) > 366 ? shiftDay(from, 365) : d);
  };
  const end = to || from;
  const weekStart = shiftDay(today, -((new Date(today + "T12:00:00Z").getUTCDay() + 1) % 7));
  const lastMonthEnd = shiftDay(today.slice(0, 8) + "01", -1);
  const quick: [string, string, string][] = [
    ["أمس", shiftDay(today, -1), shiftDay(today, -1)], ["هذا الأسبوع", weekStart, today],
    ["الشهر الماضي", lastMonthEnd.slice(0, 8) + "01", lastMonthEnd], ["آخر 30 يوماً", shiftDay(today, -29), today],
  ];
  return (
    <Sheet edge title="اختر الفترة" onClose={onClose} footer={
      <View style={{ gap: 8 }}>
        <View style={[s.row, { gap: 8 }]}>
          {[["من", from], ["إلى", end]].map(([k, v]) => (
            <View key={k as string} style={{ flex: 1, backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={[s.muted, { fontSize: 11 }]}>{k}</Text>
              <Text style={{ fontWeight: "700" }}>{v ? `${weekday(v as string)} ${dayDate(v as string)}${v === today ? " (اليوم)" : ""}` : "—"}</Text>
            </View>
          ))}
        </View>
        <Button testID="range-apply" label={from && end ? `اعتماد الفترة · ${daysBetween(from, end)} ${daysBetween(from, end) === 1 ? "يوم" : daysBetween(from, end) === 2 ? "يومان" : "أيام"}` : "اختر يوم البداية"}
          icon="check" disabled={!from} onPress={() => from && onApply({ from, to: end! })} />
      </View>
    }>
      <RtlStrip fade={colors.bg} contentContainerStyle={[s.row, { gap: 8 }]}>
        {quick.map(([label, a, b]) => {
          const on = from === a && end === b;
          return (
            <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => { setFrom(a); setTo(b); setMonth(b.slice(0, 7)); }}
              style={({ pressed }) => [s.chip, { minHeight: 40, borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.soft : colors.card, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
              <Text style={{ fontSize: 13, fontWeight: on ? "700" : "400" }}>{label}</Text>
            </Pressable>
          );
        })}
      </RtlStrip>
      <View style={[s.row, { gap: 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="الشهر السابق" onPress={() => shiftMonth(-1)} style={s.iconButton}>
          <View style={{ transform: [{ rotate: "-90deg" }] }}><Icon name="chev" size={18} /></View>
        </Pressable>
        <Text accessibilityRole="header" style={{ flex: 1, textAlign: "center", fontWeight: "700" }}>{monthNames[mo - 1]} {y}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="الشهر التالي" disabled={month >= today.slice(0, 7)} onPress={() => shiftMonth(1)}
          style={[s.iconButton, { opacity: month >= today.slice(0, 7) ? 0.35 : 1 }]}>
          <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={18} /></View>
        </Pressable>
      </View>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        {weekHead.map((d) => <Text key={d} style={[s.muted, { width: `${100 / 7}%`, textAlign: "center", fontSize: 12 }]}>{d}</Text>)}
      </View>
      <View testID="range-calendar" style={{ flexDirection: "row-reverse", flexWrap: "wrap" }}>
        {cells.map((d, i) => {
          if (!d) return <View key={"x" + i} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const future = d > today, edge = d === from || d === end, inside = !!from && !!end && d > from && d < end;
          return (
            <Pressable key={d} testID={"range-day-" + d} accessibilityRole="button" accessibilityLabel={`${weekday(d)} ${dayDate(d)}`} accessibilityState={{ selected: edge || inside, disabled: future }}
              disabled={future} onPress={() => pick(d)} style={{ width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" }}>
              {(inside || (edge && from !== end)) && <View style={{ position: "absolute", top: 6, bottom: 6, left: d === end && from !== end ? "50%" : 0, right: d === from && from !== end ? "50%" : 0, backgroundColor: colors.soft }} />}
              <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: edge ? colors.action : "transparent",
                borderWidth: d === today && !edge ? 1 : 0, borderColor: colors.primary }}>
                <Text style={{ fontWeight: edge ? "700" : "400", color: edge ? "#fff" : future ? colors.muted : colors.text, opacity: future ? 0.45 : 1, fontVariant: ["tabular-nums"] }}>{Number(d.slice(8))}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={[s.muted, { fontSize: 12 }]}>لا تواريخ بعد اليوم. أطول فترة سنة.</Text>
    </Sheet>
  );
}

/** The fixed lines of «كيف تكوّن هذا المبلغ؟», by step. */
const waterfallLabels: Record<string, string> = {
  opening: "رصيدك في بداية الفترة", orders: "+ تحصيل الطلبات المسلّمة", pickups: "− صرف طلبات القبض (الصافي + الأجرة)", payments: "− ما سلّمته للإدارة",
  exchange_fees: "− أجور التبديل",
  telecom: "± خدمات الاتصالات", fees: "− أجور طلبات مدفوعة من الرصيد", reward_fees: "− أجور توصيل الجوائز", peer_in: "+ تحويلات الكباتن الواردة", peer_out: "− تحويلات الكباتن الصادرة", adjust: "± تسويات ومرتجعات",
};
type FeedKind = "all" | "collection" | "pickup_payout" | "admin_payment" | "peer" | "invest" | "exchange";
const feedKinds: [FeedKind, string][] = [["all", "الكل"], ["collection", "تحصيل"], ["pickup_payout", "صرف قبض"], ["admin_payment", "تسديد"], ["peer", "تحويلات"], ["exchange", "تبديل"]];
/** Offered only to a captain who has wallet deposits (investment section): the entries and their corrections. */
const investFeedKind: [FeedKind, string] = ["invest", "إيداعات"];
const FEED_LIMIT = 30;

export function FinanceCenter({ captain, currency, hidden, refresh, pickupsOpen = 0, investOpen = 0, onToggleHidden, onLedger, onStatement, onRound, onPickups, onPeer, onOrder, onPeerTransfer, onInvestDeposits, onShippingAccounts, onPaymentRequest, onTelecom, onIncentives }: {
  onTelecom?: () => void;
  captain: string; currency: string; hidden: boolean; refresh?: Refresh; pickupsOpen?: number;
  /** «إيداعات المحفظة»: present only when the captain has that task; `investOpen` is how many wait for him. */
  onInvestDeposits?: () => void; investOpen?: number;
  /** From a receipt: the order or the peer transfer the entry belongs to. */
  onOrder?: (id: string) => void; onPeerTransfer?: (id: string) => void;
  onToggleHidden: () => void; onLedger: (q: { from?: string; to?: string; kind?: string | null }) => void;
  onStatement: (kind?: StatementDoc["kind"]) => void; onRound: () => void; onPickups: () => void;
  onPeer?: () => void;
  /** «الشحن والتسوية»: his accounts with the shipping companies (a captain who runs shipping areas). */
  onShippingAccounts?: () => void;
  /** «تسجيل دفعة»: a transfer to the company or a work expense, confirmed by the administration. */
  onPaymentRequest?: () => void;
  /** «حوافز التوصيل»: this month's tier and amount, with the orders that move it. */
  onIncentives?: () => void;
}) {
  const { colors, s } = useTheme();
  const [today] = useState(() => damascusDay());
  const [period, setPeriod] = useState<Period>("today");
  const [custom, setCustom] = useState({ from: shiftDay(today, -6), to: today });
  const [picking, setPicking] = useState(false);
  const [o, setO] = useState<AccountOverview | null>(null), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [log, setLog] = useState<CustodyLog | null>(null), [logError, setLogError] = useState("");
  const [pending, setPending] = useState<PeerTransfer[]>([]), [round, setRound] = useState<Round | null>(null);
  const [kind, setKind] = useState<FeedKind>("all");
  const [how, setHow] = useState(false), [receipt, setReceipt] = useState<number | null>(null);
  // Door delivery and Sham Cash (20261202150000): the period's delivered orders by payment method (optional).
  const [pay, setPay] = useState<PaymentBreakdown | null>(null), [payOpen, setPayOpen] = useState(false);
  const r = useMemo(() => range(period, custom, today), [period, custom, today]);
  const read = useRef(0);
  const m = useCallback((n: number) => (hidden ? "••••" : money(n, currency)), [hidden, currency]);
  const load = useCallback(async () => {
    const n = ++read.current;
    setLoading(true);
    setError("");
    setLogError("");
    try { const x = await api.accountOverview(r.from, r.to); if (n === read.current) setO(x); }
    catch (e) { if (n === read.current) setError((e as Error).message); }
    finally { if (n === read.current) setLoading(false); }
    if(n!==read.current)return;
    api.custodyLog({ from: r.from, to: r.to, desc: true, limit: FEED_LIMIT }).then((x) => { if (n === read.current) setLog(x); })
      .catch((e) => { if (n === read.current) setLogError((e as Error).message); });
    // Optional on older servers: pending transfers and the last round only add context. Pending transfers are read
    // whatever the transfer shortcut shows, so a reserved amount on the card always has its entries under «معلّقة».
    api.peerPage({ kind: "cash", direction: "outgoing", status: "pending" }).then((x) => { if (n === read.current) setPending(x.rows || []); }).catch(() => {});
    api.rounds().then((x) => { if (n === read.current) setRound(x?.[0] || null); }).catch(() => {});
    api.paymentBreakdown(r.from, r.to).then((x) => { if (n === read.current) setPay(x ?? null); }).catch(() => {});
  }, [r]);
  const revision=useLiveRevision("money");
  useEffect(() => {
    const sequence=read;
    let alive=true;
    queueMicrotask(() => { if(alive)void load() });
    return ()=>{alive=false;sequence.current++};
  }, [load,revision]);
  const maxDay = Math.max(1, ...(o?.days || []).map((d) => d.delivered));
  const rangeText = r.from === r.to ? dayTitle(r.from, today) : `${dayDate(r.from)} ← ${dayDate(r.to)}`;
  const syncState: "fresh" | "refreshing" | "stale" = loading ? "refreshing" : error && o ? "stale" : "fresh";
  const syncLabel = !o ? "جارٍ التحميل" : syncState === "refreshing" ? "جارٍ التحديث" : syncState === "stale" ? "آخر قيم محفوظة · " + clock(o.as_of) : "محدّث " + clock(o.as_of);
  // The ledger, grouped by Damascus day; a day's net only when all its entries are on screen.
  const groups = useMemo(() => {
    const rows = (log?.rows || []).filter((x) => kind === "all" || (kind === "exchange" ? x.kind.startsWith("exchange_") : kind === "peer" ? x.kind.startsWith("peer_") : kind === "invest" ? x.kind.startsWith("invest_deposit") : x.kind === kind));
    const out: { day: string; rows: CustodyRow[] }[] = [];
    for (const x of rows) {
      const d = damascusDay(x.at);
      if (out.at(-1)?.day !== d) out.push({ day: d, rows: [] });
      out.at(-1)!.rows.push(x);
    }
    return out;
  }, [log, kind]);
  const truncated = (log?.rows.length || 0) >= FEED_LIMIT;
  // Two balances (owner, 5 December 2026): delivery orders and shipping orders, each owed to the administration.
  const split = balanceSplit(o);
  // Closed today: the hour stands under it with the check. Before that the button speaks for itself.
  const closedAt = round && damascusDay(round.created_at || round.period_to) === damascusDay() ? clock(round.created_at || round.period_to) : "";
  // Four in view (the round, a payment, the statement and «المزيد»), the rest under «المزيد» (owner's review, 9 December
  // 2026). Each destination keeps the name and the icon it has in «الأقسام والإعدادات».
  const actions: QuickActionItem[] = [
    { key: "round", testID: "close-round", label: "إغلاق الجولة", accent: true, caption: closedAt ? "أُغلقت " + closedAt : undefined, captionDone: !!closedAt, icon: (c) => <Icon name="lock" size={22} color={c} />, onPress: onRound },
    // What he paid towards his balance (cash, postal, Sham Cash) or spent for the work: first, it is what lowers it.
    ...(onPaymentRequest ? [{ key: "pay", testID: "quick-payment-request", label: "تسجيل دفعة", icon: (c: string) => <Icon name="payout" size={22} color={c} />, onPress: onPaymentRequest }] : []),
    { key: "statement", testID: "shortcut-كشف حساب", label: "كشف حساب", icon: (c) => <Icon name="receipt" size={22} color={c} />, onPress: () => onStatement("all") },
    { key: "pickups", testID: "quick-pickups", label: "طلبات القبض", badge: pickupsOpen, icon: (c) => <Icon name="handcash" size={22} color={c} />, onPress: onPickups },
    // Cash coming in for a wallet: beside the pickups (cash going out), with its own mark.
    ...(onInvestDeposits ? [{ key: "invest", testID: "quick-invest-deposits", label: "إيداعات المحفظة", badge: investOpen, icon: (c: string) => <Icon name="walletin" size={22} color={c} />, onPress: onInvestDeposits }] : []),
    ...(onPeer ? [{ key: "peer", testID: "finance-peer-transfer", label: "تحويل لكابتن", icon: (c: string) => <Icon name="swap" size={22} color={c} />, onPress: onPeer,
      disabled: !!o && Number(o.peer_available ?? o.balance) <= 0, hint: "لا مبلغ متاح للتحويل الآن" }] : []),
    // His accounts with the shipping companies: only for a captain with a shipping balance (two balances below).
    ...(onShippingAccounts && split ? [{ key: "shipping", testID: "quick-shipping-accounts", label: "الشحن والتسوية", icon: (c: string) => <Icon name="truck" size={22} color={c} />, onPress: onShippingAccounts }] : []),
    ...(onTelecom ? [{ key: "telecom", testID: "quick-telecom", label: "خدمات الاتصالات", icon: (c: string) => <Icon name="phone" size={22} color={c} />, onPress: onTelecom }] : []),
    ...(onIncentives ? [{ key: "incentives", testID: "quick-incentives", label: "حوافز التوصيل", icon: (c: string) => <Icon name="star" size={22} color={c} />, onPress: onIncentives }] : []),
  ];
  const wages = o ? Number(o.wages.delivery) + Number(o.wages.pickup) : 0;
  const invest = o ? investSummary(o.invest_deposits) : null;
  // The balance has the whole width of its card: «كيف حُسب؟» stands beside it, or under it where both have no room.
  const { width } = useWindowDimensions();
  const letters = useLetters(), fit = useFit(), inside = Math.min(width, 760) - 24 - 32;
  const amountSize = sizeWithin(widthOf(money(o ? o.balance : 0, "")) + widthOf(currency) * 0.5, inside - 8, 31, letters);
  const [detail,details]=useState(false);
  const [more,setMore]=useState(false);
  const topKeys=["pay","statement","round"];
  const quick=topKeys.map(k=>actions.find(a=>a.key===k)).filter((a):a is QuickActionItem=>!!a);
  const tasks=actions.filter(a=>a.key==="pickups"||a.key==="invest");
  const extras=actions.filter(a=>!topKeys.includes(a.key)&&a.key!=="incentives"&&!tasks.includes(a));
  return (
    <View style={{ flex: 1 }}>
    <Pull refresh={refresh ? { ...refresh, onRefresh: () => { refresh.onRefresh(); void load(); } } : undefined}>
      <ScrollView contentContainerStyle={s.content} testID="account-screen">
        {/* The custody card: what is owed to the administration now, split into available and reserved. */}
        <Rise order={1}>
          <LinearGradient testID="custody-card" colors={colors.dark ? ["#123528", "#1E4F3E"] : [colors.navy, colors.action]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
            style={{borderRadius:21,paddingHorizontal:16,paddingVertical:5,gap:0,overflow:"hidden"}}>
            {/* The NatureCare emblem rests as a faint watermark; it breathes in the middle while the first numbers load. */}
            {/* Up in the far corner, behind nothing that is read (it lay over «رصيد الشحن» and the note under it). */}
            {o && <View pointerEvents="none" style={{ position: "absolute", left: -15, top: -19, opacity: 0.08 }}><KitLogo size={140} active={false} label="" /></View>}
            <View style={[s.row,{gap:5,flexWrap:"wrap"}]}>
              <Icon name="wallet" size={15} color="#fff"/>
              {/* Two lines at most, broken between its words: never narrower than the longer of them. */}
              <Text style={{color:"#fff",fontWeight:"700",fontSize:14,flex:1,minWidth:Math.ceil(58*letters)}}>المتبقي للإدارة</Text>
              <View style={[s.row,{gap:5}]}>
                <Pressable accessibilityRole="button" accessibilityLabel="تحديث البيانات" accessibilityHint={syncLabel}
                  disabled={!refresh||refresh.refreshing} onPress={()=>{refresh?.onRefresh();void load()}}
                  style={{minHeight:46,justifyContent:"center"}}>
                  <SyncChip testID="sync-chip" onDark state={syncState} label={syncLabel}/>
                </Pressable>
                <EyeToggle hidden={hidden} onPress={onToggleHidden}/>
              </View>
            </View>
            <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
              <View style={{flexGrow:1}}>
            {o ? (
              hidden ? <Text accessibilityLabel="المبلغ مخفي" style={{ color: "#fff", fontSize: 40, lineHeight: 56, fontWeight: "700" }}>••••</Text>
                // The digits loud, the currency at half their size beside them.
                : <View style={[s.row, { gap: 6, alignItems: "baseline" }]} accessible accessibilityLabel={money(Number(o.balance), currency)}>
                    <RollingNumber testID="custody-amount" lines={1} value={Number(o.balance)} format={(n) => money(n, "").trim()}
                      style={{ color: "#fff", fontSize: amountSize, lineHeight: Math.round(amountSize * 1.4), fontWeight: "700", fontVariant: ["tabular-nums"] }} />
                    {!!currency && <Text style={{ color: "rgba(255,255,255,.86)", fontSize: Math.round(amountSize * 0.5), fontWeight: "700" }}>{currency}</Text>}
                  </View>
            ) : (
              <View style={{ height: 56, alignItems: "center", justifyContent: "center" }}><AnimatedLogo size={44} mode="wait" once="captain-wait" label="جارٍ تحميل المركز المالي" /></View>
            )}
              </View>
              <Pressable testID="how-formed" accessibilityRole="button" accessibilityLabel="كيف تكوّن هذا المبلغ؟" disabled={!o} onPress={()=>setHow(true)}
                style={[s.row,{minHeight:44,gap:4,paddingHorizontal:9,borderRadius:12,backgroundColor:"#ffffff13"}]}>
                <Text style={{fontSize:13,fontWeight:"700",color:"#fff"}}>كيف حُسب؟</Text><Icon name="leftArrow" size={14} color="#fff"/>
              </Pressable>
            </View>
            {/* A captain who runs shipping areas: the same total as two balances, the shipping one opening its accounts. */}
            {!!split && (
              <View testID="custody-scopes" style={[s.row, { gap:8,flexWrap:"wrap",borderTopWidth:1,borderColor:"#ffffff33" }]}>
                {([["delivery", "رصيد التوصيل", "home", split.delivery], ["shipping", "رصيد الشحن", "truck", split.shipping]] as const).map(([key, label, icon, value]) => {
                  // Both balances open their accounts, so both carry the same chevron (only one did).
                  const open = key === "shipping" ? onShippingAccounts : () => onStatement("all");
                  return (
                    <Pressable key={key} testID={`custody-scope-${key}`} disabled={!open} onPress={open} accessibilityRole={open ? "button" : "text"}
                      accessibilityLabel={`${label} ${hidden ? "مخفي" : money(value, currency)}`} accessibilityHint={key === "shipping" ? "يفتح الشحن والتسوية" : "يفتح كشف الحساب"}
                      style={({ pressed }) => [{ flexGrow: 1, flexBasis: 130, minHeight:54,gap:0,padding:4,borderRadius:10,backgroundColor:pressed?"#ffffff33":"transparent" }]}>
                      <View style={[s.row, { gap: 6 }]}>
                        <Icon name={icon} size={14} color="rgba(255,255,255,.86)" />
                        <Text numberOfLines={1} style={{ color: "rgba(255,255,255,.86)", fontSize: 12, fontWeight: "700", flex: 1 }}>{label}</Text>
                        {/* RTL: forward points left. */}
                        {!!open && <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={14} color="rgba(255,255,255,.7)" /></View>}
                      </View>
                      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#fff", fontSize: fit(money(value, currency), (inside >= 268 ? (inside - 8) / 2 : inside) - 8, 17), fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                        {hidden ? "••••" : money(value, currency)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {/* The split is an exception: only when part of the custody is actually held by a pending transfer. */}
            {!!o && Number(o.peer_reserved ?? 0) > 0 && (
              <SplitBar testID="custody-split" parts={[
                { key: "available", label: "متاح للتحويل والتسديد", value: Number(o.peer_available), text: m(Number(o.peer_available)), tone: "light" },
                { key: "reserved", label: "محجوز لتحويل معلّق", value: Number(o.peer_reserved), text: m(Number(o.peer_reserved)), tone: "accent" },
              ]} />
            )}
          </LinearGradient>
        </Rise>
        <Rise order={2}>
          <View testID="quick-actions" style={[s.row,{gap:6,alignItems:"flex-start",paddingVertical:5}]}>
            {quick.map(a=><Pressable key={a.key} testID={a.testID} accessibilityRole="button" accessibilityLabel={a.label} onPress={a.onPress}
              style={({pressed})=>({flex:1,alignItems:"center",opacity:pressed?0.65:1,gap:2})}>
              <View style={{width:48,height:48,borderRadius:16,alignItems:"center",justifyContent:"center",backgroundColor:a.key==="pay"?colors.accent:colors.soft}}>
                {a.icon(a.key==="pay"?colors.onAccent:colors.primary)}
                {!!a.badge&&<Text style={{position:"absolute",top:-6,right:-6,fontSize:12,color:colors.onAccent,backgroundColor:colors.accent,fontWeight:"700",borderRadius:10,paddingHorizontal:6}}>{a.badge}</Text>}
              </View>
              <Text style={{fontWeight:"700",fontSize:13,textAlign:"center"}}>{a.label}</Text>
              {!!a.caption&&<Text style={{fontSize:11,color:colors.muted,textAlign:"center"}}>{a.caption}</Text>}
            </Pressable>)}
          </View>
        </Rise>
        <Rise order={3}>
          <View testID="cash-tasks" style={[s.row,{gap:8,alignItems:"stretch"}]}>
            {tasks.map(a=>{
              const incoming=a.key==="invest",label=incoming?"طلبات الإيداع":"طلبات القبض";
              const detail=incoming?"تستلم نقداً":"تدفع للمسوّقة";
              return <Pressable key={a.key} testID={a.testID} accessibilityRole="button" onPress={a.onPress}
                accessibilityLabel={label+"، "+detail+"، "+(a.badge||0)} accessibilityHint={incoming?"إيداعات المحفظة":"صرف طلب قبض"}
                style={({pressed})=>[s.card,{paddingHorizontal:width<360?9:12,paddingVertical:10,flex:1,minHeight:72,gap:5,backgroundColor:pressed?colors.soft:colors.card}]}>
                <View style={[s.row,{gap:6}]}>
                  {width>=350&&a.icon(colors.primary)}
                  <Text style={{flex:1,color:colors.text,fontSize:width<355?14:15,fontWeight:"700"}}>{label}</Text>
                  <View style={{borderRadius:9,minWidth:25,minHeight:25,alignItems:"center",justifyContent:"center",paddingHorizontal:5,backgroundColor:a.badge?colors.action:colors.soft}}>
                    <Text style={{fontSize:13,fontWeight:"700",color:a.badge?"#fff":colors.primary}}>{a.badge||0}</Text>
                  </View>
                </View>
                <View style={[s.row,{gap:4}]}>
                  <Text style={{flex:1,fontSize:13,color:colors.muted}}>{detail}</Text>
                  <Icon name="chev" size={14} color={colors.primary}/>
                </View>
              </Pressable>;
            })}
          </View>
        </Rise>
        <View style={s.row}>
          {!!onIncentives&&<Pressable accessibilityRole="button" testID="quick-incentives" onPress={onIncentives} style={[s.card,s.row,{flex:1,minHeight:65,padding:8,gap:6}]}>
            <View style={{width:41,height:41,borderRadius:22,borderWidth:3,borderColor:colors.soft,alignItems:"center",justifyContent:"center"}}><Icon name="star" size={18}/></View>
            <View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>حوافز التوصيل</Text><Text style={{fontSize:12,color:colors.muted}}>نسبة التسليم والباقات</Text></View>
          </Pressable>}
          {o&&!hidden&&!error&&Number(o.balance)>=0&&<CashMatch balance={Number(o.balance)} split={split} currency={currency} ledger={()=>onLedger({})} onRound={onRound}/>}
        </View>
        {!!extras.length&&<View style={[s.card,{paddingVertical:0}]}>
          <Pressable accessibilityRole="button" accessibilityLabel="اختصارات إضافية" testID="quick-actions-more"
            aria-expanded={more} accessibilityState={{expanded:more}} onPress={()=>setMore(!more)}
            style={({pressed})=>[s.row,{minHeight:48,gap:9,opacity:pressed?.7:1}]}>
            <Icon name="grid" size={18}/>
            <Text style={{fontWeight:"700",color:colors.primary,fontSize:14}}>خدمات أخرى</Text>
            <Text numberOfLines={1} style={[s.muted,{flex:1,fontSize:12}]}>{more?"":extras.map(a=>a.label).join("، ")}</Text>
            <View style={{transform:[{rotate:more?"180deg":"0deg"}]}}><Icon name="chev" size={16}/></View>
          </Pressable>
          {more&&<Rise>{extras.map(a=><Pressable testID={a.testID} key={a.key} disabled={a.disabled} onPress={a.onPress} accessibilityRole="button" accessibilityState={{disabled:!!a.disabled}}
            style={[s.row,{minHeight:52,opacity:a.disabled?.6:1,borderTopWidth:1,borderColor:colors.border}]}>
          {a.icon(colors.primary)}<View style={{flex:1}}><Text>{a.label}</Text>{a.disabled&&a.hint&&<Text style={s.muted}>{a.hint}</Text>}</View>{!!a.badge&&<Text>{a.badge}</Text>}<Icon name="chev" size={14}/>
        </Pressable>)}</Rise>}
        </View>}
        {!!error && (
          <View style={[s.notice, { backgroundColor: colors.dangerFill, gap: 6 }]}>
            <Text accessibilityRole="alert" style={{ color: colors.red, fontWeight: "700" }}>{o ? "تعذّر تحديث المركز المالي. تبقى آخر قيم محفوظة ظاهرة." : error}</Text>
            <StateButton outline label="إعادة المحاولة" onPress={load} />
          </View>
        )}
        {/* The period: what came in and went out of the custody, and where from. */}
        <Rise order={3}>
          <Card style={{ gap:7,padding:0,paddingTop:10,overflow:"hidden" }}>
            <View style={[s.row, { gap: 8, paddingHorizontal: 14 }]}>
              <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, flex: 1 }}>ملخّص الفترة</Text>
              <Pressable testID={period==="custom"?"range-edit":"range-open"} accessibilityRole="button"
                accessibilityLabel={"تعديل الفترة، "+rangeText} onPress={()=>setPicking(true)} hitSlop={6}
                style={[s.row,{gap:5,flexShrink:1,minHeight:32}]}>
                <Icon name="calendar" size={15} color={colors.primary}/>
                <Text style={{color:colors.primary,fontSize:13,fontWeight:"700",flexShrink:1}}>{rangeText}</Text>
              </Pressable>
            </View>
            <View style={{ paddingHorizontal: 14 }}>
              <Segmented label="فترة الملخّص" maxInTrack={4} value={period} onChange={(p) => { if (p === "custom") setPicking(true); else setPeriod(p); }} options={[
                { key: "today", label: "اليوم" }, { key: "week", label: "7 أيام", accessibilityLabel: "آخر 7 أيام" },
                { key: "month", label: "الشهر", accessibilityLabel: "هذا الشهر" }, { key: "custom", label: "فترة", accessibilityLabel: "فترة مخصصة" },
              ]} />
            </View>
            {loading && !o ? (
              <View style={{ gap: 10, padding: 14 }}><Skeleton h={22} /><Skeleton h={22} w="80%" /><Skeleton h={58} /><Skeleton h={58} /></View>
            ) : o && (
              <View style={{ gap: 4, opacity: loading ? 0.55 : 1 }}>
                <View style={{ paddingHorizontal: 14 }}>
                  <View style={[s.row,{gap:0}]}>
                    {([["دخل العهدة",o.flow.in,colors.green],["خرج منها",o.flow.out,colors.text],["صافي التغيّر",o.flow.net,colors.primary]] as const).map(([label,v,color],i)=>
                      <Pressable accessibilityRole="button" testID={"period-total-"+i} accessibilityState={{expanded:detail}} key={label} onPress={()=>details(!detail)}
                        style={{flex:1,alignItems:"center",minHeight:55,justifyContent:"center",borderRightWidth:i?1:0,borderColor:colors.border}}>
                        <Text style={{fontSize:12,color:colors.muted}}>{label}</Text>
                        <Text style={{fontSize:14,fontWeight:"700",color,textAlign:"center",fontVariant:["tabular-nums"],writingDirection:"ltr"}}>{hidden?"••••":(i===2&&Number(v)>0?"+":"")+money(Number(v),"").trim()}</Text>
                      </Pressable>)}
                  </View>
                </View>
                <Pressable testID="wages-card" accessibilityRole="button" accessibilityLabel={`أجورك: ${m(wages)}. ليست جزءاً من العهدة`} onPress={() => onStatement("wages")}
              style={({ pressed }) => [s.row, { gap:8,paddingHorizontal:9,paddingVertical:4,marginHorizontal:12,marginBottom:10,minHeight:52,borderRadius:14,backgroundColor:colors.successFill, borderWidth: 1, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
              <View style={{ width: 35, height: 35, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper }}><Icon name="cash" size={19} color={colors.green} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: "700", color:colors.green, fontSize:15 }}>أجورك</Text>
                <Text numberOfLines={2} style={{ color:colors.green,fontSize:12 }}>منفصلة عن العهدة</Text>
              </View>
              <Text style={{ fontWeight: "700", fontSize: 14, color: colors.green, fontVariant: ["tabular-nums"] }}>{m(wages)}</Text>
              <Icon name="leftArrow" size={14} color={colors.green}/>
            </Pressable>
                {detail&&<View style={{borderTopWidth:1,borderColor:colors.border}}>
                  <Text style={[s.muted,{paddingHorizontal:12}]}>أجور التوصيل {m(o.wages.delivery)} · أجور القبض {m(o.wages.pickup)}</Text>
                  <Text style={[s.muted,{paddingHorizontal:12,paddingVertical:6}]}>رصيد البداية {m(o.opening)}</Text>
                  <MoneyLine testID="summary-orders" icon="box" title="الطلبات المسلّمة" value={m(o.orders.collected)}
                    detail={`${o.orders.count} طلب${Number(o.orders.collected) !== Number(o.orders.value) ? " · قيمتها " + m(o.orders.value) : ""}`}
                    onPress={() => onLedger({ from: r.from, to: r.to, kind: "collection" })} />
                  {/* Wallet deposits: the server's net for the period. A period with only a correction says so and opens
                      every entry (the correction is not under the deposits filter on the server). */}
                  {!!invest && <MoneyLine testID="summary-invest" icon="walletin" title={invest.title} value={invest.sign ? signedText(invest.sign, m(invest.amount)) : m(invest.amount)}
                    detail={invest.detail} onPress={() => onLedger({ from: r.from, to: r.to, kind: invest.sign ? null : "invest_deposit" })} />}
                  {Number(o.peer_in) > 0 && <MoneyLine testID="summary-peer-in" icon="cash" title="تحويلات الكباتن الواردة" detail="دخلت إلى عهدتك بعد تأكيد الاستلام" value={m(Number(o.peer_in))} onPress={() => onLedger({ from: r.from, to: r.to, kind: "peer_in" })} />}
                  {Number(o.peer_out) > 0 && <MoneyLine testID="summary-peer-out" icon="cash" title="تحويلات الكباتن الصادرة" detail="خرجت من عهدتك بعد تأكيد المستلم" value={m(Number(o.peer_out))} onPress={() => onLedger({ from: r.from, to: r.to, kind: "peer_out" })} />}
                  {!!Number(o.exchange_cash) && <MoneyLine testID="summary-exchange-cash" icon="swap" title="صافي فروق التبديل"
                    value={m(Number(o.exchange_cash))} detail={Number(o.exchange_cash) > 0 ? "ما حصّلته بعد طرح المبالغ المعادة" : "ما أعدته للزبائن بعد طرح التحصيل"}
                    onPress={() => onLedger({ from: r.from, to: r.to, kind: "exchange_cash" })} />}
                  {Number(o.exchange_fees) > 0 && <MoneyLine testID="summary-exchange-fees" icon="truck" title="أجور التبديل"
                    value={m(Number(o.exchange_fees))} detail="ضمن أجور التوصيل، خُصمت من المستحق للشركة"
                    onPress={() => onLedger({ from: r.from, to: r.to, kind: "exchange_fee" })} />}
                  {!!Number(o.telecom) && <MoneyLine testID="summary-telecom" icon="phone" title="خدمات الاتصالات" value={m(Number(o.telecom))} detail="صافي ما أُضيف إلى المطلوب للشركة بعد العكس والاسترداد" onPress={() => onLedger({ from: r.from, to: r.to, kind: "telecom" })} />}
                  {Number(o.reward_delivery_fees) > 0 && <MoneyLine testID="summary-reward-fees" icon="truck" title="أجور توصيل الجوائز" value={m(Number(o.reward_delivery_fees))} detail="خُصمت من المستحق للشركة، دون تحصيل من المستلمة" onPress={() => onLedger({ from: r.from, to: r.to, kind: "reward_delivery_fee" })} />}
                  <MoneyLine testID="summary-pickups" icon="cash" title="طلبات القبض" value={m(o.pickups.deducted)}
                    detail={`${o.pickups.count} مسلّم · للمسوّقات ${m(o.pickups.net)} · أجرتك ${m(o.pickups.fees)}`} onPress={onPickups} />
                  <MoneyLine testID="summary-payments" icon="wallet" title="تسديدات ومصاريف معتمدة" value={m(o.payments.total)}
                    detail={`${o.payments.count} قيد معتمد · النوع والتفاصيل في الإيصال`} onPress={() => onLedger({ from: r.from, to: r.to, kind: "admin_payment" })} />
                  {Number(o.adjustments.count) > 0 && <MoneyLine testID="summary-adjust" icon="undo" title="تسويات ومرتجعات" value={m(o.adjustments.total)}
                    detail={`${o.adjustments.count} قيد`} onPress={() => onLedger({ from: r.from, to: r.to, kind: "adjustment" })} />}
                </View>}
              </View>
            )}
          </Card>
        </Rise>
        {/* How customers paid in the period: cash in hand and Sham Cash received. The custody rules are the same. */}
        {pay && (pay.totals.orders > 0 || pay.awaiting > 0) && (
          <Rise order={4}>
            <PaymentBreakdownCard pay={pay} m={m} open={payOpen} onToggle={() => setPayOpen(!payOpen)} />
          </Rise>
        )}
        {/* The ledger: pending first, then each day with its entries and the balance after each. */}
        <Rise order={5}>
          <View style={{ gap: 8 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, flex: 1 }}>آخر الحركات</Text>
              <Pressable testID="ledger-all" accessibilityRole="button" accessibilityLabel="عرض كل الحركات" onPress={() => onLedger({ from: r.from, to: r.to })}
                style={[s.row, { gap: 4, minHeight: 40, paddingHorizontal: 6 }]}>
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>السجل الكامل</Text>
                <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={14} color={colors.primary} /></View>
              </Pressable>
            </View>
            <RtlStrip fade={colors.bg} contentContainerStyle={[s.row, { gap: 8 }]}>
              {(onInvestDeposits || invest ? [...feedKinds, investFeedKind] : feedKinds).map(([k, label]) => {
                const on = kind === k;
                return (
                  <Pressable key={k} testID={"feed-kind-" + k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => setKind(k)}
                    style={({ pressed }) => [s.chip, { minHeight: 40, backgroundColor: on ? colors.action : colors.card, borderWidth: 1, borderColor: on ? colors.action : colors.border, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: on ? "#fff" : colors.text }}>{label}</Text>
                  </Pressable>
                );
              })}
            </RtlStrip>
            {pending.length > 0 && (kind === "all" || kind === "peer") && (
              <View style={{ gap: 6 }}>
                <DayHeader title="معلّقة" trailing="لا تدخل في الرصيد الجاري" />
                {pending.map((t) => (
                  <Pressable key={t.id} testID={"pending-" + t.id} accessibilityRole="button" onPress={() => (onPeerTransfer ? onPeerTransfer(t.id) : onPeer?.())}
                    accessibilityLabel={`تحويل عهدة إلى ${t.receiver_name}، ${m(Number(t.amount || 0))}، بانتظار استلامه`}
                    style={[s.row, { gap: 12, padding: 12, borderRadius: 18, borderWidth: 1, borderStyle: "dashed", borderColor: colors.accent, backgroundColor: colors.warningFill }]}>
                    <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.paper }}><Icon name="hourglass" size={18} color={colors.warning} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ fontWeight: "700" }}>تحويل عهدة لكابتن</Text>
                      <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>إلى {t.receiver_name} · بانتظار استلامه منذ {clock(t.created_at)}</Text>
                    </View>
                    <View style={{ alignItems: "flex-start", gap: 2 }}>
                      <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{m(Number(t.amount || 0))}</Text>
                      <StatusBadge label="محجوز" tone="warning" />
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
            {!log && !logError ? (
              <View style={{ gap: 8 }}><Skeleton h={18} w="40%" /><Skeleton h={60} /><Skeleton h={60} /></View>
            ) : logError && !log ? (
              <View style={[s.notice, { backgroundColor: colors.dangerFill, gap: 6 }]}>
                <Text accessibilityRole="alert" style={{ color: colors.red }}>تعذّر تحميل الحركات. {logError}</Text>
                <StateButton outline label="إعادة المحاولة" onPress={load} />
              </View>
            ) : groups.length ? (
              groups.map((g, i) => {
                const net = g.rows.reduce((n, x) => n + Number(x.amount), 0);
                const whole = !(truncated && i === groups.length - 1) && kind === "all";
                return (
                  <Rise key={g.day} order={i}>
                    <View style={{ gap: 4 }}>
                      <DayHeader testID={"day-" + g.day} title={dayTitle(g.day, today)} trailing={whole && !hidden ? "صافي " + signedText(net >= 0 ? "+" : "−", money(Math.abs(net), currency)) : undefined} />
                      <View style={[s.card, { padding: 0, overflow: "hidden" }]}>
                        {g.rows.map((x, j) => (
                          <View key={x.seq} style={j ? { borderTopWidth: 1, borderColor: colors.border } : undefined}>
                            <FeedRow r={x} m={m} onPress={() => setReceipt(x.seq)} />
                          </View>
                        ))}
                      </View>
                    </View>
                  </Rise>
                );
              })
            ) : (
              <View testID="feed-empty" style={[s.card, { alignItems: "center", gap: 8, paddingVertical: 22 }]}>
                <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}><Icon name="receipt" size={24} /></View>
                <Text style={{ fontWeight: "700" }}>{kind === "all" ? "لا حركات في هذه الفترة" : "لا حركات من هذا النوع في الفترة"}</Text>
                <Text style={[s.muted, { fontSize: 13, textAlign: "center" }]}>الرصيد المرحّل من قبلها {m(log?.opening ?? o?.opening ?? 0)}</Text>
                {period === "today" && kind === "all" && <Button outline label="عرض آخر 7 أيام" icon="calendar" onPress={() => setPeriod("week")} />}
              </View>
            )}
            {truncated && <Button outline label="عرض كل حركات الفترة" icon="receipt" onPress={() => onLedger({ from: r.from, to: r.to })} />}
          </View>
        </Rise>
        {/* Deliveries are secondary and separate from money. One day says nothing as a chart (its count is in the
            summary), so the chart shows only over several days: a fixed column per day, today in gold, the total. */}
        {(o?.days.length || 0) > 1 && (
          <Card style={{ gap: 10 }} testID="deliveries-card">
            <View style={[s.row, { gap: 8 }]}>
              <Text style={{ fontWeight: "700", flex: 1 }}>تسليماتك · آخر {o!.days.length} أيام</Text>
              <Text style={[s.muted, { fontSize: 13, fontVariant: ["tabular-nums"] }]}>{o!.days.reduce((n, d) => n + d.delivered, 0)} طلب</Text>
            </View>
            <View style={[s.row, { alignItems: "flex-end", justifyContent: "space-around", height: 84 }]}>
              {o!.days.map((d) => (
                <View key={d.day} style={{ width: 34, alignItems: "center", gap: 3 }} accessible accessibilityLabel={`${weekday(d.day)} ${dayDate(d.day)}: ${countAr(d.delivered, ORDERS)}`}>
                  <Text style={[s.muted, { fontSize: 11, fontVariant: ["tabular-nums"] }]}>{d.delivered}</Text>
                  <View style={{ width: 18, height: 4 + (d.delivered / maxDay) * 46, borderRadius: 6, backgroundColor: d.day === today ? colors.accent : colors.soft }} />
                  <Text style={{ fontSize: 10, fontWeight: d.day === today ? "700" : "400", color: d.day === today ? colors.text : colors.muted }}>
                    {d.day === today ? "اليوم" : weekday(d.day).replace("ال", "").slice(0, 3)}
                  </Text>
                  <Text style={[s.muted, { fontSize: 9, fontVariant: ["tabular-nums"] }]}>{dayDate(d.day)}</Text>
                </View>
              ))}
            </View>
          </Card>
        )}
        {o?.backfilled_until && <Text style={[s.muted, { fontSize: 12 }]}>الحركات حتى {when(o.backfilled_until)} مُرحّلة من السجل السابق بقيمها الحالية.</Text>}
      </ScrollView>
    </Pull>
      {how && o && (
        <Modal visible transparent onRequestClose={()=>setHow(false)}><Sheet edge title="تفصيل العهدة" onClose={() => setHow(false)} footer={
          <Button outline label="عرض الحركات التي كوّنته" icon="receipt" onPress={() => { setHow(false); onLedger({ from: r.from, to: r.to }); }} />
        }>
          <Text style={s.muted}>{periodLabel[period]}: {rangeText}</Text>
          {/* The steps come from one rule (custodySteps): a period with wallet deposits gets their line, any other period
              reads exactly as before. */}
          <Waterfall testID="how-waterfall" steps={custodySteps(o).map((step) => ({
            key: step.key,
            value: step.value,
            kind: step.kind === "signed" ? "plus" as const : step.kind,
            label: step.key === "closing" ? "= " + (r.to === today ? "المتبقي الآن" : "رصيد نهاية الفترة")
              : step.key === "exchange_cash" ? (step.kind === "plus" ? "+ صافي فروق التبديل" : "− صافي فروق التبديل")
              : step.key === "invest" ? (step.kind === "plus" ? "+ استلام إيداعات المحفظة" : "− تصحيح إيداعات المحفظة") : waterfallLabels[step.key],
            text: step.kind === "plus" ? signedText("+", m(step.value)) : step.kind === "minus" ? signedText("−", m(step.value)) : m(step.value),
          }))} />
          {balanced({ opening: o.opening, closing: o.closing, day: o.flow }) && stepsGap(custodySteps(o)) === 0 ? (
            <View testID="how-balanced" style={[s.row, s.notice, { gap: 8, backgroundColor: colors.successFill }]}>
              <StateGlyph meaning="done" size={22} />
              <Text style={{ flex: 1, fontSize: 13 }}><Text style={{ fontWeight: "700", color: colors.green }}>مطابق · </Text>البداية + الزيادة − النقص = النهاية، حتى آخر قرش.</Text>
            </View>
          ) : (
            <View style={[s.row, s.notice, { gap: 8, backgroundColor: colors.warningFill }]}>
              <StateGlyph meaning="attention" size={22} />
              <Text style={{ flex: 1, fontSize: 13 }}>الحركات لم تكتمل بعد لهذه الفترة. افتحها لترى كل قيد.</Text>
            </View>
          )}
          <Text style={[s.muted, { fontSize: 12 }]}>طلب القبض يخصم قيمته كاملة مرة واحدة.{Number(o.invest_deposits?.total) ? " إيداع المحفظة يزيد عهدتك بما استلمته مرة واحدة، دون أجرة." : ""} أجورك ليست جزءاً من العهدة.</Text>
        </Sheet></Modal>
      )}
      {picking && (
        <RangeSheet today={today} initial={period === "custom" ? custom : { from: r.from, to: r.to }} onClose={() => setPicking(false)}
          onApply={(x) => { setCustom(x); setPeriod("custom"); setPicking(false); }} />
      )}
      {receipt !== null && <EntryReceipt seq={receipt} currency={currency} m={m} onClose={() => setReceipt(null)} onOrder={onOrder} onPeer={onPeerTransfer} />}
    </View>
  );
}
