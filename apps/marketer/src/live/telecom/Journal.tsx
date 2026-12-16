import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { ChevronLeft, Clock3, CircleX, RefreshCw, Search, Undo2 } from "lucide-react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { Badge, Banner, Button, Card, Chip, Field, Row, Skeleton, Txt } from "../../design/kit";
import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";
import { BrandLoading } from "../../design/BrandLoading";
import { SuccessCheck } from "../../design/SuccessCheck";
import { usePalette, useTextScale } from "../../design/Theme";
import { useAppActive } from "../../design/icons";
import { formatDate, formatMoney } from "../../design/format";
import { font, space } from "../../design/tokens";
import { IconButton, rtlRow } from "../storefront/controls";
import { rpc } from "../api";
import { Brand } from "./Composer";
import { isBill, issueText, matches, phoneLabel, readHistory, readTransfer, services, statuses, statusCodes, type Status, type Transfer } from "./model";

const wrap = { ...rtlRow, flexWrap: "wrap", gap: space.sm } as const;
const pageSize = 30;
export type Filter = { query: string; status: Status | null; before: number[] };
export const initialFilter: Filter = { query: "", status: null, before: [] };

export function Journal({ hidden, filter, change, open, changed }: {
  hidden: boolean; filter: Filter; change: (value: Filter) => void; open: (row: Transfer) => void; changed: () => void;
}) {
  const [page, setPage] = useState<Transfer[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const color = usePalette();
  const { before, status, query } = filter;
  const { width, fontScale } = useWindowDimensions();
  const fit = width >= 85 + 290 * fontScale * useTextScale();
  const cursor = before.at(-1) ?? null;
  const active = useAppActive();
  const pending = page?.some(row => row.status === "wait");
  const move = (next: number[]) => { setPage(undefined); change({ ...filter, before: next }); };
  useEffect(() => {
    if (!active) return;
    const task = new AbortController();
    rpc("telecom_history_v2", { p_before: cursor, p_limit: pageSize + 1 }, task.signal)
      .then(readHistory).then(rows => {
        if (task.signal.aborted) return;
        setFailed(false);
        setPage(rows);
        if (pending && !rows.some(row => row.status === "wait")) changed();
      }).catch(() => { if (!task.signal.aborted) setFailed(true); });
    return () => task.abort();
  }, [active, cursor, attempt, pending, changed]);
  useEffect(() => {
    if (!active || !pending || failed) return;
    const timer = setInterval(() => setAttempt(n => n + 1), 20000);
    return () => clearInterval(timer);
  }, [active, pending, failed]);
  const rows = page?.slice(0, pageSize).filter(row => matches(row, status, query));
  return <>
    <Card>
      <View style={rtlRow}>
        <Txt kind="heading" style={{ flex: 1 }}>سجل العمليات</Txt>
        <IconButton label="تحديث السجل" icon={RefreshCw} onPress={() => setAttempt(n => n + 1)} />
      </View>
      <Field label="بحث في الصفحة" value={query} icon={Search} onChangeText={q => change({ ...filter, query: q })}
        placeholder={fit ? "الخدمة أو المرجع أو آخر 4 أرقام" : "الخدمة أو المرجع"} autoComplete="off" />
      <View style={[wrap, { gap: space.xs }]}>
        <Chip grow={fit} title="الكل" active={status === null} onPress={() => change({ ...filter, status: null })} />
        {statusCodes.map(k => <Chip grow={fit} key={k} title={statuses[k].title} active={k === status} onPress={() => change({ ...filter, status: k })} />)}
      </View>
    </Card>
    {failed && <Banner message="تعذّر تحديث السجل. تحقّقي من الاتصال." action={{ title: "إعادة المحاولة", onPress: () => setAttempt(n => n + 1) }} />}
    {!page && !failed && <><Skeleton height={106} /><Skeleton height={106} /></>}
    {rows?.length === 0 && <Card><Txt tone="soft">{!page?.length && !cursor ? "لا توجد عمليات بعد." : "لا توجد عمليات مطابقة في هذه الصفحة."}</Txt></Card>}
    {rows?.map(row => <Pressable accessibilityRole="button" key={row.request_id} onPress={() => open(row)} style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}>
      <Card style={{ padding: space.md }}>
        <View style={wrap}>
          <Brand service={row.service} />
          <View style={{ flex: 1, minWidth: 96 }}>
            <Txt style={{ fontFamily: font.bold }}>{services[row.service]}</Txt>
            <Txt kind="small" tone="soft" numeric>{hidden ? "••••" : "‎" + row.phone}</Txt>
          </View>
          <Badge title={row.status === "wait" && row.issue === "verification" ? "قيد التحقق" : statuses[row.status].title} tone={statuses[row.status].tone} />
          <ChevronLeft size={17} color={color.inkSoft} />
        </View>
        {!!issueText(row) && <Txt kind="small" tone={statuses[row.status].tone}>{issueText(row)}</Txt>}
        <View style={[wrap, { justifyContent: "space-between" }]}>
          <Txt numeric tone="brand" style={{ fontFamily: font.bold }}>{hidden ? "••••" : formatMoney(row.price)}</Txt>
          <Txt numeric kind="small" tone="soft">‎#{row.transfer_no} · ‎{formatDate(row.created_at)}</Txt>
        </View>
      </Card>
    </Pressable>)}
    {page && <View style={wrap}>
      {!!cursor && <Button small title="الأحدث" variant="secondary" onPress={() => move(before.slice(0, -1))} />}
      <Txt kind="small" tone="soft">صفحة {before.length + 1}</Txt>
      {page.length > pageSize && <Button small title="الأقدم" variant="secondary" onPress={() => move([...before, page[pageSize - 1].transfer_no])} />}
    </View>}
  </>;
}

export async function lookup(id: string, signal?: AbortSignal) {
  const raw = await rpc("telecom_status", { p_request: id }, signal);
  return raw === null ? null : readTransfer(raw, id);
}

export function Receipt({ revealResult, original, hidden, changed, history, statement, reset }: {
  revealResult: () => void; original: Transfer; hidden: boolean; changed: () => void; history: () => void; statement: () => void; reset: () => void;
}) {
  const [row, setRow] = useState(original);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const active = useAppActive();
  const reduced = useReducedMotionSetting();
  const previous = useRef(original.status);
  const color = usePalette();
  const check = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!active) return;
    const task = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const update = await lookup(original.request_id, task.signal);
        if (!update) throw Error("not_found");
        if (task.signal.aborted) return;
        if (previous.current !== update.status) changed();
        previous.current = update.status;
        setRow(update);
        setError(false);
        if (update.status === "wait") timer = setTimeout(poll, 5000);
        if (update.status === "accept") timer = setTimeout(poll, 30000);
      } catch {
        if (task.signal.aborted) return;
        setError(true);
        if (previous.current === "wait") timer = setTimeout(poll, 15000);
      }
    };
    void poll();
    return () => { task.abort(); clearTimeout(timer); };
  }, [active, attempt, changed, original.request_id]);
  useEffect(() => {
    if (row.status !== "wait" || row.issue === "verification") revealResult();
  }, [row.status, row.issue, revealResult]);
  const info = statuses[row.status];
  const money = (amount: number) => hidden ? "••••" : formatMoney(amount);
  return <>
    <Animated.View key={row.status} entering={reduced ? undefined : FadeInDown.duration(motionDuration.reveal).easing(EASE_OUT)}>
      <Card>
        <View style={{ alignItems: "center", gap: space.xs }} accessibilityLiveRegion="polite">
          <View style={{ width: 64, height: 64, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
          {row.status === "wait" ? <BrandLoading compact label="بانتظار التأكيد" size={36} quiet />
            : row.status === "accept" ? <SuccessCheck size={52} /> : <Animated.View entering={reduced ? undefined : ZoomIn.duration(motionDuration.feedback)}>
              {row.status === "reject" ? <CircleX size={46} color={color.danger} /> : <Undo2 size={46} color={color.info} />}
            </Animated.View>}
          </View>
          <Txt kind="heading" tone={info.tone}>عملية {info.title}</Txt>
          {!!issueText(row) && <Txt tone={info.tone} style={{ textAlign: "center" }}>{issueText(row)}</Txt>}
          {!(row.status === "wait" && row.issue === "verification") && <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>
            {row.status === "reject" ? "أُعيد " + money(row.price) + " إلى رصيدك المتاح." : info.detail}
          </Txt>}
        </View>
        <Row label="رقم العملية" value={"#" + row.transfer_no} ltr selectable />
        <Row label="الخدمة" value={services[row.service]} />
        <Row label={phoneLabel(row.service)} value={hidden ? "••••" : row.phone} ltr />
        <Row label={isBill(row.service) ? "مبلغ التسديد" : "الباقة"} value={money(row.amount)} />
        <Row label={({ wait: "المحجوز", accept: "المقتطع", reject: "المُحرّر", refunded: "المستردّ" })[row.status]} strong value={money(row.price)} />
        <Row label="المتاح قبل الحجز" value={money(row.balance_before)} />
        <Row label="المتاح وقت الحجز" value={money(row.balance_after)} />
        <Row label="توقيت دمشق" value={formatDate(row.created_at)} ltr />
        <Row label="آخر تحديث" value={formatDate(row.updated_at)} ltr />
        {row.transfer_ref ? <Row label="رقم التحويل" value={row.transfer_ref} ltr stacked selectable />
          : row.provider_order_id ? <Row label="طلب المزوّد" value={row.provider_order_id} ltr stacked selectable />
          : row.status === "reject" ? null : <Badge title="بانتظار المرجع" tone="neutral" icon={Clock3} />}
      </Card>
    </Animated.View>
    {error && <Banner message="تعذّر تحديث الحالة. المعروض آخر حالة مؤكدة. لا تعيدي الإرسال." />}
    <Button title="سجل العمليات" onPress={history} />
    <View style={wrap}>
      <Button small style={{ flexGrow: 1 }} title="تحديث الحالة" variant="secondary" icon={RefreshCw} onPress={check} />
      <Button small style={{ flexGrow: 1 }} title="كشف الحركات" onPress={statement} variant="secondary" />
    </View>
    {row.status !== "wait" && <Button title="تحويل جديد" onPress={reset} variant="ghost" />}
  </>;
}
