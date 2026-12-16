import { CustomerReply } from "./CustomerReply";
import { type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import React, { useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { api } from "../services/api";
import { config } from "../services/config";
import { money } from "../domain/model";
import {
  Button,
  Card,
  FlexSwitch,
  SegmentTabs,
  Text,
  useTheme,
} from "./primitives";
import { Stagger } from "./motion";

type Job = {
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
function JobCard({
  job,
  offset,
  act,
  busy,
  open,
}: {
  job: Job;
  offset: number;
  act: (name: string, order: string) => void;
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
  return (
    <View
      style={{
        gap: 8,
        borderTopWidth: 1,
        borderColor: colors.border,
        paddingTop: 10,
      }}
    >
      <Text style={{ fontWeight: "700" }}>
        #{job.number} · {job.area} · {job.pieces} قطع
      </Text>
      <Text>{phases[job.phase]}</Text>
      {job.response && (
        <CustomerReply
          key={job.id + ":" + job.response.revision}
          order={job.id}
          reply={job.response}
          disabled={busy}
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
      {objection ? (
        <Text style={{ color: colors.red }}>
          التحصيل موقوف حتى مراجعة الاعتراض
        </Text>
      ) : job.phase === "moving" && !left ? (
        <Button
          label="تحديث المبلغ قبل التحصيل"
          onPress={() => act("refresh", job.id)}
          disabled={busy}
        />
      ) : (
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
  mode,
  open,
  refresh,
  disabled,
  orderId,
  onHoldChange,
  hideBalance,
}: {
  mode: "home" | "jobs" | "detail";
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
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const lock = useRef(false);
  const { s } = useTheme();
  async function run(name = "read", data: Record<string, unknown> = {}) {
    if (config.quickPreview || disabled || lock.current) return;
    const n = ++version.current;
    lock.current = name !== "read";
    if (lock.current) setBusy(true);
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
        setSelected(undefined);
        setExpanded(false);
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
    const id = setInterval(
      () => {
        if (AppState.currentState === "active") read();
      },
      orderId ? 15000 : 30000,
    );
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") read();
    });
    return () => {
      clearTimeout(first);
      clearInterval(id);
      listener.remove();
    };
  }, [disabled, orderId]);
  if (!snapshot || disabled) return null;
  const jobs = snapshot.jobs.filter((j) => !orderId || orderId === j.id);
  const chosen = selected ?? snapshot.shift?.areas ?? [];
  const home = mode === "home";
  if (!jobs.length && (!home || !snapshot.areas.length)) return null;
  const active = snapshot.shift?.areas.length ?? 0;
  const change = (name: string, order: string) =>
    void run(name, {
      order,
      note: name === "arrive" ? "وصلت ولم يرد الزبون" : undefined,
    });
  return (
    <Card style={{ gap: 10 }} testID="express-captain">
      {mode !== "detail" && (
        <Button
          accent
          label={
            home
              ? active
                ? "Express · جاهز في " + active + " من " + snapshot.areas.length
                : "جاهز لاستقبال Express"
              : "Express والمتابعة · " + jobs.length
          }
          onPress={() => setExpanded(!expanded)}
        />
      )}
      {home && (
        <>
          {!!active && snapshot.shift && (
            <Text style={s.muted}>
              متاح حتى {clock(snapshot.shift.until_at)} ضمن أوقات كل منطقة
            </Text>
          )}
          {!hideBalance && (
            <Text>زيادة أجرتك اليوم · {money(snapshot.earned)}</Text>
          )}
          {expanded && (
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
                label="حفظ الجاهزية"
                disabled={busy || !chosen.length}
                onPress={() =>
                  void run("shift", { areas: chosen, minutes: Number(minutes) })
                }
              />
              <Button
                outline
                label="إيقاف الاستقبال بالكامل"
                disabled={busy}
                onPress={() => void run("shift", { areas: [], minutes: 1 })}
              />
            </>
          )}
        </>
      )}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      {(expanded || mode === "detail" ? jobs : jobs.slice(0, 1)).map((j, i) => (
        <Stagger key={j.id} index={i} group={j.phase}>
          <JobCard
            job={j}
            busy={busy}
            offset={offset}
            act={change}
            open={open ? () => open(j.id) : undefined}
          />
        </Stagger>
      ))}
    </Card>
  );
}
