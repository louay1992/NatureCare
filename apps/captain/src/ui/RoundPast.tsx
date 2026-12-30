// «كشوف الجولات»: the statements of the rounds he closed, the newest first, and one of them whole. They are his own record: nobody
// confirms them (owner, 29 December 2026), and one of before that day shows only what it holds.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, type ScrollView, View } from "react-native";
import { landRun, SkeletonBlock, SkeletonCard, StateGlyph } from "@naturecare/ui";
import { useAnimatedValue } from "./animation";
import { ListLoading } from "./Loading";
import { Empty, Icon, StatusBadge, Text, useMotion, useTheme } from "./primitives";
import { Block, BlockTitle, CountResult, Facts, RoundLead, RoundLines, KeptScroll, RoundList, RoundRow, stillRows, useMoney, useRoundList, type RoundListKind } from "./RoundParts";
import { StateButton } from "./StateButton";
import { EntryReceipt, FeedRow } from "./Finance";
import { api } from "../services/api";
import { countAr, ORDERS } from "../domain/arabic";
import { money } from "../domain/model";
import { cashNotes, moneyWith, roundFacts, roundPeriod, stillInRound } from "../domain/round-count";
import { clock, dayLabel, type CashCount, type CustodyRow, type Followup, type Round } from "../domain/operations34";
import type { Order } from "../domain/types";

const PAGE = 30;
/** «مطابق» · «نقص 5,000» · «دون عدّ»: how the count of a closed round ended. */
const gapWords = (gap: number | null, hidden: boolean) => gap === null ? "دون عدّ" : !gap ? "مطابق" : `${gap < 0 ? "نقص" : "زيادة"}${hidden ? "" : " " + money(Math.abs(gap), "")}`;
function GapBadge({ gap, hidden }: { gap: number | null; hidden: boolean }) {
  return <StatusBadge label={gapWords(gap, hidden)} tone={gap === null ? "neutral" : !gap ? "success" : gap < 0 ? "danger" : "warning"} />;
}

export type History = { rows: Round[]; more: boolean };
/** The list is kept by the window, so the way back from a statement finds it as it was; the newest page is read again quietly. */
export function RoundHistory({ currency, hidden, history, onHistory, places, onOpen }: {
  currency: string; hidden: boolean; history: History | null; onHistory: (history: History) => void; places: Map<string, number>; onOpen: (round: Round) => void;
}) {
  const { colors, s } = useTheme();
  const m = useMoney(hidden, currency);
  const [error, setError] = useState("");
  const page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const alive = useRef(true), kept = useRef(history);
  useEffect(() => { kept.current = history; });
  const read = useCallback(async (offset: number) => {
    const next = await api.rounds(offset), old = kept.current;
    if (!alive.current) return;
    setError("");
    if (!offset && old && old.rows[0]?.id === next[0]?.id) return;
    // A round closed meanwhile moves the pages by one: no statement is listed twice.
    onHistory({ rows: offset && old ? [...old.rows, ...next.filter((r) => !old.rows.some((x) => x.id === r.id))] : next, more: next.length === PAGE });
  }, [onHistory]);
  const first = useCallback(async () => { try { await read(0); } catch (e) { if (alive.current) setError((e as Error).message); } }, [read]);
  useEffect(() => { alive.current = true; queueMicrotask(() => void first()); return () => { alive.current = false; }; }, [first]);
  const rows = history?.rows;
  return (
    <KeptScroll testID="round-history" page={page} places={places} place="rounds">
      {!rows && !error && <ListLoading count={4} label="جارٍ تحميل كشوف الجولات" />}
      {!rows && !!error && (
        <View accessibilityRole="alert" style={[s.card, { gap: 10, alignItems: "center", paddingVertical: 22 }]}>
          <StateGlyph meaning="problem" size={44} />
          <Text style={{ fontWeight: "700", textAlign: "center" }}>تعذّر تحميل الكشوف</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>{error}</Text>
          <StateButton outline label="إعادة المحاولة" icon="refresh" savingLabel="جارٍ التحميل…" onPress={first} />
        </View>
      )}
      {rows?.length === 0 && <Empty icon="receipt" title="لا كشوف بعد" detail="يُحفظ هنا كشف كل جولة تغلقها." />}
      {!!rows?.length && <Text style={[s.muted, { fontSize: 13, paddingHorizontal: 6 }]}>المبلغ في كل كشف هو ما كان يجب أن يكون معك عند إغلاقه.</Text>}
      {!!rows?.length && (
        <View style={[s.card, { paddingVertical: 2, gap: 0 }]}>
          {rows.map((r, i) => {
            const f = roundFacts(r), at = r.created_at || r.period_to, now = moneyWith(r.snapshot);
            const sum = now.kind === "owed" ? "لك " + m(now.value) : m(now.value);
            return (
              <Pressable key={r.id} testID={"round-past-" + r.round_no} accessibilityRole="button" onPress={() => onOpen(r)}
                accessibilityLabel={[`الكشف رقم ${r.round_no}`, `${dayLabel(at)} ${clock(at)}`, countAr(f.delivered, ORDERS), hidden ? "" : sum, f.must === null ? "" : gapWords(f.gap, hidden)].filter(Boolean).join("، ")}
                style={({ pressed }) => [s.row, { minHeight: 68, gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: colors.border, opacity: pressed ? 0.65 : 1 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontWeight: "700" }}>الكشف رقم {r.round_no}</Text>
                  <Facts parts={[dayLabel(at), clock(at)]} style={[s.muted, { fontSize: 13 }]} />
                  <Facts parts={[f.delivered ? countAr(f.delivered, ORDERS) : "لا طلبات", ...(f.wages === null ? [] : ["أجورك " + m(f.wages)])]} style={[s.muted, { fontSize: 13 }]} />
                </View>
                <View style={{ alignItems: "flex-start", gap: 4 }}>
                  <Text style={{ fontWeight: "700", fontSize: 15, fontVariant: ["tabular-nums"] }}>{sum}</Text>
                  {/* Before the count was kept there is nothing to say about it. */}
                  {f.must !== null && <GapBadge gap={f.gap} hidden={hidden} />}
                </View>
                <Icon name="leftArrow" size={14} color={colors.muted} />
              </Pressable>
            );
          })}
        </View>
      )}
      {!!history?.more && <StateButton outline testID="round-history-more" label="كشوف أقدم" savingLabel="جارٍ التحميل…" doneLabel="ظهرت" onPress={() => read(history.rows.length)} />}
    </KeptScroll>
  );
}

/** A closed statement, whole: the list brings it light, so it is read by its number first. */
export function RoundPast({ id, round, ...rest }: { id: string; round?: Round } & Omit<Parameters<typeof RoundPaper>[0], "round">) {
  const { s } = useTheme();
  const [whole, setWhole] = useState<Round | null>(round?.snapshot.delivered ? round : null), [error, setError] = useState("");
  const alive = useRef(true);
  const load = useCallback(async () => {
    try { const next = await api.round(id); if (alive.current) { setError(""); setWhole(next); } } catch (e) { if (alive.current) setError((e as Error).message); }
  }, [id]);
  const missing = !whole;
  useEffect(() => { alive.current = true; if (missing) queueMicrotask(() => void load()); return () => { alive.current = false; }; }, [load, missing]);
  if (whole) return <RoundPaper round={whole} {...rest} />;
  return (
    <View style={s.content}>
      {error ? (
        <View accessibilityRole="alert" style={[s.card, { gap: 10, alignItems: "center", paddingVertical: 22 }]}>
          <StateGlyph meaning="problem" size={44} />
          <Text style={{ fontWeight: "700", textAlign: "center" }}>تعذّر فتح الكشف</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>{error}</Text>
          <StateButton outline label="إعادة المحاولة" icon="refresh" savingLabel="جارٍ الفتح…" onPress={load} />
        </View>
      ) : (
        <View accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ فتح الكشف" accessibilityState={{ busy: true }} style={{ gap: 10 }}>
          <SkeletonBlock width="100%" height={232} radius={20} /><SkeletonCard lines={3} amount />
        </View>
      )}
    </View>
  );
}

/** How he counted: the notes, his account, and whether his own money was with it. */
function CountedNotes({ count, hidden, currency }: { count: CashCount; hidden: boolean; currency: string }) {
  const { colors, s } = useTheme();
  const m = useMoney(hidden, currency);
  const line = (label: string, value: string) => (
    <View key={label} style={[s.row, { minHeight: 30, gap: 10 }]}>
      <Text style={{ flex: 1, fontSize: 14, color: colors.muted, fontVariant: ["tabular-nums"] }}>{label}</Text>
      <Text style={{ fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
  const notes = [...new Set([...cashNotes.map(String), ...Object.keys(count.notes ?? {})])].filter((note) => count.notes?.[note]).sort((a, b) => Number(b) - Number(a));
  return (
    <View style={{ gap: 0 }}>
      {notes.map((note) => line(hidden ? "••••" : `${money(note, "")} × ${money(count.notes![note], "")}`, m(Number(note) * count.notes![note])))}
      {!notes.length && line("نقداً", m(count.cash))}
      {count.sham > 0 && line(count.sham_seen === false ? "في شام كاش حسب السجل، دون تأكّد" : "في شام كاش", m(count.sham))}
      {count.own && <Text style={[s.muted, { fontSize: 13 }]}>عُدّت أجورك معه.</Text>}
    </View>
  );
}

/** One closed statement. `fresh`: he closed it just now, and its stamp lands. `play` is off when he comes back to it. */
function RoundPaper({ round, currency, hidden, onToggleHidden, fresh = false, play = true, orders = [], followups = [], places, lists, covered, onOrder, onLedger, onPeer }: {
  round: Round;
  currency: string;
  hidden: boolean;
  onToggleHidden: () => void;
  fresh?: boolean;
  play?: boolean;
  /** What is with him now: told on the statement he closed just now, as it stood on the open page. */
  orders?: Order[];
  followups?: Followup[];
  /** Where he left the page, and the list he left open on it. */
  places: Map<string, number>;
  lists: Map<string, RoundListKind>;
  /** An order he opened from here lies over the page. */
  covered: boolean;
  onOrder: (id: string) => void;
  onLedger: (from: string, to: string) => void;
  onPeer?: (kind: "cash" | "stock", id: string) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion() && play;
  const p = round.snapshot, count = round.cash_count;
  const m = useMoney(hidden, currency);
  const place = "past:" + round.id, page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const { list, setList, leaveList } = useRoundList(lists, place, covered), [entry, setEntry] = useState<number | null>(null);
  const stamp = useAnimatedValue(fresh && motion ? 0 : 1);
  useEffect(() => {
    if (!fresh || !motion) { stamp.setValue(1); return; }
    stamp.setValue(0);
    return landRun(Animated.spring(stamp, { toValue: 1, delay: 260, speed: 10, bounciness: 12, useNativeDriver: Platform.OS !== "web" }), () => stamp.setValue(1), 1800);
  }, [fresh, motion, stamp]);
  const left = fresh ? stillInRound(p, orders, followups) : { open: [], later: [] }, still = stillRows(p, left, m, true);
  return (
    <>
      <KeptScroll testID={fresh ? "round-done" : "round-paper"} page={page} places={places} place={place}>
        <Block order={0} play={play}>
          <RoundLead round={p} past={!fresh} title={`كشف الجولة رقم ${round.round_no}`} period={roundPeriod(round.period_from, round.period_to)} currency={currency} hidden={hidden} onToggleHidden={onToggleHidden}
            onDelivered={() => setList("delivered")} onWages={() => setList("wages")} stamp={fresh && (
              // It stands in the line of the label and is higher than it: the space beside the sum is its own.
              <Animated.View testID="round-stamp" pointerEvents="none" accessible accessibilityLabel="أُغلقت الجولة"
                style={{ marginTop: -4, marginBottom: -14, opacity: stamp, transform: [{ rotate: "-9deg" }, { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [1.7, 1] }) }] }}>
                <View style={{ borderWidth: 3, borderColor: colors.gold, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 1 }}>
                  <Text style={{ color: colors.gold, fontWeight: "700", fontSize: 18 }}>أُغلقت</Text>
                </View>
              </Animated.View>
            )} />
        </Block>
        {!!p.cash && (
          <Block order={1} play={play}>
            <View style={[s.card, { gap: 8 }]} testID="round-paper-count">
              <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 16 }}>عدّ النقد</Text>
              {count ? <><CountResult count={count} hidden={hidden} play={false} /><CountedNotes count={count} hidden={hidden} currency={currency} /></>
                : <Text style={s.muted}>أُغلقت هذه الجولة دون عدّ النقد.</Text>}
            </View>
          </Block>
        )}
        <Block order={2} play={play}><BlockTitle title="كيف حُسب المبلغ" /><RoundLines round={p} hidden={hidden} currency={currency} past={!fresh} /></Block>
        {!!p.operations?.length && (
          <Block order={3} play={play}>
            <BlockTitle title="حركات الجولة" action="سجل الحركات" onAction={() => onLedger(round.period_from, round.period_to)} testID="round-all-moves" />
            <View style={[s.card, { padding: 0, overflow: "hidden" }]}>{p.operations.slice(0, 5).map((r) => <FeedRow key={r.seq} r={r as CustodyRow} m={m} onPress={() => setEntry(r.seq)} />)}</View>
          </Block>
        )}
        {!!still.length && (
          <Block order={4} play={play}>
            <BlockTitle title={fresh ? "يبقى معك" : "كان معك عند الإغلاق"} />
            <View style={[s.card, { paddingVertical: 2, gap: 0 }]}>{still.map((x, i) => <RoundRow key={x.kind} first={!i} testID={"round-" + x.kind} icon={x.icon} label={x.label} value={String(x.n)} onPress={() => setList(x.kind)} />)}</View>
          </Block>
        )}
        {!!round.admin_note && <View style={[s.card, { gap: 2 }]}><Text style={{ fontWeight: "700", fontSize: 14 }}>ملاحظة الإدارة</Text><Text>{round.admin_note}</Text></View>}
      </KeptScroll>
      {!!list && <RoundList kind={list} round={p} open={left.open} later={left.later} hidden={hidden} currency={currency} onOrder={onOrder} onPeer={onPeer} onClose={() => setList(null)} onLeave={leaveList} />}
      {entry !== null && <EntryReceipt seq={entry} currency={currency} m={m} onClose={() => setEntry(null)} onOrder={(id) => { setEntry(null); onOrder(id); }} onPeer={onPeer && ((id) => { setEntry(null); onPeer("cash", id); })} />}
    </>
  );
}
