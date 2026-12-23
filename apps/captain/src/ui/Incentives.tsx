// «حوافز التوصيل» (owner, 8 and 13 December 2026; reference 2.62): the captain's delivery incentive, and «الطلبات
// المؤثرة», the work list of the orders that move his ratio. It runs in cycles of a month from the moment the
// administration switches it on for him, each with the plan of that moment; before the first one it reads «غير مفعّلة».
// Journey: the hub or the orders header → the cycle's tier («غير مصنف» below the first), ratio and amount as an estimate,
// with its end date → the ladder of the four tiers, what each pays per order and its one-time bonus → the counts (each
// opens its orders) → «الطلبات المؤثرة»: call, WhatsApp, remind me, postpone or ask the administration, and back to the
// same place in the list → after the cycle ends: in review,
// approved (a separate entry in his incentive balance) and «مدفوع» once the administration paid it by deducting the
// whole amount from his custody (owner, 12 December 2026).
// Shipping orders never appear here: the server leaves them out of every number, list and alert.
// Motion: the hero rises in, the medal crossfades on a tier change, the ladder's bar glides to the ratio, cards stagger
// in once; reduced motion (the app's switch or the system's) shows each state at once.
import { useLiveRevision } from "../services/liveBus";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { randomUUID } from "expo-crypto";
import { IncentiveMedal, TierLadder, type MedalTier } from "@naturecare/ui";
import { FinanceWindow } from "./FinanceWindow";
import { simulateLate } from "../domain/round-review";
import { api } from "../services/api";
import { date, statuses } from "../domain/model";
import {
  amount, classLabel, cycleSpan, dayName, groupTitle, headline, incentiveState, itemActions, lastResult, percent, sectionTitles,
  type IncentiveHome, type IncentiveItem, type IncentivePage, type ItemClass, type ItemSection, type OrdersGroup,
} from "../domain/incentives";
import { Card, Icon, Sheet, StatusBadge, Text, useTheme } from "./primitives";
import { PullRefresh, Stagger } from "./motion";
import { FieldError, PillButton, Reveal, buzz, native, useStill } from "./ShippingKit";
import { NatureLogoLoader } from "./ShippingMotion";

export type IncentiveAction = "call" | "whatsapp" | "remind" | "postpone" | "decision" | "details";
const webPlain = native ? null : ({ outlineStyle: "none" } as object);
const message = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)) || "تعذّر الاتصال بالخادم";

function Header({ title, detail, backLabel, onBack, testID }: { title: string; detail: string; backLabel: string; onBack?: () => void; testID: string }) {
  const { colors, s } = useTheme();
  return (
    <View style={[s.row, { gap: 10, alignItems: "flex-start" }]}>
      {!!onBack && (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={s.iconButton} hitSlop={4}>
          <Icon name="back" size={20} color={colors.text} />
        </Pressable>
      )}
      <View style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
        <Text accessibilityRole="header" style={{ fontSize: 22, lineHeight: 34, fontWeight: "700" }}>{title}</Text>
        {!!detail&&<Text style={{ fontSize: 13, color: colors.muted }}>{detail}</Text>}
      </View>
    </View>
  );
}

function Waiting({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={{ alignItems: "center", paddingVertical: 48, gap: 10 }}>
      <NatureLogoLoader variant="fetch" size={56} label={label} />
      <Text style={{ color: colors.muted }}>{label}…</Text>
    </View>
  );
}

function Problem({ title, detail, onRetry, icon = "refresh" }: { title: string; detail: string; onRetry?: () => void; icon?: string }) {
  const { colors } = useTheme();
  return (
    <Card style={{ alignItems: "center", gap: 10, paddingVertical: 28 }}>
      <Icon name={icon} size={36} color={colors.muted} />
      <Text style={{ fontWeight: "700", textAlign: "center" }}>{title}</Text>
      <Text style={{ color: colors.muted, textAlign: "center" }}>{detail}</Text>
      {onRetry ? <PillButton label="أعد المحاولة" icon="refresh" onPress={onRetry} /> : null}
    </Card>
  );
}

const countRows: { key: ItemClass; label: string; icon: string; tone: "success" | "danger" | "warning" | "info" | "neutral" }[] = [
  { key: "delivered", label: "مسلَّمة", icon: "checkc", tone: "success" },
  { key: "cancel_counted", label: "إلغاءات مؤثرة", icon: "xc", tone: "danger" },
  { key: "late", label: "معلّقة متأخرة", icon: "hourglass", tone: "warning" },
  { key: "on_time", label: "في موعدها", icon: "calendar", tone: "info" },
  { key: "excluded", label: "مستبعدة بسبب موثق", icon: "info", tone: "neutral" },
];

const steps: { icon: string; title: string; text: string }[] = [
  { icon: "calendar", title: "تبدأ بتفعيل الإدارة", text: "تمتد الدورة شهراً كاملاً من لحظة تفعيلها لحسابك." },
  { icon: "checkc", title: "تسلّم وتتابع", text: "كل طلب توصيل تسلّمه يرفع نسبتك، والإلغاء والتأخير يخفضانها." },
  { icon: "cash", title: "تبلغ باقة", text: "لكل باقة حافز عن كل طلب مسلَّم وحافز إضافي مرة واحدة." },
];

/** «غير مفعّلة»: no cycle has started for him yet. What the incentive is, and that the administration starts it. */
function Inactive({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <>
      <Reveal>
        <View testID="incentive-inactive" style={{ borderRadius: 18, padding: 13, gap: 6, backgroundColor: colors.navy }}>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14 }}>
            <IncentiveMedal tier={null} size={76} label="لا دورة حوافز بعد" />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ color: colors.headerText, fontSize: 13 }}>{incentiveState("inactive").label}</Text>
              <Text testID="incentive-title" accessibilityRole="header" style={{ color: "#fff", fontSize: 22, lineHeight: 32, fontWeight: "700" }}>حوافز التوصيل لم تبدأ بعد</Text>
            </View>
          </View>
          <Text style={{ color: "#fff", fontSize: 14 }}>{text}</Text>
        </View>
      </Reveal>
      <Card style={{ gap: 4 }} testID="incentive-how">
        <Text accessibilityRole="header" style={{ fontWeight: "700", marginBottom: 4 }}>كيف تعمل الحوافز</Text>
        {steps.map((st, i) => (
          <Stagger key={st.title} index={i} group="incentive-how">
            <View style={{ flexDirection: "row-reverse", gap: 12, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}>
                <Icon name={st.icon} size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: "700" }}>{st.title}</Text>
                <Text style={{ fontSize: 13, color: colors.muted }}>{st.text}</Text>
              </View>
            </View>
          </Stagger>
        ))}
      </Card>
    </>
  );
}

/** Whole days left in a running cycle, counted up: «باقي 3 أيام», «آخر يوم». */
function daysLeft(ends: string) {
  const d = Math.ceil((Date.parse(ends) - Date.now()) / 86_400_000);
  return !Number.isFinite(d) || d <= 1 ? "آخر يوم" : d === 2 ? "باقي يومان" : d <= 10 ? `باقي ${d} أيام` : `باقي ${d} يوماً`;
}

/** One amount of the hero: two side by side, or a full row (the total, and every amount on a phone under 360 points). */
function AmountTile({ label, value, testID, wide, strong }: { label: string; value: string; testID: string; wide?: boolean; strong?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={wide
      ? { flexBasis: "100%", flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 10,
          paddingHorizontal: 12, borderRadius: 16, backgroundColor: strong ? "#ffffff24" : "#ffffff14" }
      : { flexGrow: 1, flexBasis: "45%", padding: 12, borderRadius: 16, backgroundColor: "#ffffff14", gap: 2 }}>
      <Text style={{ color: colors.headerText, fontSize: wide ? 13 : 12, flexShrink: 1 }}>{label}</Text>
      <Text testID={testID} style={{ color: "#fff", fontSize: strong ? 20 : 18, fontWeight: "700", flexShrink: 0 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

export function IncentivesScreen({ hidden, readonly, backLabel, onBack, onOrders, cycle: initialCycle = null, onCycle, refreshKey }: {
  hidden: boolean;
  readonly: boolean;
  backLabel: string;
  onBack?: () => void;
  /** Opens «الطلبات المؤثرة» (or one count's orders) for the cycle on screen. */
  onOrders: (cycle: string, span: string, group: OrdersGroup, open: boolean) => void;
  /** The cycle to show first (back from its orders); null: the latest. */
  cycle?: string | null;
  /** He switched to another cycle: kept so the way back from its orders returns to it. */
  onCycle?: (cycle: string | null) => void;
  onNotice?: (text: string, error?: boolean) => void;
  refreshKey?: number;
}) {
  const { colors, s } = useTheme();
  const still = useStill();
  const narrow = useWindowDimensions().width < 360;
  const [tryCount,simulate] = useState<number|null>(null);
  const [cycle, setCycle] = useState<string | null>(initialCycle);
  const [home, setHome] = useState<IncentiveHome | null | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  const [pulling, setPulling] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {mounted.current = true; return () => { mounted.current = false; };}, []);

  const revision=useLiveRevision("deliveries",!readonly&&!cycle);
  const latest=useRef(0);
  const load = useCallback(async (c: string | null = cycle) => {
    const n=++latest.current;
    try {
      const h = await api.incentives(c);
      if (!mounted.current||n!==latest.current) return;
      setHome(h); setLoadError("");
    } catch (e) {
      if (mounted.current&&n===latest.current) setLoadError(message(e));
    }
  }, [cycle]);
  useEffect(() => {
    let active=true;
    queueMicrotask(()=>{if(active)void load(cycle);});
    return ()=>{active=false;};
  }, [cycle,refreshKey,revision,load]);
  const pick = (c: string) => { setHome(undefined); setCycle(c); onCycle?.(c); };

  const header = <Header testID="incentives-back" title="حوافز التوصيل" detail={home?.summary ? "" : "حافز فوق أجر التوصيل، حسب نسبة تسليمك."} backLabel={backLabel} onBack={onBack} />;
  if (home === undefined && !loadError) {
    return <View style={{ flex: 1 }} testID="incentives-screen"><ScrollView contentContainerStyle={[s.content, { gap: 14 }]}>{header}<Waiting label="جارٍ حساب حافزك" /></ScrollView></View>;
  }
  if (home === null || !home) {
    return (
      <View style={{ flex: 1 }} testID="incentives-screen">
        <ScrollView contentContainerStyle={[s.content, { gap: 14 }]}>{header}
          {home === null
            ? <Problem icon="lock" title="حوافز التوصيل غير متاحة بعد" detail="حدّث التطبيق أو تواصل مع الإدارة." />
            : <Problem title="تعذّر جلب حافزك" detail={loadError} onRetry={() => { setLoadError(""); setHome(undefined); void load(); }} />}
        </ScrollView>
      </View>
    );
  }
  const refresh = () => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); };
  if (!home.cycle || !home.summary || home.state === "inactive") {
    return (
      <View style={{ flex: 1 }} testID="incentives-screen">
        <PullRefresh refreshing={pulling} onRefresh={refresh}>
          <ScrollView contentContainerStyle={[s.content, { gap: 14, paddingBottom: 120 }]}>
            {header}
            <Inactive text={incentiveState("inactive").text} />
            {loadError ? <FieldError message={loadError} /> : null}
          </ScrollView>
        </PullRefresh>
      </View>
    );
  }

  const sm = home.summary, cy = home.cycle, st = incentiveState(home.state), head = headline(sm, hidden);
  const open = home.state === "open";
  const tierKey = (sm.tier?.key ?? null) as MedalTier | null;
  const values = Object.fromEntries(home.tiers.map((t) => [t.key, amount(t.per_order, sm.currency)])) as Partial<Record<MedalTier, string>>;
  const bonuses = Object.fromEntries(home.tiers.filter((t) => Number(t.bonus) > 0).map((t) => [t.key, amount(t.bonus, sm.currency)])) as Partial<Record<MedalTier, string>>;
  const others = home.history.filter((h) => h.id !== cy.id);
  const affecting = sm.late + (sm.needs_review || 0);
  const paid = home.state === "paid";
  const settled = home.statement && !open;
  const total = settled ? home.statement!.amount : sm.expected;
  const bonus = settled ? home.statement!.bonus : sm.bonus;
  const demo = simulateLate(sm, home.tiers, tryCount ?? 0);
  const canTry = open && sm.denominator>0 && sm.late>0;

  return (
    <FinanceWindow title="حوافز التوصيل" onBack={onBack} backLabel={backLabel} testID="incentives-screen" closeID="incentives-back">
      <PullRefresh refreshing={pulling} onRefresh={refresh}>
        <ScrollView contentContainerStyle={[s.content, { gap: 8, paddingBottom: 36 }]}>

          {home.history.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8 }} accessibilityRole="tablist">
              {home.history.map((h) => {
                const on = h.id === cy.id;
                return (
                  <Pressable key={h.id} testID={"incentive-cycle-" + h.cycle_no} accessibilityRole="tab" accessibilityState={{ selected: on }}
                    accessibilityLabel={`الدورة ${h.cycle_no}، ${cycleSpan(h)}`} onPress={() => { if (!on) pick(h.id); }}
                    style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: "center", borderWidth: 1,
                      borderColor: on ? colors.action : colors.border, backgroundColor: on ? colors.action : colors.card }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: on ? "#fff" : colors.text }}>الدورة {h.cycle_no}</Text>
                    <Text style={{ fontSize: 11, color: on ? "#ffffffcc" : colors.muted }}>{dayName(h.starts_at)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          <Reveal>
            <View testID="incentive-hero" style={{ borderRadius: 18, padding: 13, gap: 6, backgroundColor: colors.navy }}>
              <View style={s.row}>
                <Text testID="incentive-cycle" style={{color:"#fff",fontWeight:"700",flex:1}}>الدورة {cy.cycle_no}</Text>
                <Text style={{color:colors.headerText,fontSize:12}}>{cycleSpan(cy)}</Text>
              </View>
              <View style={[s.row,{gap:9,flexWrap:"wrap"}]}>
                <View style={{width:64,height:64,alignItems:"center",justifyContent:"center"}}>
                  <Svg width={64} height={64} style={{position:"absolute"}} pointerEvents="none">
                    <Circle cx={32} cy={32} r={29} stroke="#ffffff30" strokeWidth={5} fill="none"/>
                    {!!sm.ratio&&<Circle cx={32} cy={32} r={29} fill="none" stroke={colors.accent} strokeWidth={5}
                      strokeLinecap="round" strokeDasharray={[58*Math.PI,58*Math.PI]} strokeDashoffset={58*Math.PI*(1-sm.ratio)}
                      transform="rotate(-90 32 32)"/>}
                  </Svg>
                  <IncentiveMedal tier={tierKey} size={38} label={sm.tier ? "الباقة " + sm.tier.name : "غير مصنف"} testID="incentive-medal" />
                </View>
                <View style={{flex:1,minWidth:95}}>
                  {sm.denominator>0&&<Text testID="incentive-ratio" style={{fontWeight:"700",fontSize:23,color:"#fff"}}>{percent(sm.ratio_display)}</Text>}
                  <Text testID="incentive-title" accessibilityRole="header" style={{color:"#fff",fontSize:13}}>{!sm.tier&&sm.denominator>0?"غير مصنف":head.title}{sm.denominator>0?" · "+sm.delivered+" من "+sm.denominator:""}</Text>
                </View>
                <View style={{alignItems:"center",maxWidth:"49%"}}>
                  <Text style={{color:colors.headerText,fontSize:12}}>{open?"تقدير الدورة":"حافز الدورة"}</Text>
                  <Text testID="incentive-expected" style={{color:"#fff",fontSize:15,fontWeight:"700"}}>{amount(total,sm.currency,hidden)}</Text>
                </View>
              </View>
              {!!(sm.tier||settled)&&<View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
                <AmountTile label="حافز الطلب" value={amount(sm.per_order, sm.currency, hidden)} testID="incentive-per-order" wide={narrow}/>
                <AmountTile label="الإضافي مرة واحدة" value={amount(bonus, sm.currency, hidden)} testID="incentive-bonus" wide={narrow}/>
              </View>}
              <Text testID="incentive-state" style={{color:colors.headerText,fontSize:13}}>
                {open?[sm.next_tier?"الهدف التالي · "+sm.next_tier.name+" "+percent(sm.next_tier.min_percent):head.body,daysLeft(cy.ends_at)].filter(Boolean).join(" · "):st.text}
              </Text>
            </View>
          </Reveal>
          <Reveal delay={still ? 0 : 60}>
            <View style={{padding:7,borderRadius:14,backgroundColor:colors.card,borderColor:colors.border,borderWidth:1}} testID="incentive-ladder">
              <TierLadder tiers={home.tiers.map((t) => ({ key: t.key as MedalTier, name: t.name, min: t.min }))} current={tierKey} ratio={sm.ratio}
                values={values} bonuses={bonuses} hidden={hidden} />
            </View>
          </Reveal>
          {canTry&&<Pressable testID="incentive-simulate" accessibilityRole="button" onPress={()=>simulate(1)}
            style={({pressed})=>[s.row,{minHeight:52,gap:9,paddingHorizontal:9,borderRadius:12,backgroundColor:pressed?colors.soft:colors.card}]}>
            <Icon name="chart" color={colors.primary} size={20}/>
            <View style={{flex:1}}>
              <Text style={{fontWeight:"700"}}>{sm.next_tier?"كيف أصل للباقة التالية؟":"ما أثر التسليم على نسبتي؟"}</Text>
              <Text style={[s.muted,{fontSize:12}]}>جرّب أثر تسليم الطلبات المتأخرة</Text>
            </View>
            <Icon name="chev" size={16}/>
          </Pressable>}
          {canTry&&tryCount!==null&&<Modal visible transparent onRequestClose={()=>simulate(null)}>
            <Sheet edge title="أثر التسليم على نسبتك" onClose={()=>simulate(null)}
              footer={<PillButton label="عرض الطلبات المتأخرة" icon="hourglass" onPress={()=>{simulate(null);onOrders(cy.id,cycleSpan(cy),"late",open);}} grow/>}>
              <Text>{sm.next_tier?"الباقة التالية · "+sm.next_tier.name+" من "+percent(sm.next_tier.min_percent):head.body}</Text>
              <Text style={s.muted}>اختر عدد التسليمات من الطلبات المتأخرة ({sm.late})</Text>
              <View style={[s.row,{justifyContent:"center",gap:12}]}>
                <Pressable style={s.iconButton} accessibilityRole="button" accessibilityLabel="زيادة طلب" disabled={demo.n>=sm.late} onPress={()=>simulate(demo.n+1)}><Text style={{fontSize:22}}>+</Text></Pressable>
                <Text style={{fontWeight:"700",fontSize:22}}>{demo.n}</Text>
                <Pressable style={s.iconButton} accessibilityRole="button" accessibilityLabel="إنقاص طلب" disabled={!demo.n} onPress={()=>simulate(demo.n-1)}><Text style={{fontSize:22}}>−</Text></Pressable>
              </View>
              <Reveal key={demo.n}>
                <View accessibilityLiveRegion="polite" style={{backgroundColor:colors.soft,padding:12,borderRadius:14,gap:6}}>
                  <Text style={{fontWeight:"700",fontSize:18}}>{percent(Math.floor(demo.ratio*1000)/10)} · {demo.tier?.name||"غير مصنف"}</Text>
                  <Text>{sm.delivered+demo.n} من {sm.denominator} طلباً · محاكاة فقط، لا تغيّر الحافز أو حالة الطلبات.</Text>
                </View>
              </Reveal>
            </Sheet>
          </Modal>}
          {open && sm.denominator > 0 ? (
            <PillButton testID="incentive-affecting" label={affecting ? `الطلبات المؤثرة (${affecting})` : "الطلبات المؤثرة"} icon="hourglass"
              onPress={() => onOrders(cy.id, cycleSpan(cy), "affecting", open)} grow />
          ) : null}

          <Card style={{ gap: 4,padding:10 }} testID="incentive-counts">
            <View style={[s.row,{flexWrap:"wrap",columnGap:9}]}>
            {countRows.map((r, i) => {
              const n = (sm as unknown as Record<string, number>)[r.key === "cancel_counted" ? "cancelled" : r.key] ?? 0;
              return (
                <View key={r.key} style={{flexBasis:i===4||narrow?"100%":"47%",flexGrow:1}}>
                <Stagger index={i} group={"incentive-counts-" + cy.id}>
                  <Pressable testID={"incentive-count-" + r.key} accessibilityRole="button" accessibilityLabel={`${r.label}: ${n}. افتح الطلبات`}
                    onPress={() => onOrders(cy.id, cycleSpan(cy), r.key, open)}
                    style={({ pressed }) => [s.row, { minHeight: 48, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
                    <Text style={{ flex: 1,fontSize:14,fontWeight:"700" }}>{r.label}</Text>
                    <Text style={{fontWeight:"700",fontSize:13,color:colors.primary,backgroundColor:colors.soft,paddingHorizontal:6,borderRadius:8}}>{n}</Text>
                    <Icon name="chev" size={16} color={colors.muted} />
                  </Pressable>
                </Stagger>
                </View>
              );
            })}
            </View>
            <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>
              تُحتسب أعلى باقة بلغتها عند نهاية الدورة، وحافزها الإضافي مرة واحدة بعد مراجعة الإدارة.{" "}
              النسبة = المسلَّمة ÷ (المسلَّمة + الإلغاءات المؤثرة + المعلّقة المتأخرة). طلبات الشحن لا تدخل الحساب.
              {sm.needs_review ? ` ${sm.needs_review} طلب بانتظار تصنيف الإدارة.` : ""}
            </Text>
          </Card>

          {home.saved && home.saved.count > 0 ? (
            <Card style={{ gap: 6 }} testID="incentive-saved">
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text accessibilityRole="header" style={{ fontWeight: "700", flex: 1 }}>طلبات أنقذتها</Text>
                <Text style={{ fontWeight: "700", fontSize: 17 }}>{home.saved.count}</Text>
              </View>
              <Text style={{ fontSize: 13, color: colors.muted }}>تعثّرت هذه الطلبات فتابعتها حتى سلّمتها. يُحتسب كل منها تسليماً واحداً في حافز الدورة.</Text>
              {home.saved.orders.slice(0, 5).map((o) => (
                <View key={o.order_id} style={[s.row, { paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }]}>
                  <Icon name="checkc" size={18} color={colors.green} />
                  <Text style={{ flex: 1 }}>طلب #{o.order_no}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{o.stall_label}</Text>
                </View>
              ))}
            </Card>
          ) : null}

          {!open ? (
            <Card style={{ gap: 10 }} testID="incentive-statement">
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text accessibilityRole="header" style={{ fontWeight: "700", flex: 1 }}>كشف الدورة {cy.cycle_no}</Text>
                <StatusBadge label={st.label} tone={st.tone} icon={paid ? "checkc" : undefined} />
              </View>
              {home.statement && home.ledger && (home.state === "approved" || paid) ? (
                <>
                  <Text style={{ fontSize: 13, color: colors.muted }}>
                    اعتمدته الإدارة{home.statement.approved_at ? " في " + date(home.statement.approved_at) : ""} وسُجّل قيداً مستقلاً في رصيد حوافزك.{" "}
                    {paid ? "صُرف بخصمه من عهدتك؛ أجور التوصيل لم تتغير." : "يُصرف بخصمه من عهدتك، بأمر من الإدارة."}
                  </Text>
                  {Number(home.statement.bonus) > 0 ? (
                    <Text testID="incentive-statement-split" style={{ fontSize: 13 }}>
                      {amount(home.statement.amount - home.statement.bonus, sm.currency, hidden)} عن الطلبات + {amount(home.statement.bonus, sm.currency, hidden)} حافز إضافي
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: "row-reverse", gap: 8 }}>
                    {[["المستحق", home.ledger.entitled], ["المدفوع", home.ledger.paid], ["المتبقي", home.ledger.remaining]].map(([k, v]) => (
                      <View key={k as string} testID={"incentive-ledger-" + k} style={{ flex: 1, padding: 10, borderRadius: 14, backgroundColor: colors.soft, gap: 2 }}>
                        <Text style={{ fontSize: 12, color: colors.muted }}>{k as string}</Text>
                        <Text style={{ fontWeight: "700" }} numberOfLines={1} adjustsFontSizeToFit>{amount(v as number, sm.currency, hidden)}</Text>
                      </View>
                    ))}
                  </View>
                  {home.ledger.payments.map((p) => (
                    <View key={p.id} style={[s.row, { paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }]}>
                      <Icon name="cash" size={18} color={colors.green} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: "700" }}>{p.reference === "خصم من العهدة" ? "خُصم من عهدتك" : "دفعة"} {amount(p.amount, p.currency, hidden)}</Text>
                        <Text style={{ fontSize: 12, color: colors.muted }}>{[p.paid_on, p.reference && p.reference !== "خصم من العهدة" ? "مرجع " + p.reference : ""].filter(Boolean).join(" · ")}</Text>
                      </View>
                    </View>
                  ))}
                  {!paid && home.ledger.paid > 0 ? <Text style={{ fontSize: 13, color: colors.warning }}>دُفع جزء من الحافز؛ تظهر «مدفوع» بعد توثيق كامل المبلغ.</Text> : null}
                </>
              ) : (
                <Text style={{ fontSize: 13, color: colors.muted }}>
                  {home.state === "review" ? "تراجع الإدارة الطلبات المؤثرة قبل الاعتماد. يمكنك طلب مراجعة طلب تراه محتسباً عليك خطأً." : "انتهت الدورة وينتظر كشفها مراجعة الإدارة."}
                </Text>
              )}
            </Card>
          ) : null}

          {home.objections.length ? (
            <Card style={{ gap: 6 }} testID="incentive-objections">
              <Text accessibilityRole="header" style={{ fontWeight: "700" }}>طلبات المراجعة</Text>
              {home.objections.map((o) => (
                <View key={o.order_id} style={[s.row, { paddingVertical: 4 }]}>
                  <Icon name={o.status === "open" ? "hourglass" : "checkc"} size={18} color={o.status === "open" ? colors.warning : colors.green} />
                  <Text style={{ flex: 1, fontSize: 14 }}>{o.status === "open" ? "قيد المراجعة: " + o.note : "قرار الإدارة: " + (o.decision || "حُسم")}</Text>
                </View>
              ))}
            </Card>
          ) : null}

          {others.length ? (
            <Card style={{ gap: 6 }} testID="incentive-history">
              <Text accessibilityRole="header" style={{ fontWeight: "700" }}>دورات أخرى</Text>
              {others.map((h) => (
                <Pressable key={h.id} testID={"incentive-history-" + h.cycle_no} accessibilityRole="button" accessibilityLabel={`الدورة ${h.cycle_no}، ${cycleSpan(h)}، ${incentiveState(h.state).label}`}
                  onPress={() => pick(h.id)} style={({ pressed }) => [s.row, { minHeight: 52, borderTopWidth: 1, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
                  <IncentiveMedal tier={(h.tier as MedalTier) ?? null} size={28} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontWeight: "700" }}>الدورة {h.cycle_no}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{cycleSpan(h)}</Text>
                  </View>
                  {h.amount !== null ? <Text style={{ fontWeight: "700" }}>{amount(h.amount, h.currency, hidden)}</Text> : null}
                  <StatusBadge label={incentiveState(h.state).label} tone={incentiveState(h.state).tone} />
                </Pressable>
              ))}
            </Card>
          ) : null}

          {readonly ? <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center" }}>نسخة محفوظة على الجهاز؛ اتصل بالإنترنت لتحديث الأرقام.</Text> : null}
          {loadError ? <FieldError message={loadError} /> : null}
          <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center" }}>آخر حساب {date(sm.computed_at || sm.measured_at)}</Text>
        </ScrollView>
      </PullRefresh>
    </FinanceWindow>
  );
}

const groups: { key: OrdersGroup; label: string }[] = [
  { key: "affecting", label: "المؤثرة" },
  { key: "late", label: "متأخرة" },
  { key: "cancel_counted", label: "إلغاءات" },
  { key: "delivered", label: "مسلَّمة" },
  { key: "on_time", label: "في موعدها" },
  { key: "excluded", label: "مستبعدة" },
];
/** Where he was in each list, so an action, an order or a sheet brings him back to the same card. */
const listMemory = new Map<string, number>();

const actionLook: Record<IncentiveAction | "objection", { label: string; icon: string }> = {
  call: { label: "اتصل", icon: "phone" },
  whatsapp: { label: "واتساب", icon: "wa" },
  remind: { label: "ذكّرني أتصل", icon: "hourglass" },
  postpone: { label: "أجّل", icon: "calendar" },
  decision: { label: "بحاجة قرار من الإدارة", icon: "note" },
  details: { label: "تفاصيل الطلب", icon: "receipt" },
  objection: { label: "اطلب المراجعة", icon: "edit" },
};

function ItemCard({ item, open, index, onAction, onObjection, readonly }: {
  item: IncentiveItem; open: boolean; index: number; readonly: boolean;
  onAction: (kind: IncentiveAction, id: string) => void; onObjection: (item: IncentiveItem) => void;
}) {
  const { colors, s } = useTheme();
  const actions = itemActions(item, open);
  const tone = item.class === "late" ? colors.warning : item.class === "cancel_counted" ? colors.red : item.class === "delivered" ? colors.green : colors.muted;
  const last = lastResult(item, statuses as unknown as Record<string, { label: string }>);
  const primary = actions.filter((a) => a === "call" || a === "whatsapp");
  const rest = actions.filter((a) => a !== "call" && a !== "whatsapp");
  return (
    <Stagger index={index} group={"incentive-items-" + item.class}>
      <Card style={{ gap: 8, borderRightWidth: 4, borderRightColor: tone }} testID={"incentive-item-" + item.order_no}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Text style={{ fontWeight: "700", fontSize: 17, flex: 1 }}>طلب #{item.order_no}{item.area ? " · " + item.area : ""}</Text>
          <StatusBadge label={classLabel(item.class)} tone={item.class === "late" ? "warning" : item.class === "cancel_counted" ? "danger" : item.class === "delivered" ? "success" : "neutral"} />
        </View>
        {item.reason ? <Text style={{ fontSize: 14 }}>{item.reason}</Text> : null}
        <View style={{ gap: 2 }}>
          {item.due_at ? <Text style={{ fontSize: 13, color: colors.muted }}>{item.class === "late" ? "تأخر منذ " : "الموعد "}{date(item.due_at)}</Text> : null}
          {last ? <Text style={{ fontSize: 13, color: colors.muted }}>آخر نتيجة: {last}{item.last_at ? " · " + date(item.last_at) : ""}</Text> : null}
          {item.objection === "open" ? <Text style={{ fontSize: 13, color: colors.warning }}>طلبت مراجعته؛ يبقى تصنيفه حتى قرار الإدارة.</Text> : null}
        </View>
        {primary.length ? (
          <View style={{ flexDirection: "row-reverse", gap: 8 }}>
            {primary.map((a) => (
              <PillButton key={a} testID={`incentive-${a}-${item.order_no}`} label={actionLook[a].label} icon={actionLook[a].icon} kind="outline" grow
                disabled={readonly} onPress={() => onAction(a as IncentiveAction, item.order_id)} />
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }}>
          {rest.map((a) => (
            <Pressable key={a} testID={`incentive-${a}-${item.order_no}`} accessibilityRole="button" accessibilityLabel={actionLook[a].label + " للطلب " + item.order_no}
              disabled={readonly && a !== "details"} onPress={() => (a === "objection" ? onObjection(item) : onAction(a as IncentiveAction, item.order_id))}
              style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 12, borderRadius: 20, flexDirection: "row-reverse", alignItems: "center", gap: 6,
                backgroundColor: colors.soft, opacity: readonly && a !== "details" ? 0.5 : pressed ? 0.75 : 1 })}>
              <Icon name={actionLook[a].icon} size={16} color={colors.primary} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>{actionLook[a].label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
    </Stagger>
  );
}

export function AffectingOrders({ cycle, span, open, initial, readonly, backLabel, onBack, onAction, onNotice, refreshKey }: {
  cycle: string; span: string; open: boolean; initial: OrdersGroup; readonly: boolean; backLabel: string; onBack?: () => void;
  onAction: (kind: IncentiveAction, id: string) => void; onNotice?: (text: string, error?: boolean) => void; refreshKey?: number;
}) {
  const { colors, s } = useTheme();
  const still = useStill();
  const [group, setGroup] = useState<OrdersGroup>(initial);
  const [page, setPage] = useState<IncentivePage | null | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  const [pulling, setPulling] = useState(false);
  const [objecting, setObjecting] = useState<IncentiveItem | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const restored = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {mounted.current = true; return () => { mounted.current = false; };}, []);
  const memoryKey = cycle + ":" + group;

  const load = useCallback(async (more = false) => {
    try {
      const p = await api.incentiveOrders(cycle, group, more && page ? page.items.length : 0, 50);
      if (!mounted.current) return;
      setPage(more && page && p ? { ...p, items: [...page.items, ...p.items] } : p);
      setLoadError("");
    } catch (e) { if (mounted.current) setLoadError(message(e)); }
  }, [cycle, group, page]);
  // A new group starts from its own remembered place; a refresh after an action keeps the place he is at.
  useEffect(() => { queueMicrotask(() => { restored.current = false; setPage(undefined); }); }, [group]);
  useEffect(() => { if (page === undefined) queueMicrotask(() => void load()); }, [page]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (refreshKey) queueMicrotask(() => void load()); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!page || restored.current) return;
    restored.current = true;
    const y = listMemory.get(memoryKey);
    if (y) requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
  }, [page, memoryKey]);

  const items = page?.items ?? [];
  const sections: (ItemSection | null)[] = group === "affecting" ? ["act", "today", "waiting"] : [null];
  const header = <Header testID="incentive-orders-back" title={groupTitle(group)} detail={span + (open ? " · ما يرفع نسبتك الآن" : " · دورة منتهية")} backLabel={backLabel} onBack={onBack} />;

  return (
    <View style={{ flex: 1 }} testID="incentive-orders-screen">
      <PullRefresh refreshing={pulling} onRefresh={() => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); }}>
        <ScrollView ref={scroll} contentContainerStyle={[s.content, { gap: 12, paddingBottom: 120 }]} scrollEventThrottle={64}
          onScroll={(e) => { listMemory.set(memoryKey, e.nativeEvent.contentOffset.y); }}>
          {header}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8 }}>
            {groups.map((g) => {
              const on = g.key === group;
              return (
                <Pressable key={g.key} testID={"incentive-group-" + g.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setGroup(g.key)}
                  style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: "center", borderWidth: 1,
                    borderColor: on ? colors.action : colors.border, backgroundColor: on ? colors.action : colors.card }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: on ? "#fff" : colors.text }}>{g.label}{on && page ? ` (${page.total})` : ""}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {page === undefined && !loadError ? <Waiting label="جارٍ جلب الطلبات" />
            : page === null ? <Problem icon="lock" title="القائمة غير متاحة بعد" detail="حدّث التطبيق أو تواصل مع الإدارة." />
            : !items.length ? (
              <Card style={{ alignItems: "center", gap: 8, paddingVertical: 28 }} testID="incentive-orders-empty">
                <Icon name="checkc" size={36} color={colors.green} />
                <Text style={{ fontWeight: "700", textAlign: "center" }}>{group === "affecting" ? "لا طلبات تحتاج متابعتك الآن" : "لا طلبات في هذه المجموعة"}</Text>
                <Text style={{ fontSize: 13, color: colors.muted, textAlign: "center" }}>تُحدَّث القائمة مع كل تسليم ومتابعة.</Text>
              </Card>
            ) : sections.map((sec) => {
              const list = sec ? items.filter((i) => i.section === sec) : items;
              if (!list.length) return null;
              return (
                <View key={sec ?? "all"} style={{ gap: 10 }}>
                  {sec ? (
                    <View style={[s.row, { marginTop: 4 }]}>
                      <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, flex: 1 }}>{sectionTitles[sec].title} ({list.length})</Text>
                      <Text style={{ fontSize: 12, color: colors.muted }}>{sectionTitles[sec].hint}</Text>
                    </View>
                  ) : null}
                  {list.map((item, i) => <ItemCard key={item.order_id} item={item} index={i} open={open} readonly={readonly} onAction={onAction} onObjection={setObjecting} />)}
                </View>
              );
            })}
          {page && page.total > items.length ? <PillButton label="عرض المزيد" icon="plus" kind="outline" onPress={() => void load(true)} /> : null}
          {loadError ? <Problem title="تعذّر جلب الطلبات" detail={loadError} onRetry={() => { setLoadError(""); void load(); }} /> : null}
          <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center" }}>طلبات الشحن لا تظهر هنا ولا تدخل حساب الحافز.</Text>
        </ScrollView>
      </PullRefresh>
      {objecting ? (
        <ObjectionSheet cycle={cycle} item={objecting} still={still} onClose={() => setObjecting(null)}
          onDone={(text) => { setObjecting(null); onNotice?.(text); void load(); }} />
      ) : null}
    </View>
  );
}

function ObjectionSheet({ cycle, item, onClose, onDone }: { cycle: string; item: IncentiveItem; still: boolean; onClose: () => void; onDone: (text: string) => void }) {
  const { colors } = useTheme();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const request = useRef(randomUUID());
  async function send() {
    if (note.trim().length < 3) { setProblem("اكتب سبب طلب المراجعة (3 أحرف على الأقل)"); buzz("error"); return; }
    setBusy(true); setProblem("");
    try {
      await api.incentiveObjection(cycle, item.order_id, note, request.current);
      buzz("success");
      AccessibilityInfo.announceForAccessibility?.("أُرسل طلب المراجعة");
      onDone("أُرسل طلب مراجعة الطلب #" + item.order_no + ". يبقى تصنيفه حتى قرار الإدارة.");
    } catch (e) { setProblem(message(e)); buzz("error"); } finally { setBusy(false); }
  }
  return (
    <Sheet title={"طلب مراجعة #" + item.order_no} onClose={onClose} closeDisabled={busy} testID="incentive-objection-sheet"
      footer={<PillButton testID="incentive-objection-send" label={busy ? "جارٍ الإرسال…" : "أرسل للمراجعة"} icon="checkc" busy={busy} onPress={() => void send()} grow />}>
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 14 }}>{classLabel(item.class)}{item.reason ? ": " + item.reason : ""}</Text>
        <Text style={{ fontSize: 13, color: colors.muted }}>اشرح لماذا لا يُحتسب هذا الطلب عليك. يبقى تصنيفه كما هو حتى تقرر الإدارة.</Text>
        <TextInput testID="incentive-objection-note" accessibilityLabel="سبب طلب المراجعة" value={note} onChangeText={setNote} multiline maxLength={500}
          placeholder="مثلاً: ألغى الزبون الطلب بنفسه واتصلت بالإدارة" placeholderTextColor={colors.muted} textAlignVertical="top"
          style={[{ minHeight: 96, borderRadius: 16, borderWidth: 1, padding: 12, fontSize: 16, color: colors.text, textAlign: "right",
            borderColor: problem ? colors.red : colors.border, backgroundColor: colors.card }, webPlain]} />
        <FieldError message={problem} />
      </View>
    </Sheet>
  );
}
