import type { Order } from "../domain/types";
import { CustomerReply } from "./CustomerReply";
import {
  followLabels,
  followTasks,
  type FollowKey,
  type OrderReply,
} from "@naturecare/ui/src/orderConfirmation";
import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable, useWindowDimensions, Linking, Modal, TextInput, View } from "react-native";
import { api } from "../services/api";
import { config } from "../services/config";
import { countAr, PIECES } from "../domain/arabic";
import { replyClock } from "../domain/customerReply";
import { money } from "../domain/model";
import {
  Button, Icon, UiContext,
  Card,
  FlexSwitch,
  SegmentTabs,
  Sheet,
  Text,
  useTheme,
} from "./primitives";
import { Stagger } from "./motion";
import { liveBus } from "../services/liveBus";
import { ring } from "../services/ring";
import { RingEntry } from "./RingScreen";

type Job = {
  stage?: string;
  destination?: {
    lat: number;
    lng: number;
    landmark?: string;
    building?: string;
    floor?: string;
  };
  id: string;
  number: number;
  area: string;
  pieces: number;
  phase: string;
  approval: string;
  response: OrderReply;
  required: boolean;
  reply: string;
  start: string;
  due: string;
  arrived: string | null;
  fee: number;
  base: number;
  factor: number;
  alert: number;
  urgent: number;
  travel: number | null;
  total: number;
  paid: boolean;
  prepaid: boolean;
};
export type RapidOrders = ReadonlyMap<string,"offered"|"rapid">;
export type ExpressSnapshot = {
  areas: { id: string; name: string; close: number }[];
  now: string;
  earned: number;
  jobs: Job[];
  shift: { areas: string[]; until_at: string } | null;
};
const phases: Record<string, string> = {
  regular: "عادي",
  offered: "بانتظار قبولك",
  accepted: "قبلت الطلب",
  moving: "قيد التوصيل",
  review: "بانتظار مراجعة الإدارة",
  late: "ألغيت الزيادة",
};
function DeliveryTools({
  job,
  busy,
  refresh,
}: {
  job: Job;
  busy: boolean;
  refresh: () => void;
}) {
  const r = job.response,
    point = job.destination;
  const [pin, setPin] = useState(""),
    [note, setNote] = useState(""),
    [working, setWorking] = useState(false);
  const { s, colors } = useTheme();
  const disabled = working || busy;
  async function send(action: string, data: Record<string, unknown> = {}) {
    if (disabled) return;
    setWorking(true);
    try {
      const res = await api.deliveryAction(job.id, r.revision, action, data);
      setPin("");
      setNote(
        res.remaining != null
          ? "رمز غير صحيح · بقي " + res.remaining + " محاولات"
          : action === "ack"
            ? "تم تسجيل المتابعة"
            : action === "eta"
              ? "حُدّث موعد الوصول في صفحة الزبون"
              : action === "door"
                ? "اطلب من الزبون فتح رسالة الشركة الخاصة"
                : "تم التحقق من الرمز",
      );
      refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      {r.readiness &&
        ["schedule", "hour", "call"].includes(r.readiness) &&
        !r.ready_seen && (
          <Button
            disabled={disabled}
            label={
              r.readiness === "call"
                ? "تسجيل أنني اتصلت"
                : "الموافقة على الموعد"
            }
            onPress={() =>
              void send("ack", { choice: r.readiness, at: r.ready_at })
            }
          />
        )}
      {point && (
        <>
          <Text>
            {[
              point.landmark,
              point.building && "بناء " + point.building,
              point.floor && "طابق " + point.floor,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <Button
            label="الاتجاهات إلى نقطة الزبون"
            outline
            onPress={() =>
              void Linking.openURL(
                "https://www.google.com/maps/dir/?api=1&destination=" +
                  encodeURIComponent(point.lat + "," + point.lng),
              ).catch(() => setNote("تعذّر فتح الخريطة"))
            }
          />
        </>
      )}
      {job.stage === "in_delivery" && (
        <>
          {!r.door && (
            <>
              <Text style={s.muted}>
                {r.eta
                  ? "الوصول المتوقع " + replyClock(r.eta)
                  : "أخبر الزبون بموعد وصولك"}
              </Text>
              <View
                style={{
                  flexDirection: "row-reverse",
                  gap: 6,
                  flexWrap: "wrap",
                }}
              >
                {[5, 10, 15, 30].map((minutes) => (
                  <View key={minutes} style={{ flex: 1, minWidth: 78 }}>
                    <Button
                      label={minutes + " د"}
                      disabled={disabled}
                      outline
                      onPress={() => void send("eta", { minutes })}
                    />
                  </View>
                ))}
              </View>
            </>
          )}
          {r.pin_required &&
            (r.verified ? (
              <Text>تم التحقّق من الاستلام</Text>
            ) : r.door ? (
              <View style={{ gap: 8 }}>
                <Text>
                  أدخل الأرقام الأربعة التي يقدّمها الزبون عند استلام الطلب
                </Text>
                <TextInput
                  value={pin}
                  onChangeText={(value) =>
                    setPin(
                      value
                        .replace(/[٠-٩]/g, (ch) =>
                          String(ch.charCodeAt(0) - 1632),
                        )
                        .replace(/[^0-9]/g, ""),
                    )
                  }
                  keyboardType="number-pad"
                  secureTextEntry
                  accessibilityLabel="رمز الاستلام"
                  maxLength={4}
                  style={{
                    color: colors.text,
                    padding: 12,
                    minHeight: 48,
                    borderColor: colors.border,
                    borderRadius: 12,
                    borderWidth: 1,
                    fontSize: 21,
                    textAlign: "center",
                  }}
                />
                <Button
                  disabled={disabled || pin.length !== 4}
                  label="تحقّق من الرمز"
                  onPress={() => void send("verify", { pin })}
                />
              </View>
            ) : (
              <Button
                disabled={disabled}
                label="وصلت · طلب رمز الاستلام"
                onPress={() => void send("door")}
              />
            ))}
        </>
      )}
      {!!note && <Text accessibilityLiveRegion="polite">{note}</Text>}
    </View>
  );
}
function JobCard({
  order,
  omitReply,
  refresh,
  detail,
  job,
  offset,
  act,
  busy,
  open,
}: {
  job: Job;
  order?: Order;
  omitReply?: boolean;
  offset: number;
  act: (name: string, order: string) => void;
  refresh: () => void;
  detail: boolean;
  busy: boolean;
  open?: () => void;
}) {
  const { colors, s } = useTheme();
  const deadline =
    job.phase === "offered"
      ? job.reply
      : job.phase === "accepted"
        ? job.start
        : job.phase === "moving"
          ? job.due
          : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const left = deadline
    ? Math.max(0, Math.ceil((Date.parse(deadline) - now - offset) / 1000))
    : 0;
  const remaining = [
    Math.floor(left / 3600),
    Math.floor(left / 60) % 60,
    left % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  const objection = ["dispute", "unknown"].includes(job.approval);
  const simple=detail && job.phase==="regular" && !deadline;
  // A line parts one order of a list from the next. The page of one order has nothing above it to part.
  const apart=!detail;
  return (
    <View
      style={{
        gap: 8,
        borderTopWidth: apart?1:0,
        borderColor: colors.border,
        paddingTop: apart?10:0,
      }}
    >
      {!simple&&<><Text style={{ fontWeight: "700" }}>
        #{job.number} · {job.area} · {countAr(job.pieces, PIECES)}
      </Text>
      <Text>{phases[job.phase]}</Text></>}
      {!omitReply && job.response && (
        <CustomerReply
          key={job.id + ":" + job.response.revision}
          order={job.id}
          info={{number:job.number,total:job.total,paid:job.paid,area:job.area,order}}
          detail={detail}
          reply={job.response}
          disabled={busy}
        />
      )}
      {detail && !objection && job.response && (
        <DeliveryTools
          key={job.id + job.response.revision}
          job={job}
          busy={busy}
          refresh={refresh}
        />
      )}
      {!objection &&
      job.travel &&
      ["offered", "accepted"].includes(job.phase) ? (
        <Text style={s.muted}>
          بعد الانطلاق لديك {job.travel} دقيقة بحد أقصى حتى الموعد الأصلي.
        </Text>
      ) : null}
      {!objection && deadline && (
        <Text
          style={{
            color:
              left <= job.urgent * 60
                ? colors.red
                : left <= job.alert * 60
                  ? colors.warning
                  : colors.green,
            fontWeight: "700",
            fontVariant: ["tabular-nums"],
          }}
        >
          {job.phase === "offered"
            ? "القبول"
            : job.phase === "accepted"
              ? "الانطلاق"
              : "التسليم"}{" "}
          حتى {replyClock(deadline)} · {left ? remaining : "انتهت المهلة"}
        </Text>
      )}
      {!objection && deadline && (
        <Text style={s.muted}>
          أجرتك {money(job.base)} ×{job.factor} · {money(job.fee)} إذا سلّمت حتى{" "}
          {replyClock(job.due)}
        </Text>
      )}
      {objection ? (job.response && (!omitReply || detail) ? null :
        <Text style={{ color: colors.red }}>
          التحصيل موقوف حتى مراجعة الاعتراض
        </Text>
      ) : job.phase === "moving" && !left ? (
        <Button
          label="تحديث المبلغ قبل التحصيل"
          onPress={() => act("refresh", job.id)}
          disabled={busy}
        />
      ) : detail ? null : (
        <Text>
          {job.paid
            ? "مدفوع مسبقاً · لا تحصيل"
            : job.prepaid
              ? "بانتظار تثبيت الدفع المسبق"
              : "المطلوب من الزبون " + money(job.total)}
        </Text>
      )}
      {!objection && job.phase === "offered" && (
        <>
          <Button
            label="أقبل الطلب السريع"
            accent
            disabled={busy || !left || objection}
            onPress={() => act("accept", job.id)}
          />
          <Button
            label="اعتذار"
            outline
            disabled={busy}
            onPress={() => act("decline", job.id)}
          />
        </>
      )}
      {!objection && job.phase === "moving" && !!left && !job.arrived && (
        <Button
          label="وصلت ولم يرد الزبون"
          outline
          disabled={busy}
          onPress={() => act("arrive", job.id)}
        />
      )}
      {!!job.arrived && (
        <Text>سُجّلت محاولة الوصول {replyClock(job.arrived)} للمراجعة</Text>
      )}
      {open && <Button outline label="فتح الطلب" onPress={open} />}
    </View>
  );
}

export function Express({
  orders,
  onRapidChange,
  routeOpen, onReadyChange, onRouteClose,
  omitReply,
  mode,
  open,
  refresh,
  disabled,
  orderId,
  onHoldChange,
  hideBalance,
  onRing,
}: {
  mode: "home" | "jobs" | "detail";
  orders?:Order[];
  onRapidChange?:(rows:RapidOrders)=>void;
  routeOpen?:boolean;
  onReadyChange?:(ready:boolean)=>void;
  onRouteClose?:()=>void;
  omitReply?:boolean;
  open?: (id: string) => void;
  refresh?: () => void;
  disabled?: boolean;
  orderId?: string;
  onHoldChange?: (order: string | null) => void;
  hideBalance?: boolean;
  /** The page that checks whether this phone rings for these offers. */
  onRing?: () => void;
}) {
  const [snapshot, setSnapshot] = useState<ExpressSnapshot>();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>();
  const [minutes, setMinutes] = useState("120");
  const [filter, setFilter] = useState<FollowKey>();
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const version = useRef(0);
  const lock = useRef(false);
  const { s,colors } = useTheme();
  async function run(name = "read", data: Record<string, unknown> = {}) {
    if (config.quickPreview || disabled || lock.current) return;
    const n = ++version.current;
    lock.current = name !== "read";
    if (lock.current) { setBusy(true); setMessage(""); }
    // The phone is silent with his touch, and rings on if his answer was not recorded.
    const answered = name === "accept" ? "accepted" as const : name === "decline" ? "declined" as const : null;
    const settle = answered && ring.carry(String(data.order));
    try {
      const next = await api.express(
        name,
        name === "read" && orderId ? { order: orderId } : data,
      );
      settle?.(answered);
      if (version.current !== n) return;
      setOffset(Date.parse(next.now) - Date.now());
      setSnapshot(next);
      if (orderId && onHoldChange) {
        const job = next.jobs.find((j) => j.id === orderId);
        onHoldChange(
          job && ["dispute", "unknown"].includes(job.approval) ? orderId : null,
        );
      }
      setError("");
      if (name === "shift") {
        setMessage(next.shift?.areas.length ? "تم تفعيل استقبال العروض الجديدة" : "تم إيقاف استقبال العروض");
        setSelected(undefined);
        setExpanded(false);
        // The live controller re-reads its digest: an Express shift shortens its safety check to the offer window.
        liveBus.emit("shift", null);
      } else if (name !== "read") {
        // The list behind the detail sheet also needs the accepted/declined phase
        // when the private channel is reconnecting.
        if (orderId) liveBus.emit("express", orderId);
        refresh?.();
      }
    } catch (e) {
      settle?.(null);
      if (version.current === n) setError((e as Error).message);
    } finally {
      if (version.current === n) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  const read = React.useEffectEvent(() => {
    void run();
  });
  useEffect(() => {
    if (disabled || config.quickPreview) return;
    const first = setTimeout(() => read(), 0);
    // While the captain live channel covers Express (its signals, digest fallback and resume catch-up), this panel keeps
    // only the 15-minute safety read; otherwise it polls every 15 s on an order and 30 s on the dashboard, as before.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => {
        if (AppState.currentState === "active") read();
        arm();
      }, liveBus.period(orderId ? 15000 : 30000));
    };
    arm();
    const off = liveBus.on((kind, id) => {
      if (kind === "state") arm();
      else if (kind === "express" && (!orderId || !id || id === orderId)) read();
    });
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && !liveBus.covered()) read();
    });
    return () => {
      clearTimeout(first);
      if (timer !== undefined) clearTimeout(timer);
      off();
      listener.remove();
    };
  }, [disabled, orderId]);
  const ready = !!snapshot?.shift?.areas.length && !disabled;
  useEffect(() => { onReadyChange?.(!!ready); }, [ready,onReadyChange]);
  const {width,fontScale}=useWindowDimensions();
  const large=React.useContext(UiContext).prefs.font==="large";
  const tight=width<365||fontScale>1.16||large;
  const [pane,showPane]=useState<"settings"|"responses"|"offers"|null>(null);
  useEffect(()=>{
    if (!snapshot || !onRapidChange) return;
    const active = new Map<string,"offered"|"rapid">();
    for (const job of snapshot.jobs) {
      if (job.phase === "offered") active.set(job.id, "offered");
      else if (job.phase === "accepted" || job.phase === "moving") active.set(job.id, "rapid");
    }
    onRapidChange(active);
  },[snapshot,onRapidChange]);
  useEffect(()=>{
    const until=snapshot?.shift?.until_at;
    if(!until)return;
    const t=setTimeout(()=>read(),Math.max(1200,Date.parse(until)-offset-Date.now()+200));
    return ()=>clearTimeout(t);
  },[snapshot,offset]);
  const close=()=>{
    if(lock.current)return;
    setSelected(undefined); setExpanded(false); setMessage("");setFilter(undefined);
    showPane(null);onRouteClose?.();
  };
  const errorNote=!!error&&<View style={s.notice}>
    <Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>
    <Button label="إعادة المحاولة" outline disabled={busy||disabled} onPress={()=>void run()}/>
  </View>;
  const jobs=snapshot?.jobs.filter(j=>!orderId||orderId===j.id)??[];
  const card=(j:Job,i:number)=><Stagger key={j.id} index={i} group={j.phase}><JobCard
    job={j} order={orders?.find(o=>o.id===j.id)} omitReply={omitReply} busy={busy} offset={offset}
    act={(name,order)=>void run(name,{order,note:name==="arrive"?"وصلت ولم يرد الزبون":undefined})}
    refresh={()=>void run()} detail={mode==="detail"}
    open={open&&!busy?()=>{close();open(j.id)}:undefined}/></Stagger>;
  const responses=jobs.filter(j=>followTasks(j.response).some(k=>k!=="risk"));
  const actionable=responses.filter(j=>followTasks(j.response).some(k=>!["unopened","opened","risk"].includes(k)));
  const offers=jobs.filter(j=>j.phase==="offered"&&!orders?.some(o=>o.id===j.id));
  // An offer that stands here with its own buttons needs no card over it.
  const before=(mode==="detail"?disabled?[]:jobs:pane==="offers"&&!routeOpen?offers:[]).filter(j=>j.phase==="offered"&&!["dispute","unknown"].includes(j.approval)).map(j=>j.id).join();
  useEffect(()=>{
    const off=before.split(",").filter(Boolean).map(ring.shows);
    return ()=>off.forEach(end=>end());
  },[before]);
  if(mode==="detail")return disabled||(!jobs.length&&!error)?null:
    <Card testID="express-captain">{errorNote}{jobs.map(card)}</Card>;
  const shown=filter?responses.filter(j=>followTasks(j.response).includes(filter)):actionable;
  const panel=routeOpen?"settings":pane;
  const chosen=selected??snapshot?.shift?.areas??[];
  const editing=!ready||expanded;
  const areas=snapshot?.areas??[];
  const label=disabled?"غير متاح":!snapshot?error?"تعذّر التحديث":"جارٍ التحقّق":ready?"مفعّل":"متوقف";
  return <>
    {routeOpen===undefined&&<View style={[s.row,{gap:7}]} testID="express-captain">
      <Pressable testID="express-settings" accessibilityRole="button" accessibilityLabel={"استقبال التوصيل السريع · "+label}
        onPress={()=>showPane("settings")} style={({pressed})=>[s.row,{minHeight:48,gap:6,flex:tight?1.18:1.55,borderRadius:15,paddingHorizontal:7,justifyContent:"center",backgroundColor:ready||pressed?colors.soft:colors.card,borderWidth:1,borderColor:ready?colors.green:colors.border}]}>
        <Icon name="motorcycle" size={18} color={colors.primary}/>
        <View style={[tight?{alignItems:"center",paddingVertical:3}:s.row,{gap:tight?0:6,flexShrink:1}]}>
          <Text style={{fontWeight:"700",fontSize:13,flexShrink:1,color:colors.primary}}>استقبال السريع</Text>
          <Text style={{fontWeight:"700",fontSize:12,color:ready?colors.green:colors.muted}}>{label}</Text>
        </View>
      </Pressable>
      <Pressable testID="customer-followup" accessibilityRole="button" accessibilityLabel={"متابعة الزبائن · "+actionable.length} onPress={()=>showPane("responses")}
        style={({pressed})=>[s.row,{flex:1,borderRadius:15,paddingHorizontal:6,gap:6,minHeight:48,alignSelf:"stretch",justifyContent:"center",backgroundColor:pressed?colors.soft:colors.card,borderWidth:1,borderColor:colors.border}]}>
        <Text style={{fontWeight:"700",fontSize:tight?12:13,color:colors.primary,flexShrink:1}}>متابعة الزبائن</Text>
        <Text style={{fontWeight:"700",fontSize:13,color:actionable.length?colors.onAccent:colors.primary,paddingHorizontal:6,borderRadius:9,backgroundColor:actionable.length?colors.accent:colors.soft}}>{actionable.length}</Text>
      </Pressable>
    </View>}
    {ready&&onRing&&!panel&&<RingEntry badOnly testID="ring-warning" onPress={onRing}/>}
    {!!offers.length&&<Button label={"عروض بانتظار قبولك · "+offers.length} accent onPress={()=>showPane("offers")}/>}
    {panel&&<Modal visible transparent onRequestClose={close}>
      <Sheet edge testID={"rapid-"+panel} title={panel==="responses"?"متابعة الزبائن":panel==="offers"?"عروض بانتظار قبولك":"استقبال التوصيل السريع"} onClose={close} closeDisabled={busy}>
        {errorNote}
        {disabled||!snapshot?<Text style={s.muted}>{disabled?"الاتصال مطلوب لتحديث هذه الإعدادات.":error?"":"جارٍ التحقق من الإعدادات…"}</Text>:
          panel==="settings"?<>
          <View style={[s.notice,{gap:5,padding:14,borderRadius:17,backgroundColor:ready?colors.successFill:colors.soft}]}>
            <View style={[s.row,{gap:9}]}><Icon name="motorcycle" size={24} color={colors.primary}/>
              <Text style={{fontWeight:"700",fontSize:17,flex:1,color:colors.primary}}>{ready?"الاستقبال مفعّل حتى "+replyClock(snapshot.shift!.until_at):"استقبال العروض متوقف"}</Text>
            </View>
            {ready&&<Text style={{fontWeight:"700"}}>{areas.filter(a=>snapshot.shift!.areas.includes(a.id)).map(a=>a.name).join("، ")}</Text>}
            <Text style={s.muted}>هذا الخيار للعروض الجديدة فقط. تقبل كل عرض على حدة، وتبقى طلباتك الحالية ومتابعاتك كما هي.</Text>
          </View>
          {onRing&&<RingEntry onPress={()=>{close();onRing()}}/>}
          {!!message&&<Text accessibilityLiveRegion="polite" style={{color:colors.green,fontWeight:"700"}}>{message}</Text>}
          {editing&&!!areas.length&&<>
            <View style={[s.row,{justifyContent:"space-between",gap:6}]}>
              <Text style={{fontWeight:"700"}}>مناطق الاستقبال · {chosen.length}</Text>
              <Button outline compact label={chosen.length===areas.length?"إلغاء التحديد":"تحديد مناطقي"} disabled={busy}
                onPress={()=>setSelected(chosen.length===areas.length?[]:areas.map(a=>a.id))}/>
            </View>
            {areas.map(a=><View key={a.id} style={[s.row,{minHeight:48,justifyContent:"space-between",gap:12,borderBottomWidth:1,borderColor:colors.border}]}>
              <Text style={{flex:1}}>{a.name}</Text>
              <FlexSwitch testID={"shift-area-"+a.id} value={chosen.includes(a.id)} label={a.name}
                onChange={v=>{if(!busy)setSelected(v?[...chosen,a.id]:chosen.filter(id=>id!==a.id))}}/>
            </View>)}
            <Text style={{fontWeight:"700"}}>لمدّة تبدأ من الآن</Text>
            <SegmentTabs items={[{key:"60",label:"ساعة"},{key:"120",label:"ساعتان"},{key:"240",label:"٤ ساعات"},{key:"1440",label:"لنهاية اليوم"}]} value={minutes} onChange={setMinutes}/>
            <Text style={s.muted}>{chosen.length?"تصل العروض ضمن أوقات الخدمة في المناطق المحددة.":"اختر منطقة واحدة على الأقل لتفعيل الاستقبال."}</Text>
            <Button testID="shift-save" label={busy?"جارٍ الحفظ…":ready?"حفظ المناطق والمدة":"تفعيل الاستقبال"} disabled={busy||!chosen.length} onPress={()=>void run("shift",{areas:chosen,minutes:Number(minutes)})}/>
          </>}
          {!areas.length&&<Text style={s.muted}>لا توجد مناطق متاحة حالياً.</Text>}
          {ready&&<>
            <Button testID="shift-edit" outline label={expanded?"إلغاء التعديل":"تعديل المناطق والمدة"} disabled={busy} onPress={()=>{setMessage("");setSelected(undefined);setExpanded(!expanded)}}/>
            {!expanded&&<Button testID="shift-stop" label={busy?"جارٍ الإيقاف…":"إيقاف استقبال العروض الجديدة"} disabled={busy} onPress={()=>void run("shift",{areas:[],minutes:1})}/>}
          </>}
          {!hideBalance&&<Text style={s.muted}>زيادة أجرتك اليوم · {money(snapshot.earned)}</Text>}
        </>:panel==="offers"?(offers.length?offers.map(card):<Text style={s.muted}>لا توجد عروض بانتظار قبولك.</Text>):<>
          <Text style={s.muted}>اختر نوع الرد لفتح الطلب ومتابعته.</Text>
          <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
            {(Object.keys(followLabels) as FollowKey[]).filter(k=>k!=="risk").map(k=>{
              const n=responses.filter(j=>followTasks(j.response).includes(k)).length;
              return n||filter===k?<Button compact key={k} label={followLabels[k]+" · "+n} outline={filter!==k} onPress={()=>setFilter(filter===k?undefined:k)}/>:null;
            })}
          </View>
          {!shown.length&&<Text style={s.muted}>لا يوجد رد يحتاج إجراءً حالياً.</Text>}
          {shown.map(j=><Pressable key={j.id} accessibilityRole="button" onPress={()=>{close();open?.(j.id)}} style={[s.row,{gap:10,padding:12,borderRadius:15,backgroundColor:colors.soft}]}>
            <Text style={{fontSize:17,fontWeight:"700",color:colors.primary}}>{"#"+j.number}</Text>
            <View style={{flex:1}}><Text style={{fontWeight:"700"}}>{orders?.find(o=>o.id===j.id)?.customer_name||j.area}</Text><Text style={s.muted}>{followTasks(j.response).filter(k=>k!=="risk").map(k=>followLabels[k]).join(" · ")}</Text></View>
            <Text style={{fontWeight:"700",color:colors.primary}}>فتح الطلب</Text>
          </Pressable>)}
        </>}
      </Sheet>
    </Modal>}
  </>;
}
