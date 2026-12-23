// «إقفال الجولة» (3.4): a review of what was delivered, what is postponed, which parcels go back and what is owed to
// the administration — every number opens its records — then a numbered statement for review. Closing moves no cash
// and no stock; the administration confirms receipt on its own paths.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, ScrollView, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Card, Empty, Icon, Sheet, StatusBadge, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { StateButton } from "./StateButton";
import { api, ConflictError } from "../services/api";
import { FinanceWindow } from "./FinanceWindow";
import { RoundChecks } from "./RoundChecks";
import { ListLoading } from "./Loading";
import { followupReview } from "../domain/round-review";
import type { Order, Stock } from "../domain/types";
import { useLiveRevision } from "../services/liveBus";
import { isShipping } from "../domain/shipping";
import { money, statuses } from "../domain/model";
import { clock, roundMoneyRows, when, windowLabel, type Round, type RoundSummary, type Followup } from "../domain/operations34";

function Appear({ index, children }: { index: number; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { v.setValue(1); return; }
    const run = Animated.timing(v, { toValue: 1, duration: 260, delay: 60 * index, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    run.start();
    return () => run.stop();
  }, [motion, v, index]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

export function RoundCloseScreen({ currency, hidden, onBack, onOrder, onLedger, orders = [], stock = [], followups = [], onPayments, onPeer, readonly = false }: {
  orders?: Order[]; stock?: Stock[]; followups?: Followup[]; readonly?: boolean;
  onPayments?: () => void; onPeer?: (kind: "cash" | "stock", id: string) => void;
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
  const revision = useLiveRevision("money", !readonly && !done);
  const deliveryRevision = useLiveRevision("deliveries", !readonly && !done);
  const reading = useRef({token:0});
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const previous = useRef<RoundSummary | null>(null);
  const load = useCallback(async () => {
    setError("");
    const token = ++reading.current.token;
    try {
      const current = await api.roundPreview();
      if (token !== reading.current.token) return;
      if (previous.current && (previous.current.last_seq !== current.last_seq || previous.current.from !== current.from)) setChanged(true);
      previous.current = current;
      setP(current);
    } catch (e) { if (token === reading.current.token) setError((e as Error).message); }
  }, []);
  useEffect(() => {
    let active = true;
    const request = reading.current;
    queueMicrotask(() => { if (active && !done) void load(); });
    return () => {active = false; request.token++;};
  }, [load, revision, deliveryRevision, done]);
  const extra = p ? followupReview(p, orders.filter(o=>!isShipping(o)), followups) : [];

  const day = (iso: string) => {
    const d = new Date(new Date(iso).getTime() + 3 * 3600_000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  };
  const number = (key: "delivered" | "postponed" | "returns", label: string, value: number, icon: string, idx: number) => (
    <Appear key={key} index={idx}>
      <Pressable testID={"round-" + key} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setOpen(key)}
        style={({ pressed }) => [s.row, { minHeight: 52, borderTopWidth:idx===1?0:1, borderColor:colors.border, gap: 9, opacity: pressed ? 0.85 : 1 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 13, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={20} color={colors.primary} /></View>
        <Text style={{ flex: 1, fontWeight: "700" }}>{label}</Text>
        <Text style={{ fontWeight: "700", color:colors.primary, backgroundColor:colors.soft, borderRadius:9,paddingHorizontal:7,fontSize: 13, fontVariant: ["tabular-nums"] }}>{value}</Text>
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
    <FinanceWindow inline title="إقفال الجولة" onBack={onBack} busy={busy}>
      <ScrollView contentContainerStyle={s.content} testID="round-screen">
        {!p && !error && <ListLoading count={3} label="جارٍ إعداد مراجعة الجولة"/>}
        {!!error && (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>
            <StateButton outline label="إعادة المحاولة" onPress={load} />
          </View>
        )}
        {p && (
          <>
            <Appear index={0}>
              <View style={[s.row,{gap:6}]}>
                <Text style={{flex:1,fontWeight:"700"}}>{p.captain} · {when(p.from)}</Text>
                <Text style={[s.muted,{fontSize:12,color:colors.primary,backgroundColor:colors.soft,borderRadius:8,padding:5}]}>دمشق · {clock(p.to)}</Text>
              </View>
              {p.previous&&<Text style={s.muted}>الجولة السابقة رقم {p.previous.round_no} · {p.previous.status==="acknowledged"?"روجعت":"بانتظار المراجعة"}</Text>}
            </Appear>
            {changed&&<Pressable testID="round-update" accessibilityRole="button" onPress={()=>{setChanged(false);setNotice("");}} style={[s.row,{minHeight:48,gap:6,backgroundColor:colors.warningFill,padding:8,borderRadius:12}]}>
              <Text style={{flex:1,color:colors.warning}}>تغيّرت العهدة. راجع القيم الجديدة قبل الإقفال.</Text>
              <Text style={{color:colors.primary,fontWeight:"700"}}>راجعت التغيير</Text>
            </Pressable>}
            {!!notice&&!changed&&<Text accessibilityRole="alert" style={{color:colors.warning}}>{notice}</Text>}
            <Card style={{paddingVertical:2,gap:0}}>
              {number("delivered", "سُلّمت للزبائن", p.delivered.length, "checkc", 1)}
              {number("postponed", "مؤجّلة ومتابعة", p.postponed.length + extra.length, "calendar", 2)}
              {number("returns", "طرود للإعادة", p.returns.length, "undo", 3)}
            </Card>
            <Appear index={4}>
              <Pressable testID="round-money" accessibilityRole="button" onPress={() => onLedger({ from: day(p.from), to: day(p.to) })}
                style={({ pressed }) => [s.card, { gap: 6, opacity: pressed ? 0.9 : 1 }]}>

                {/* One rule builds the lines (roundMoneyRows): peer rows only on a server that has peer operations, and the
                    wallet deposits line only in a round that has them, so the lines always add up to «المطلوب الآن». */}
                {roundMoneyRows(p.money).filter(([,v],i)=>i===0||v!==0).map(([k, v]) => (
                  <View key={k} style={s.row}><Text style={[s.muted, { flex: 1 }]}>{k}</Text><Text style={{ fontWeight:"700", fontSize:14, fontVariant: ["tabular-nums"] }}>{m(v)}</Text></View>
                ))}
                <View style={s.hr} />
                <View style={s.row}><Text style={{ flex: 1, fontWeight: "700" }}>المطلوب الآن</Text><Text testID="round-closing" style={{ fontWeight: "700", color:colors.primary, fontSize: 18, fontVariant: ["tabular-nums"] }}>{m(p.money.closing)}</Text></View>

                {!!p.pendingPeer?.length && <Text style={[s.muted, { fontSize: 12 }]}>عمليات بين الكباتن بانتظار المطابقة: {p.pendingPeer.length} · تبقى محجوزة بعد الإقفال.</Text>}
              </Pressable>
            </Appear>
            <RoundChecks key={p.from} round={p} hidden={hidden} readonly={readonly} stock={stock} onPayments={onPayments} onPeer={onPeer}
              ledger={()=>onLedger({from:day(p.from),to:day(p.to)})}/>
            <View style={[s.row,{backgroundColor:colors.soft,borderRadius:12,padding:9,gap:6}]}>
              <Icon name="info" size={16}/>
              <Text style={[s.muted,{fontSize:13,flex:1}]}>الإقفال يرسل كشفاً للإدارة. تظل العهدة والطرود والمواعيد قائمة حتى تسويتها.</Text>
            </View>
          </>
        )}
      </ScrollView>
      {p && (
        <View style={[s.sheetFooter, { backgroundColor: colors.bg }]}>
          <StateButton testID="round-submit" disabled={readonly||changed||!!error||busy} label={readonly?"اتصل بالإنترنت للإقفال":"إقفال الجولة للمراجعة"} icon="lock" savingLabel="جارٍ الإقفال…" doneLabel="أُقفلت" onPress={async () => {
            setNotice(""); setBusy(true);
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
              } else setNotice((e as Error).message);
              throw e;
            } finally {setBusy(false);}
          }} />
        </View>
      )}
      {p && open && (
        <Sheet edge title={open === "delivered" ? "سُلّمت للزبائن" : open === "postponed" ? "مؤجّلة ومتابعة" : "طرود يجب إرجاعها"} onClose={() => setOpen(null)}>
          {open === "returns" && <Text style={[s.muted, { fontSize: 13 }]}>طلبات خرجت معك ثم أُلغيت أو أُرجعت. تسليم الطرود يُثبت عند استلام الإدارة لها، ولا يضيف الإقفال مخزوناً.</Text>}
          {(open === "delivered" ? p.delivered : open === "postponed" ? [...p.postponed,...extra] : p.returns).length === 0 && <Empty title="لا شيء هنا" detail="" />}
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
          {open === "postponed" && extra.map(o=><Pressable key={o.id} accessibilityRole="button" onPress={()=>{setOpen(null);onOrder(o.id);}}
            style={[s.row,{minHeight:48,gap:8,borderBottomWidth:1,borderColor:colors.border}]}>
            <Text style={{flex:1}}>#{o.order_no} · {o.customer_name}</Text>
            <StatusBadge label={statuses[o.status].label} tone="warning"/>
            <Icon name="chev" size={15}/>
          </Pressable>)}
          {open === "returns" && p.returns.map((x) => (
            <Pressable key={x.order_id} onPress={() => { setOpen(null); onOrder(x.order_id); }} style={[s.row, { minHeight: 48, borderBottomWidth: 1, borderColor: colors.border }]}>
              <Text style={{ flex: 1 }}>#{x.order_no} · {x.customer}</Text><Text style={[s.muted, { fontSize: 12 }]}>{x.pieces} قطعة · {x.status === "returned" ? "مرتجع" : "ملغى"}</Text>
            </Pressable>
          ))}
        </Sheet>
      )}
    </FinanceWindow>
  );
}
