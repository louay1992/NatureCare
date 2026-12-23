import type { Order } from "../domain/types";
import { CustomerReply } from "./CustomerReply";
import {
  followLabels,
  followTasks,
  type FollowKey,
  type OrderReply,
} from "@naturecare/ui/src/orderConfirmation";
import React, { useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, TextInput, View } from "react-native";
import { api } from "../services/api";
import { config } from "../services/config";
import { money } from "../domain/model";
import {
  Button,
  Card,
  FlexSwitch,
  SegmentTabs,
  Sheet,
  Text,
  useTheme,
} from "./primitives";
import { Stagger } from "./motion";
import { liveBus } from "../services/liveBus";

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
export type ExpressSnapshot = {
  areas: { id: string; name: string; close: number }[];
  now: string;
  earned: number;
  jobs: Job[];
  shift: { areas: string[]; until_at: string } | null;
};
const clock = (value: string) =>
  new Date(value).toLocaleTimeString("ar", {
    timeZone: "Asia/Damascus",
    hour: "numeric",
    minute: "2-digit",
  });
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
                  ? "الوصول المتوقع " + clock(r.eta)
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
  return (
    <View
      style={{
        gap: 8,
        borderTopWidth: simple?0:1,
        borderColor: colors.border,
        paddingTop: simple?0:10,
      }}
    >
      {!simple&&<><Text style={{ fontWeight: "700" }}>
        #{job.number} · {job.area} · {job.pieces} قطع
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
          حتى {clock(deadline)} · {left ? remaining : "انتهت المهلة"}
        </Text>
      )}
      {!objection && deadline && (
        <Text style={s.muted}>
          أجرتك {money(job.base)} ×{job.factor} · {money(job.fee)} إذا سلّمت حتى{" "}
          {clock(job.due)}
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
        <Text>سُجّلت محاولة الوصول {clock(job.arrived)} للمراجعة</Text>
      )}
      {open && <Button outline label="فتح الطلب" onPress={open} />}
    </View>
  );
}

export function Express({
  orders,
  listedReplies,
  routeOpen, onReadyChange, onRouteClose,
  omitReply,
  mode,
  open,
  refresh,
  disabled,
  orderId,
  onHoldChange,
  hideBalance,
}: {
  mode: "home" | "jobs" | "detail";
  orders?:Order[];
  listedReplies?:ReadonlySet<string>;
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
  const { s } = useTheme();
  async function run(name = "read", data: Record<string, unknown> = {}) {
    if (config.quickPreview || disabled || lock.current) return;
    const n = ++version.current;
    lock.current = name !== "read";
    if (lock.current) { setBusy(true); setMessage(""); }
    try {
      const next = await api.express(
        name,
        name === "read" && orderId ? { order: orderId } : data,
      );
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
        setMessage(next.shift?.areas.length ? "تم حفظ الجاهزية" : "تم إيقاف استقبال العروض");
        setSelected(undefined);
        setExpanded(false);
        // The live controller re-reads its digest: an Express shift shortens its safety check to the offer window.
        liveBus.emit("shift", null);
      } else if (name !== "read") refresh?.();
    } catch (e) {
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
  const close = () => {
    if (lock.current) return;
    setMessage(""); setFilter(undefined); setSelected(undefined); setExpanded(false);
    onRouteClose?.();
  };
  const display = (content: React.ReactNode) => routeOpen && onRouteClose ? (
    <Modal visible transparent onRequestClose={close}>
      <Sheet edge title="جاهزية Express" onClose={close} closeDisabled={busy}>
        {content}
      </Sheet>
    </Modal>
  ) : content;
  if (!snapshot || disabled) return routeOpen ? display(<>
    <Text style={s.muted}>{disabled || config.quickPreview
      ? "التوصيل السريع غير متاح في هذا الوضع" : error || "جارٍ التحقق من التوصيل السريع…"}</Text>
    {!!error&&!disabled&&<Button outline label="إعادة المحاولة" onPress={()=>void run()}/>}
  </>) : null;
  const jobs = snapshot.jobs.filter((j) => !orderId || orderId === j.id);
  const visibleJobs =
    filter && (routeOpen ?? expanded)
      ? jobs.filter((j) => followTasks(j.response).includes(filter))
      : jobs;
  const chosen = selected ?? snapshot.shift?.areas ?? [];
  const home = mode === "home";
  if (!jobs.length && (!home || !snapshot.areas.length))
    return routeOpen ? display(<Text style={s.muted}>لا توجد مناطق متاحة للتوصيل السريع حالياً</Text>) : null;
  const active = snapshot.shift?.areas.length ?? 0;
  // Plain follow-ups are already in the route. Keep offers and disputes actionable even when folded.
  const urgent = jobs.filter(j => ["offered","moving","accepted"].includes(j.phase) || ["dispute","unknown"].includes(j.approval));
  // Keep urgent work available even outside the current filter. A regular
  // disputed order visible below already carries the same controls and stop.
  // Keep the live subscription and urgent offers active when the route tool is folded.
  const showControls = routeOpen ?? expanded;
  const shown = showControls || mode === "detail" ? (routeOpen
    ? [...urgent, ...visibleJobs.filter(j=>!urgent.includes(j))] : visibleJobs) :
    urgent.filter(j=>!listedReplies?.has(j.id)||["offered","moving","accepted"].includes(j.phase));
  if (routeOpen === false && !shown.length) return null;
  const pending = jobs.filter(j => followTasks(j.response).length).length;
  const change = (name: string, order: string) =>
    void run(name, {
      order,
      note: name === "arrive" ? "وصلت ولم يرد الزبون" : undefined,
    });
  return display(
    <Card style={{ gap: 7, ...(routeOpen?{borderWidth:0,padding:0,shadowOpacity:0,elevation:0}:!showControls && !shown.length ? { padding: 0, borderWidth: 0 } : {padding: 10}) }} testID="express-captain">
      {mode !== "detail" && routeOpen === undefined && (
        <Button
          outline={!urgent.length}
          accent={!!urgent.length}
          label={
            home
              ? active
                ? "Express · جاهز في " + active + " من " + snapshot.areas.length
                : "جاهز لاستقبال Express"
              : (expanded ? "طيّ المتابعة" : "Express والمتابعة") + " · " + jobs.length + (pending ? " · بانتظارك " + pending : "")
          }
          onPress={() => setExpanded(!expanded)}
        />
      )}
      {home && showControls && (
        <>
          {!!message&&<Text accessibilityLiveRegion="polite" style={{fontWeight:"700"}}>{message}</Text>}
          {routeOpen&&<View style={s.notice}>
            <Text style={{fontWeight:"700"}}>{ready&&snapshot.shift
              ? "جاهز في "+snapshot.areas.filter(a=>snapshot.shift?.areas.includes(a.id)).map(a=>a.name).join("، ")+" حتى "+clock(snapshot.shift.until_at)
              : "استقبال عروض Express متوقّف"}</Text>
            <Text style={s.muted}>الجاهزية لاستقبال عروض جديدة ضمن أوقات الخدمة. تختار قبول كل عرض على حدة.</Text>
          </View>}
          {!routeOpen&&!!active&&snapshot.shift&&<Text style={s.muted}>متاح حتى {clock(snapshot.shift.until_at)} ضمن أوقات كل منطقة</Text>}
          {!hideBalance && (
            <Text>زيادة أجرتك اليوم · {money(snapshot.earned)}</Text>
          )}
          {!!routeOpen&&!!active&&<Button label={expanded?"إخفاء المناطق":"تعديل المناطق والمدة"} outline disabled={busy} onPress={()=>setExpanded(!expanded)}/>}
          {(!routeOpen || !active || expanded) && (
            <>
              <Button
                outline
                label="تحديد جميع مناطقي"
                onPress={() => setSelected(snapshot.areas.map((a) => a.id))}
              />
              {snapshot.areas.map((a) => (
                <View
                  key={a.id}
                  style={[s.row, { justifyContent: "space-between", gap: 12 }]}
                >
                  <Text style={{ flex: 1 }}>{a.name}</Text>
                  <FlexSwitch
                    value={chosen.includes(a.id)}
                    label={a.name}
                    onChange={(v) =>
                      setSelected(
                        v
                          ? [...chosen, a.id]
                          : chosen.filter((id) => id !== a.id),
                      )
                    }
                  />
                </View>
              ))}
              <SegmentTabs
                items={[
                  { key: "60", label: "ساعة" },
                  { key: "120", label: "ساعتان" },
                  { key: "240", label: "٤ ساعات" },
                  { key: "1440", label: "لنهاية اليوم" },
                ]}
                value={minutes}
                onChange={setMinutes}
              />
              <Button
                label={busy?"جارٍ الحفظ…":"حفظ الجاهزية"}
                disabled={busy || !chosen.length}
                onPress={() =>
                  void run("shift", { areas: chosen, minutes: Number(minutes) })
                }
              />
            </>
          )}
          {!!active&&<Button outline label="إيقاف الاستقبال بالكامل" disabled={busy}
            onPress={() => void run("shift", { areas: [], minutes: 1 })}/>}
        </>
      )}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      {showControls && mode !== "detail" && (!routeOpen||!!pending||!!filter) && (
        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700" }}>
            طلبات بحاجة متابعة ·{" "}
            {jobs.filter((j) => followTasks(j.response).length).length}
          </Text>
          <View
            style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }}
          >
            {(Object.keys(followLabels) as FollowKey[]).map((k) => {
              const count = jobs.filter((j) =>
                followTasks(j.response).includes(k),
              ).length;
              return count || filter === k ? (
                <Button
                  key={k}
                  label={followLabels[k] + " · " + count}
                  outline={filter !== k}
                  onPress={() => setFilter(filter === k ? undefined : k)}
                />
              ) : null;
            })}
          </View>
          {filter && (
            <Button
              label="عرض الكل"
              outline
              onPress={() => setFilter(undefined)}
            />
          )}
        </View>
      )}
      {shown.map(
        (j, i) => (
          <Stagger key={j.id} index={i} group={j.phase}>
            <JobCard
              job={j}
              order={orders?.find(o=>o.id===j.id)}
              omitReply={omitReply||(!showControls&&listedReplies?.has(j.id))}
              busy={busy}
              offset={offset}
              act={change}
              refresh={() => void run()}
              detail={mode === "detail"}
              open={open && !busy ? () => { if (routeOpen) close(); open(j.id); } : undefined}
            />
          </Stagger>
        ),
      )}
    </Card>
  );
}
