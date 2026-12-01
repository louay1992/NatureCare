// «حسابي» as the captain's financial centre (3.4): what he owes now and how it formed, the day's ledger with the
// balance before and after every entry, receipts, and statements (PDF and Excel) — all from the one custody ledger.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, FlatList, Platform, Pressable, ScrollView, Share, TextInput, View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { LinearGradient } from "expo-linear-gradient";
import { Pull, type Refresh } from "./motion";
import { Card, Empty, Icon, Sheet, StatusBadge, Text, useMotion, useTheme, RollingNumber } from "./primitives";
import { useAnimatedValue } from "./animation";
import { StateButton } from "./StateButton";
import { api } from "../services/api";
import { base64, statementHtml, statementName, statementXlsx } from "../services/exporters";
import { money } from "../domain/model";
import {
  balanced, clock, damascusDay, ledgerKinds, shiftDay, statementKinds, when,
  type AccountOverview, type CustodyLog, type CustodyRow, type StatementDoc,
} from "../domain/operations34";

type Period = "today" | "week" | "month" | "custom";
function range(p: Period, custom: { from: string; to: string }, today: string) {
  if (p === "today") return { from: today, to: today };
  if (p === "week") return { from: shiftDay(today, -6), to: today };
  if (p === "month") return { from: today.slice(0, 8) + "01", to: today };
  return custom;
}
const periodLabel: Record<Period, string> = { today: "اليوم", week: "آخر 7 أيام", month: "هذا الشهر", custom: "فترة مخصصة" };
const dayName = (d: string, today: string) => (d === today ? "اليوم" : d === shiftDay(today, -1) ? "أمس" : d);

/** Skeleton blocks that keep the layout of what is loading. */
function Skeleton({ h, w = "100%" }: { h: number; w?: number | `${number}%` }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(0.5);
  useEffect(() => {
    if (!motion) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
      Animated.timing(v, { toValue: 0.5, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [motion, v]);
  return <Animated.View style={{ height: h, width: w, borderRadius: 14, backgroundColor: colors.soft, opacity: v }} />;
}

// ───────── One ledger row: direction, amount, time, references, balance before → after, status ─────────
export function LedgerRow({ r, currency, m, onPress }: { r: CustodyRow; currency: string; m: (n: number) => string; onPress: () => void }) {
  const { colors, s } = useTheme();
  const up = Number(r.amount) > 0;
  const ref = r.peer_reference || (r.order_no ? "طلب #" + r.order_no : r.request_no ? "قبض #" + r.request_no : "");
  return (
    <Pressable
      testID={"ledger-row-" + r.seq}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}، ${up ? "زيادة" : "نقص"} ${m(Math.abs(r.amount))}، ${clock(r.at)}، الرصيد قبل ${m(r.before)} وبعد ${m(r.after)}`}
      onPress={onPress}
      style={({ pressed }) => [{ paddingVertical: 10, paddingHorizontal: 4, gap: 4, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.soft : "transparent" }]}
    >
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: up ? colors.successFill || colors.soft : colors.dangerFill }}>
          <Icon name={r.kind.startsWith("peer_") ? "cash" : r.kind === "pickup_payout" ? "cash" : r.kind === "admin_payment" ? "wallet" : r.kind === "collection" ? "checkc" : "undo"} size={17} color={up ? colors.green : colors.red} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontWeight: "700" }}>{r.title}{r.party ? <Text style={[s.muted, { fontWeight: "400" }]}> · {r.party}</Text> : null}</Text>
          <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>{clock(r.at)} · #{r.seq}{ref ? " · " + ref : ""} · {up ? "زيادة العهدة" : "نقص العهدة"}</Text>
        </View>
        <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"], color: up ? colors.green : colors.red }}>{up ? "+" : "−"}{m(Math.abs(r.amount))}</Text>
      </View>
      <View style={[s.row, { gap: 6, paddingStart: 44 }]}>
        <Text style={[s.muted, { fontSize: 12, fontVariant: ["tabular-nums"] }]}>قبل {m(r.before)}</Text>
        <Icon name="back" size={12} color={colors.muted} />
        <Text style={{ fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>بعد {m(r.after)}</Text>
        <View style={{ flex: 1 }} />
        <StatusBadge label={r.source === "backfill" ? "مُرحّل" : "معتمدة"} tone={r.source === "backfill" ? "neutral" : "success"} />
      </View>
    </Pressable>
  );
}

// ───────── Receipt of one entry ─────────
function EntryReceipt({ seq, currency, m, onClose, onOrder, onPeer }: { seq: number; currency: string; m: (n: number) => string; onClose: () => void; onOrder?: (id: string) => void; onPeer?: (id: string) => void }) {
  const { colors, s } = useTheme();
  const [e, setE] = useState<CustodyRow | null>(null), [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    api.custodyEntry(seq).then((x) => alive && setE(x)).catch((x) => alive && setError((x as Error).message));
    return () => { alive = false; };
  }, [seq]);
  const row = (label: string, value: string, strong = false) => (
    <View style={s.row}><Text style={[s.muted, { flex: 1 }]}>{label}</Text><Text style={{ fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"] }}>{value}</Text></View>
  );
  return (
    <Sheet title="إيصال الحركة" onClose={onClose}>
      {!e && !error && <View style={{ gap: 10 }}><Skeleton h={28} w="60%" /><Skeleton h={90} /></View>}
      {!!error && <Text style={{ color: colors.red }}>{error}</Text>}
      {e && (
        <View testID="entry-receipt" style={[s.card, { gap: 8, borderStyle: "dashed", borderWidth: 1, borderColor: colors.border }]}>
          <View style={s.row}>
            <Icon name="receipt" size={24} color={colors.primary} />
            <Text style={{ fontWeight: "700", flex: 1 }}>{e.title}</Text>
            <Text style={{ fontWeight: "700", fontSize: 20, color: Number(e.amount) > 0 ? colors.green : colors.red, fontVariant: ["tabular-nums"] }}>
              {Number(e.amount) > 0 ? "+" : "−"}{m(Math.abs(e.amount))}
            </Text>
          </View>
          <View style={[s.notice, { backgroundColor: colors.soft }]}>
            <Text style={{ fontWeight: "700", fontSize: 13 }}>لماذا تغيّر رصيدي؟</Text>
            <Text>{e.why}</Text>
          </View>
          {row("الوقت", when(e.at))}
          {row("رقم الحركة", e.reference || "#" + e.seq)}
          {!!e.order_no && row("الطلب", "#" + e.order_no)}
          {!!e.request_no && row("طلب القبض", "#" + e.request_no)}
          {!!e.peer_reference && row("التحويل بين الكباتن", e.peer_reference)}
          {!!e.party && row("الطرف", e.party)}
          {e.net != null && row("الصافي للمسوّقة", m(Number(e.net)))}
          {e.fee != null && row("الأجرة", m(Number(e.fee)))}
          <View style={s.hr} />
          {row("الرصيد قبل", m(e.before))}
          {row("الرصيد بعد", m(e.after), true)}
          {row("الحالة", e.backfilled ? "مُرحّلة من السجل السابق" : "معتمدة")}
          <View style={[s.row, { gap: 8 }]}>
            {!!e.order_id && onOrder && <View style={{ flex: 1 }}><StateButton outline label="فتح الطلب" icon="eye" onPress={async () => { onClose(); onOrder(e.order_id!); }} /></View>}
            {!!e.peer_transfer_id && onPeer && <View style={{ flex: 1 }}><StateButton outline label="فتح التحويل" icon="cash" onPress={async () => { onClose(); onPeer(e.peer_transfer_id!); }} /></View>}
            <View style={{ flex: 1 }}>
              <StateButton outline label="مشاركة" icon="msg" doneLabel="تمت المشاركة" onPress={async () => {
                await Share.share({ message: `NatureCare · ${e.reference}\n${e.title}: ${Number(e.amount) > 0 ? "+" : "−"}${money(Math.abs(e.amount), currency)}\n${when(e.at)}\nقبل ${money(e.before, currency)} · بعد ${money(e.after, currency)}\n${e.why}` });
              }} />
            </View>
          </View>
        </View>
      )}
    </Sheet>
  );
}

// ───────── Day ledger ─────────
export function LedgerScreen({ currency, hidden, start, onBack, onOrder, onPeer }: {
  currency: string; hidden: boolean; start?: { from?: string; to?: string; kind?: string | null }; onBack: () => void; onOrder?: (id: string) => void;
  onPeer?: (id: string) => void;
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
  }, [load, search]);
  const single = day === to;
  const filtered = !!(kind || dir || search.trim());
  const go = (by: number) => { const d = shiftDay(day, by); if (d > today) return; setDay(d); setTo(d); };
  return (
    <View style={{ flex: 1 }} testID="ledger-screen">
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.seq)}
        contentContainerStyle={[s.content, { gap: 0 }]}
        keyboardShouldPersistTaps="handled"
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (log && rows.length < Number(log.filtered.count) && !more && !loading) void load(rows.length); }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="رجوع إلى حسابي" onPress={onBack} style={s.iconButton}><Icon name="back" size={20} /></Pressable>
              <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>سجل الحركات اليومية</Text>
            </View>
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
                  style={{ minWidth: 52, minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: single && d === day ? colors.navy : colors.card, borderWidth: 1, borderColor: colors.border }}>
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
            <View style={[s.row, s.input, { backgroundColor: colors.card, paddingVertical: 4 }]}>
              <Icon name="search" color={colors.muted} />
              <TextInput accessibilityLabel="بحث في الحركات" placeholder="رقم طلب أو حركة أو اسم" placeholderTextColor={colors.muted} value={search} onChangeText={setSearch}
                style={{ flex: 1, textAlign: "right", minHeight: 44, color: colors.text }} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, flexDirection: "row-reverse" }}>
              {[[null, "كل الأنواع"], ...ledgerKinds].map(([k, label]) => (
                <Pressable key={String(k)} accessibilityRole="radio" accessibilityState={{ checked: kind === k }} onPress={() => setKind(k as string | null)}
                  style={[s.chip, { backgroundColor: kind === k ? colors.navy : colors.card, borderWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ color: kind === k ? "#fff" : colors.text, fontSize: 13, fontWeight: "700" }}>{label}</Text>
                </Pressable>
              ))}
              {([["in", "زيادة"], ["out", "نقص"]] as const).map(([k, label]) => (
                <Pressable key={k} accessibilityRole="switch" accessibilityState={{ checked: dir === k }} onPress={() => setDir(dir === k ? null : k)}
                  style={[s.chip, { backgroundColor: dir === k ? colors.navy : colors.card, borderWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ color: dir === k ? "#fff" : colors.text, fontSize: 13, fontWeight: "700" }}>{label}</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" accessibilityLabel={desc ? "الأحدث أولاً، اضغط للأقدم أولاً" : "الأقدم أولاً، اضغط للأحدث أولاً"} onPress={() => setDesc(!desc)}
                style={[s.chip, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}>
                <Icon name="swap" size={14} />
                <Text style={{ fontSize: 13, fontWeight: "700" }}>{desc ? "الأحدث أولاً" : "الأقدم أولاً"}</Text>
              </Pressable>
            </ScrollView>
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
    </View>
  );
}

// ───────── Statements ─────────
export function StatementScreen({ currency, hidden, start, onBack }: { currency: string; hidden: boolean; start?: StatementDoc["kind"]; onBack: () => void }) {
  const { colors, s } = useTheme();
  const [today] = useState(() => damascusDay());
  const [kind, setKind] = useState<StatementDoc["kind"]>(start || "all");
  const [period, setPeriod] = useState<Period>("today");
  const [custom, setCustom] = useState({ from: shiftDay(today, -6), to: today });
  const [doc, setDoc] = useState<StatementDoc | null>(null), [error, setError] = useState("");
  const r = range(period, custom, today);
  const m = (n: number) => (hidden ? "••••" : money(n, currency));
  const share = async (uri: string, mime: string) => {
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: doc?.reference });
  };
  return (
    <ScrollView contentContainerStyle={s.content} testID="statement-screen">
      <View style={[s.row, { gap: 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="رجوع إلى حسابي" onPress={onBack} style={s.iconButton}><Icon name="back" size={20} /></Pressable>
        <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>كشف حساب</Text>
      </View>
      <Text style={{ fontWeight: "700" }}>نوع الكشف</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {statementKinds.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: kind === k }} onPress={() => { setKind(k); setDoc(null); }}
            style={[s.chip, { minHeight: 44, backgroundColor: kind === k ? colors.navy : colors.card, borderWidth: 1, borderColor: colors.border }]}>
            <Text style={{ color: kind === k ? "#fff" : colors.text, fontWeight: "700" }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={{ fontWeight: "700" }}>الفترة</Text>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        {(Object.keys(periodLabel) as Period[]).map((p) => (
          <Pressable key={p} accessibilityRole="radio" accessibilityState={{ checked: period === p }} onPress={() => { setPeriod(p); setDoc(null); }}
            style={[s.chip, { minHeight: 44, backgroundColor: period === p ? colors.navy : colors.card, borderWidth: 1, borderColor: colors.border }]}>
            <Text style={{ color: period === p ? "#fff" : colors.text, fontWeight: "700" }}>{periodLabel[p]}</Text>
          </Pressable>
        ))}
      </View>
      {period === "custom" && (
        <Card style={{ gap: 8 }}>
          {(["from", "to"] as const).map((k) => (
            <View key={k} style={[s.row, { gap: 8 }]}>
              <Text style={[s.muted, { width: 40 }]}>{k === "from" ? "من" : "إلى"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="يوم أبكر" onPress={() => setCustom((c) => ({ ...c, [k]: shiftDay(c[k], -1) }))} style={s.iconButton}><Icon name="minus" size={16} /></Pressable>
              <Text style={{ flex: 1, textAlign: "center", fontWeight: "700", fontVariant: ["tabular-nums"] }}>{custom[k]}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="يوم أبعد" onPress={() => setCustom((c) => ({ ...c, [k]: shiftDay(c[k], 1) > today ? c[k] : shiftDay(c[k], 1) }))} style={s.iconButton}><Icon name="plus" size={16} /></Pressable>
            </View>
          ))}
          {custom.from > custom.to && <Text style={{ color: colors.red }}>بداية الفترة بعد نهايتها</Text>}
        </Card>
      )}
      <StateButton testID="statement-preview" label="معاينة الكشف" icon="eye" doneLabel="جاهز" disabled={r.from > r.to} onPress={async () => {
        setError("");
        try { setDoc(await api.issueStatement(r.from, r.to, kind)); } catch (e) { setError((e as Error).message); throw e; }
      }} />
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
      {doc && (
        <Card style={{ gap: 8 }} testID="statement-doc">
          <View style={s.row}>
            <Text style={{ fontWeight: "700", flex: 1 }}>{statementKinds.find(([k]) => k === doc.kind)?.[1]}</Text>
            <Text style={[s.muted, { fontVariant: ["tabular-nums"] }]}>{doc.reference}</Text>
          </View>
          <Text style={s.muted}>{doc.captain} · {doc.from} ← {doc.to} · {doc.currency}</Text>
          {doc.kind === "wages" ? (
            <Text style={{ fontWeight: "700" }}>إجمالي الأجور {m(doc.total_in)}</Text>
          ) : (
            <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
              {[["الافتتاحي", m(doc.opening)], ["الزيادات", "+" + m(doc.total_in)], ["النقص", "−" + m(doc.total_out)], ["الختامي", m(doc.closing)]].map(([k, v]) => (
                <View key={k} style={{ minWidth: "40%", flexGrow: 1 }}><Text style={[s.muted, { fontSize: 12 }]}>{k}</Text><Text style={{ fontWeight: "700" }}>{v}</Text></View>
              ))}
            </View>
          )}
          <Text style={s.muted}>{doc.rows.length} حركة</Text>
          {doc.rows.slice(0, 20).map((x, i) => (
            <View key={i} style={[s.row, { gap: 6, borderTopWidth: 1, borderColor: colors.border, paddingTop: 6 }]}>
              <Text style={[s.muted, { fontSize: 12, width: 56 }]}>{clock(x.at)}</Text>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>{x.title}{x.order_no ? " #" + x.order_no : x.request_no ? " #" + x.request_no : ""}</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: Number(x.amount) < 0 ? colors.red : colors.green }}>{m(x.amount)}</Text>
            </View>
          ))}
          {doc.rows.length > 20 && <Text style={s.muted}>و{doc.rows.length - 20} حركة أخرى في الملف</Text>}
          <View style={[s.row, { gap: 8 }]}>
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
        </Card>
      )}
    </ScrollView>
  );
}

// ───────── The financial centre ─────────
export function FinanceCenter({ captain, currency, hidden, refresh, onToggleHidden, onHub, onLedger, onStatement, onRound, onPickups, onPeer }: {
  captain: string; currency: string; hidden: boolean; refresh?: Refresh;
  onToggleHidden: () => void; onHub: () => void; onLedger: (q: { from?: string; to?: string; kind?: string | null }) => void;
  onStatement: (kind?: StatementDoc["kind"]) => void; onRound: () => void; onPickups: () => void;
  onPeer?: () => void;
}) {
  const { colors, s } = useTheme();
  const [today] = useState(() => damascusDay());
  const [period, setPeriod] = useState<Period>("today");
  const [custom] = useState({ from: shiftDay(today, -6), to: today });
  const [o, setO] = useState<AccountOverview | null>(null), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [how, setHow] = useState(false), [receipt, setReceipt] = useState<number | null>(null);
  const r = useMemo(() => range(period, custom, today), [period, custom, today]);
  const read = useRef(0);
  const m = useCallback((n: number) => (hidden ? "••••" : money(n, currency)), [hidden, currency]);
  const load = useCallback(async () => {
    const n = ++read.current;
    setLoading(true);
    setError("");
    try { const x = await api.accountOverview(r.from, r.to); if (n === read.current) setO(x); }
    catch (e) { if (n === read.current) setError((e as Error).message); }
    finally { if (n === read.current) setLoading(false); }
  }, [r]);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  const maxDay = Math.max(1, ...(o?.days || []).map((d) => d.delivered));
  const tile = (key: string, icon: string, title: string, main: string, sub: string, onPress: () => void) => (
    <Pressable key={key} testID={"summary-" + key} accessibilityRole="button" accessibilityLabel={`${title}: ${main}. ${sub}`} onPress={onPress}
      style={({ pressed }) => [s.card, { flexBasis: "47%", flexGrow: 1, gap: 4, padding: 12, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[s.row, { gap: 6 }]}><Icon name={icon} size={16} color={colors.primary} /><Text style={[s.muted, { fontSize: 12, flex: 1 }]} numberOfLines={1}>{title}</Text></View>
      <Text style={{ fontWeight: "700", fontSize: 17, fontVariant: ["tabular-nums"] }} numberOfLines={1} adjustsFontSizeToFit>{main}</Text>
      <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={2}>{sub}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1 }}>
    <Pull refresh={refresh ? { ...refresh, onRefresh: () => { refresh.onRefresh(); void load(); } } : undefined}>
      <ScrollView contentContainerStyle={s.content} testID="account-screen">
        {/* Header: «حسابي — مركزك المالي», the captain, the last update; settings live behind the gear. */}
        <View style={[s.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={s.pageTitle}>حسابي</Text>
            <Text style={[s.muted, { fontSize: 13 }]}>مركزك المالي · {captain}{o ? " · آخر تحديث " + clock(o.as_of) : ""}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} onPress={onToggleHidden} style={s.iconButton}>
            <Icon name={hidden ? "eye" : "lock"} size={20} />
          </Pressable>
          <Pressable testID="open-hub" accessibilityRole="button" accessibilityLabel="الإعدادات والمزيد" onPress={onHub} style={s.iconButton}>
            <Icon name="sliders" size={20} />
          </Pressable>
        </View>
        {/* The main card: what is owed now (custody), and how it formed. */}
        <LinearGradient colors={colors.dark ? ["#123528", "#1E4F3E"] : [colors.navy, colors.action]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={{ borderRadius: 24, padding: 18, gap: 8 }}>
          <Text style={{ color: "rgba(255,255,255,.8)", fontSize: 13 }}>المتبقي لتسليمه للإدارة (عهدتك الآن)</Text>
          {o ? (
            hidden ? <Text style={{ color: "#fff", fontSize: 32, fontWeight: "700" }}>••••</Text>
              : <RollingNumber value={Number(o.balance)} format={(n) => money(n, currency)} style={{ color: "#fff", fontSize: 32, lineHeight: 50, fontWeight: "700" }} />
          ) : <Skeleton h={44} w="70%" />}
          <View style={[s.row, { gap: 8 }]}>
            <Pressable testID="how-formed" accessibilityRole="button" onPress={() => setHow(true)} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: "rgba(255,255,255,.16)", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>كيف تكوّن هذا المبلغ؟</Text>
            </Pressable>
            <Text style={{ color: "rgba(255,255,255,.7)", fontSize: 12, flex: 1 }}>عهدة نقدية وليست أرباحك</Text>
          </View>
        </LinearGradient>
        {o?.peer_reserved != null && <Card style={{ gap: 4 }}>
          <View style={s.row}><Text style={[s.muted, { flex: 1 }]}>محجوز لتحويلات معلّقة</Text><Text>{m(Number(o.peer_reserved))}</Text></View>
          <View style={s.row}><Text style={[s.muted, { flex: 1 }]}>متاح للتحويل والتسديد</Text><Text style={{ fontWeight: "700" }}>{m(Number(o.peer_available))}</Text></View>
        </Card>}
        {/* Shortcuts: today's ledger is one tap from the first screen. */}
        <View style={[s.row, { gap: 8 }]}>
          {[["سجل اليوم", "receipt", () => onLedger({ from: today, to: today })], ["كشف حساب", "chart", () => onStatement("all")],
            ["التسديدات", "wallet", () => onLedger({ from: r.from, to: r.to, kind: "admin_payment" })], ["الأجور", "cash", () => onStatement("wages")]].map(([label, icon, go]) => (
            <Pressable key={label as string} testID={"shortcut-" + label} accessibilityRole="button" accessibilityLabel={label as string} onPress={go as () => void}
              style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 4, paddingVertical: 10, borderRadius: 16, backgroundColor: pressed ? colors.soft : colors.card, borderWidth: 1, borderColor: colors.border })}>
              <Icon name={icon as string} size={20} color={colors.primary} />
              <Text style={{ fontSize: 12, fontWeight: "700" }} numberOfLines={1}>{label as string}</Text>
            </Pressable>
          ))}
        </View>
        {/* The period of the summaries, written out. */}
        <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
          {(["today", "week", "month"] as Period[]).map((p) => (
            <Pressable key={p} accessibilityRole="radio" accessibilityState={{ checked: period === p }} onPress={() => setPeriod(p)}
              style={[s.chip, { backgroundColor: period === p ? colors.navy : colors.card, borderWidth: 1, borderColor: colors.border }]}>
              <Text style={{ color: period === p ? "#fff" : colors.text, fontWeight: "700", fontSize: 13 }}>{periodLabel[p]}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => onLedger({ from: custom.from, to: custom.to })} style={[s.chip, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}>
            <Text style={{ fontWeight: "700", fontSize: 13 }}>فترة مخصصة</Text>
          </Pressable>
        </View>
        {!!error && (
          <View style={{ gap: 6 }}>
            <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>
            <StateButton outline label="إعادة المحاولة" onPress={load} />
          </View>
        )}
        {loading && !o ? (
          <View style={{ gap: 10 }}><View style={[s.row, { gap: 10 }]}><Skeleton h={96} w="48%" /><Skeleton h={96} w="48%" /></View><Skeleton h={120} /></View>
        ) : o && (
          <>
            <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
              {tile("orders", "box", "الطلبات المسلّمة", `${o.orders.count} · ${m(o.orders.value)}`,
                Number(o.orders.collected) !== Number(o.orders.value) ? `المحصّل فعلياً ${m(o.orders.collected)}` : "المحصّل مطابق لقيمتها",
                () => onLedger({ from: r.from, to: r.to, kind: "collection" }))}
              {tile("pickups", "cash", "طلبات القبض المسلّمة", `${o.pickups.count} · ${m(o.pickups.deducted)}`, `خُصم من العهدة · للمسوّقات ${m(o.pickups.net)} · أجرتك ${m(o.pickups.fees)}`, onPickups)}
              {tile("payments", "wallet", "المسلّم للإدارة", m(o.payments.total), `${o.payments.count} تسديد معتمد`, () => onLedger({ from: r.from, to: r.to, kind: "admin_payment" }))}
              {tile("wages", "chart", "أجورك", m(Number(o.wages.delivery) + Number(o.wages.pickup)), `توصيل ${m(o.wages.delivery)} · قبض ${m(o.wages.pickup)}`, () => onStatement("wages"))}
              {Number(o.adjustments.count) > 0 && tile("adjust", "undo", "تسويات ومرتجعات", m(o.adjustments.total), `${o.adjustments.count} قيد`, () => onLedger({ from: r.from, to: r.to, kind: "adjustment" }))}
            </View>
            <Card style={{ gap: 8 }}>
              <View style={s.row}>
                <Text style={{ fontWeight: "700", flex: 1 }}>ملخص {periodLabel[period]} المالي</Text>
                <Text style={[s.muted, { fontSize: 12 }]}>{o.from === o.to ? o.from : `${o.from} ← ${o.to}`}</Text>
              </View>
              <View style={[s.row, { flexWrap: "wrap", gap: 10 }]}>
                {[["العمليات", String(o.flow.count)], ["الزيادة", "+" + m(o.flow.in)], ["النقص", "−" + m(o.flow.out)], ["الصافي", (Number(o.flow.net) >= 0 ? "+" : "−") + m(Math.abs(o.flow.net))]].map(([k, v]) => (
                  <View key={k} style={{ minWidth: "22%", flexGrow: 1 }}><Text style={[s.muted, { fontSize: 12 }]}>{k}</Text><Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v}</Text></View>
                ))}
              </View>
              {o.recent.map((x) => <LedgerRow key={x.seq} r={x} currency={currency} m={m} onPress={() => setReceipt(x.seq)} />)}
              {!o.recent.length && <Text style={s.muted}>لا حركات بعد.</Text>}
              <StateButton outline label="عرض السجل كاملاً" icon="receipt" onPress={async () => onLedger({ from: r.from, to: r.to })} />
            </Card>
            {onPeer && <StateButton testID="finance-peer-transfer" label="تحويل لكابتن" icon="cash" outline onPress={async () => onPeer()} />}
            <Pressable testID="close-round" accessibilityRole="button" onPress={onRound}
              style={({ pressed }) => [s.card, s.row, { gap: 10, opacity: pressed ? 0.85 : 1 }]}>
              <Icon name="lock" size={22} color={colors.primary} />
              <View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>إقفال جولة اليوم</Text><Text style={[s.muted, { fontSize: 12 }]}>مراجعة المسلّم والمؤجل والمرتجع والمطلوب للإدارة</Text></View>
              <Icon name="chev" size={16} color={colors.muted} />
            </Pressable>
            {/* Delivery count is secondary and separate from money. */}
            {!!o.days.length && (
              <Card style={{ gap: 8 }}>
                <Text style={{ fontWeight: "700" }}>تسليماتك</Text>
                <View style={[s.row, { alignItems: "flex-end", gap: 6, height: 70 }]}>
                  {o.days.map((d) => (
                    <View key={d.day} style={{ flex: 1, alignItems: "center", gap: 2 }} accessible accessibilityLabel={`${d.day}: ${d.delivered} طلب`}>
                      <Text style={[s.muted, { fontSize: 11 }]}>{d.delivered}</Text>
                      <View style={{ width: "70%", height: 6 + (d.delivered / maxDay) * 44, borderRadius: 6, backgroundColor: d.day === today ? colors.accent : colors.soft }} />
                      <Text style={[s.muted, { fontSize: 10 }]}>{d.day === today ? "اليوم" : d.day.slice(8)}</Text>
                    </View>
                  ))}
                </View>
              </Card>
            )}
            {o.backfilled_until && <Text style={[s.muted, { fontSize: 12 }]}>الحركات حتى {when(o.backfilled_until)} مُرحّلة من السجل السابق بقيمها الحالية.</Text>}
          </>
        )}
      </ScrollView>
    </Pull>
      {how && o && (
        <Sheet title="كيف تكوّن هذا المبلغ؟" onClose={() => setHow(false)}>
          <Text style={s.muted}>{periodLabel[period]}: {o.from === o.to ? o.from : `${o.from} ← ${o.to}`}</Text>
          {[["رصيدك في بداية الفترة", m(o.opening)], ["+ تحصيل الطلبات المسلّمة", m(o.orders.collected)], ["− صرف طلبات القبض (الصافي + الأجرة)", m(o.pickups.deducted)],
            ["− ما سلّمته للإدارة", m(o.payments.total)], ["− أجور طلبات مدفوعة من الرصيد", m(o.wallet_fees ?? 0)], ["± تسويات ومرتجعات", m(o.adjustments.total)]].map(([k, v]) => (
            <View key={k} style={[s.row, { paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }]}><Text style={{ flex: 1 }}>{k}</Text><Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v}</Text></View>
          ))}
          <View style={s.row}><Text style={{ flex: 1, fontWeight: "700" }}>= {o.to === today ? "المتبقي الآن" : "رصيد نهاية الفترة"}</Text><Text style={{ fontWeight: "700", fontSize: 18 }}>{m(o.closing)}</Text></View>
          <Text style={[s.muted, { fontSize: 12 }]}>طلب القبض يخصم قيمته كاملة مرة واحدة. أجورك ليست جزءاً من العهدة.</Text>
        </Sheet>
      )}
      {receipt !== null && <EntryReceipt seq={receipt} currency={currency} m={m} onClose={() => setReceipt(null)} />}
    </View>
  );
}
