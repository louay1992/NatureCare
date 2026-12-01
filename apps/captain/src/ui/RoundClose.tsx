// «إقفال جولة اليوم» (3.4): a review of what was delivered, what is postponed, which parcels go back and what is owed to
// the administration — every number opens its records — then a numbered statement for review. Closing moves no cash
// and no stock; the administration confirms receipt on its own paths.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, ScrollView, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Card, Empty, Icon, Sheet, StatusBadge, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { StateButton } from "./StateButton";
import { api, ConflictError } from "../services/api";
import { money } from "../domain/model";
import { clock, when, windowLabel, type Round, type RoundSummary } from "../domain/operations34";

function Appear({ index, children }: { index: number; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (motion) Animated.timing(v, { toValue: 1, duration: 260, delay: 60 * index, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
  }, [motion, v, index]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

export function RoundCloseScreen({ currency, hidden, onBack, onOrder, onLedger }: {
  currency: string; hidden: boolean; onBack: () => void; onOrder: (id: string) => void; onLedger: (q: { from?: string; to?: string; kind?: string | null }) => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [p, setP] = useState<RoundSummary | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [open, setOpen] = useState<"delivered" | "postponed" | "returns" | null>(null);
  const [done, setDone] = useState<Round | null>(null);
  const request = useRef(randomUUID());
  const stampV = useAnimatedValue(0);
  const m = (n: number) => (hidden ? "••••" : money(n, currency));
  const load = useCallback(async () => {
    setError("");
    try { setP(await api.roundPreview()); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  const day = (iso: string) => {
    const d = new Date(new Date(iso).getTime() + 3 * 3600_000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  };
  const number = (key: "delivered" | "postponed" | "returns", label: string, value: number, icon: string, idx: number) => (
    <Appear key={key} index={idx}>
      <Pressable testID={"round-" + key} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setOpen(key)}
        style={({ pressed }) => [s.card, s.row, { gap: 10, opacity: pressed ? 0.85 : 1 }]}>
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={20} color={colors.primary} /></View>
        <Text style={{ flex: 1, fontWeight: "700" }}>{label}</Text>
        <Text style={{ fontWeight: "700", fontSize: 20, fontVariant: ["tabular-nums"] }}>{value}</Text>
        <Icon name="chev" size={16} color={colors.muted} />
      </Pressable>
    </Appear>
  );
  if (done) {
    return (
      <ScrollView contentContainerStyle={s.content} testID="round-done">
        <Card style={{ gap: 10, alignItems: "center", paddingVertical: 24, borderStyle: "dashed", borderWidth: 1, borderColor: colors.border }}>
          <Animated.View style={{ transform: [{ scale: stampV.interpolate({ inputRange: [0, 1], outputRange: [1.6, 1] }) }, { rotate: "-8deg" }], opacity: stampV }}>
            <View style={{ borderWidth: 3, borderColor: colors.green, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 4 }}>
              <Text style={{ color: colors.green, fontWeight: "700", fontSize: 18 }}>أُرسلت للمراجعة</Text>
            </View>
          </Animated.View>
          <Text style={{ fontWeight: "700", fontSize: 20 }}>الجولة رقم {done.round_no}</Text>
          <Text style={s.muted}>{when(done.period_from)} ← {clock(done.period_to)}</Text>
          <Text style={{ fontWeight: "700" }}>المطلوب للإدارة {m(done.snapshot.money.closing)}</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>الإقفال كشف مرجعي يراه الطرفان. لم يُسلَّم نقد ولم تُستلم طرود بهذا الإجراء؛ تؤكد الإدارة الاستلام بمساره.</Text>
        </Card>
        <StateButton outline label="رجوع إلى حسابي" onPress={async () => onBack()} />
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.content} testID="round-screen">
        <View style={[s.row, { gap: 8 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="رجوع إلى حسابي" onPress={onBack} style={s.iconButton}><Icon name="back" size={20} /></Pressable>
          <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>إقفال جولة اليوم</Text>
        </View>
        {!p && !error && <View style={{ gap: 10 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={[s.card, { height: 64, backgroundColor: colors.soft, opacity: 0.6 }]} />)}</View>}
        {!!error && (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>
            <StateButton outline label="إعادة المحاولة" onPress={load} />
          </View>
        )}
        {p && (
          <>
            <Appear index={0}>
              <Card style={{ gap: 4 }}>
                <Text style={{ fontWeight: "700" }}>{p.captain}</Text>
                <Text style={s.muted}>الفترة: {when(p.from)} ← {clock(p.to)} (بتوقيت دمشق)</Text>
                <Text style={[s.muted, { fontSize: 12 }]}>آخر مزامنة {clock(p.to)}{p.previous ? ` · الجولة السابقة رقم ${p.previous.round_no} (${p.previous.status === "acknowledged" ? "روجعت" : "بانتظار المراجعة"})` : ""}</Text>
              </Card>
            </Appear>
            {!!notice && <Text accessibilityRole="alert" style={{ color: colors.warning }}>{notice}</Text>}
            {number("delivered", "سُلّمت للزبائن", p.delivered.length, "checkc", 1)}
            {number("postponed", "مؤجلة ومواعيدها", p.postponed.length, "hourglass", 2)}
            {number("returns", "طرود يجب إرجاعها", p.returns.length, "undo", 3)}
            <Appear index={4}>
              <Pressable testID="round-money" accessibilityRole="button" onPress={() => onLedger({ from: day(p.from), to: day(p.to) })}
                style={({ pressed }) => [s.card, { gap: 6, opacity: pressed ? 0.9 : 1 }]}>
                <Text style={{ fontWeight: "700" }}>المطلوب تسليمه للإدارة ({p.currency})</Text>
                {[["رصيد بداية الجولة", p.money.opening], ["+ التحصيل الفعلي", p.money.collections],
                  // Peer rows only on a server that has peer operations; an older server never reports them as zero.
                  ...(p.money.peer_in == null ? [] : [["+ تحويلات الكباتن الواردة", p.money.peer_in], ["− تحويلات الكباتن الصادرة", -(p.money.peer_out || 0)]]), ["− طلبات القبض المنفذة", -p.money.pickups], ["− التسديدات", -p.money.payments], ["− أجور طلبات مدفوعة من الرصيد", -(p.money.wallet_fees ?? 0)], ["± التسويات", p.money.adjustments]].map(([k, v]) => (
                  <View key={k as string} style={s.row}><Text style={[s.muted, { flex: 1 }]}>{k as string}</Text><Text style={{ fontVariant: ["tabular-nums"] }}>{m(Number(v))}</Text></View>
                ))}
                <View style={s.hr} />
                <View style={s.row}><Text style={{ flex: 1, fontWeight: "700" }}>المطلوب الآن</Text><Text testID="round-closing" style={{ fontWeight: "700", fontSize: 22, fontVariant: ["tabular-nums"] }}>{m(p.money.closing)}</Text></View>
                <Text style={[s.muted, { fontSize: 12 }]}>من دفتر العهدة. اضغط لعرض الحركات التي كوّنته.</Text>
                {!!p.pendingPeer?.length && <Text style={[s.muted, { fontSize: 12 }]}>عمليات بين الكباتن بانتظار المطابقة: {p.pendingPeer.length} · تبقى محجوزة بعد الإقفال.</Text>}
              </Pressable>
            </Appear>
          </>
        )}
      </ScrollView>
      {p && (
        <View style={[s.sheetFooter, { backgroundColor: colors.bg }]}>
          <StateButton testID="round-submit" label="إقفال الجولة للمراجعة" icon="lock" savingLabel="جارٍ الإقفال…" doneLabel="أُقفلت" onPress={async () => {
            setNotice("");
            try {
              const r = await api.closeRound(request.current, p.last_seq);
              setDone(r);
              stampV.setValue(0);
              if (motion) Animated.spring(stampV, { toValue: 1, speed: 10, bounciness: 14, useNativeDriver: Platform.OS !== "web" }).start();
              else stampV.setValue(1);
            } catch (e) {
              if (e instanceof ConflictError && e.detail.code === "round_changed") {
                setNotice("تغيّرت الحركات أثناء المراجعة؛ حدّثنا الملخص. راجعه ثم أقفل.");
                request.current = randomUUID();
                await load();
              }
              throw e;
            }
          }} />
        </View>
      )}
      {p && open && (
        <Sheet title={open === "delivered" ? "سُلّمت للزبائن" : open === "postponed" ? "الطلبات المؤجلة" : "طرود يجب إرجاعها"} onClose={() => setOpen(null)}>
          {open === "returns" && <Text style={[s.muted, { fontSize: 13 }]}>طلبات خرجت معك ثم أُلغيت أو أُرجعت. تسليم الطرود يُثبت عند استلام الإدارة لها، ولا يضيف الإقفال مخزوناً.</Text>}
          {(open === "delivered" ? p.delivered : open === "postponed" ? p.postponed : p.returns).length === 0 && <Empty title="لا شيء هنا" detail="" />}
          {open === "delivered" && p.delivered.map((x) => (
            <Pressable key={x.order_id} onPress={() => { setOpen(null); onOrder(x.order_id); }} style={[s.row, { minHeight: 48, borderBottomWidth: 1, borderColor: colors.border }]}>
              <Text style={{ flex: 1 }}>#{x.order_no} · {x.customer}</Text><Text style={[s.muted, { fontSize: 12 }]}>{clock(x.at)}</Text>
              <Text style={{ fontWeight: "700", marginStart: 8 }}>{m(x.amount)}</Text>
            </Pressable>
          ))}
          {open === "postponed" && p.postponed.map((x) => (
            <Pressable key={x.order_id} onPress={() => { setOpen(null); onOrder(x.order_id); }} style={[s.row, { minHeight: 48, borderBottomWidth: 1, borderColor: colors.border }]}>
              <Text style={{ flex: 1 }}>#{x.order_no} · {x.customer}</Text>
              <Text style={[s.muted, { fontSize: 12 }]}>{windowLabel(x.deliver_from, x.deliver_to)}</Text>
              <StatusBadge label={x.confirmed ? "مؤكد" : "مقترح"} tone={x.confirmed ? "success" : "warning"} />
            </Pressable>
          ))}
          {open === "returns" && p.returns.map((x) => (
            <Pressable key={x.order_id} onPress={() => { setOpen(null); onOrder(x.order_id); }} style={[s.row, { minHeight: 48, borderBottomWidth: 1, borderColor: colors.border }]}>
              <Text style={{ flex: 1 }}>#{x.order_no} · {x.customer}</Text><Text style={[s.muted, { fontSize: 12 }]}>{x.pieces} قطعة · {x.status === "returned" ? "مرتجع" : "ملغى"}</Text>
            </Pressable>
          ))}
        </Sheet>
      )}
    </View>
  );
}
