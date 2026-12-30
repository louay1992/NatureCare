import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, TextInput, View } from "react-native";
import { useUITheme } from "../theme";
import { Action, Brand, Icon, Label, Line, Notice, Reveal, between, money, row, wrap } from "./Elements";
import { face, serviceName } from "./Composer";
import {
  issueText,
  isBill,
  isCash,
  matches,
  readHistory,
  readTransfer,
  statuses,
  statusCodes,
  type Status,
  type Transfer,
} from "./model";

type TelecomMethod =
  "telecom_reserve" | "telecom_status" | "telecom_refresh_status" | "telecom_home_v2" | "telecom_history_v2";
export type RPC = (method: TelecomMethod, args?: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
export type Filter = { query: string; status: Status | null; before: number[] };
export const initialFilter: Filter = { query: "", status: null, before: [] };
export const lookup = async (rpc: RPC, id: string, c: boolean, signal?: AbortSignal, refresh = false) => {
  const raw = await rpc(refresh ? "telecom_refresh_status" : "telecom_status", { p_request: id }, signal);
  return raw === null ? null : readTransfer(raw, id, c);
};
const stamp = (time: string) =>
  new Date(time).toLocaleString("en-GB", { timeZone: "Asia/Damascus", hour: "2-digit", minute: "2-digit", hour12: false });
const date = (time: string) =>
  new Date(time).toLocaleDateString("ar-SY-u-nu-latn", {
    timeZone: "Asia/Damascus",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export function transferState(r: Transfer, c: boolean) {
  const verify = r.status === "wait" && r.issue === "verification",
    s = r.status;
  const title = verify ? "قيد التحقق" : statuses[s].title;
  const effect = c
    ? { wait: "مضاف مؤقتاً", accept: "مضاف للعهدة", reject: "معكوس", refunded: "مستردّ" }[s]
    : { wait: "محجوز", accept: "مقتطع", reject: "محرّر", refunded: "مستردّ" }[s];
  const headline =
    s === "wait"
      ? verify
        ? "العملية قيد التحقق"
        : "بانتظار التأكيد"
      : s === "accept"
        ? isBill(r.service)
          ? "تمّ تسديد الفاتورة"
          : isCash(r.service)
            ? "تمّ تحويل الكاش"
            : "تمّ شحن الرصيد"
        : s === "reject"
          ? "عملية مرفوضة"
          : "عملية مستردّة";
  const detail = c
    ? {
        wait: "أضيف المبلغ مؤقتاً إلى عهدتك. لا تُعد الإرسال.",
        accept: "ثُبّت المبلغ على عهدتك مرة واحدة.",
        reject: "أُلغي المبلغ المضاف إلى عهدتك.",
        refunded: "عُكس المبلغ على عهدتك بعد نجاح سابق.",
      }[s]
    : {
        wait: "حُجز المبلغ. يمكنك متابعة النتيجة من السجل دون إعادة الإرسال.",
        accept: "ثُبّت الخصم من المبلغ المحجوز مرة واحدة.",
        reject: "حُرّر الحجز بالكامل دون خصم.",
        refunded: "أُعيد المبلغ بعد نجاح سابق. يظهر الاسترداد في كشف الحركات.",
      }[s];
  return { title, effect, headline, detail, verify, tone: statuses[s].tone };
}
function useActive() {
  const [active, set] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (v) => set(v === "active"));
    return () => sub.remove();
  }, []);
  return active;
}
const size = 30;
type JournalProps = { attempt: number; filter: Filter; change: (f: Filter) => void; c: boolean; rpc: RPC; changed: () => void };
/** One page of the journal, read again while an operation in it still waits. */
export function useJournal({ filter, change, c, rpc, changed, attempt }: JournalProps) {
  const active = useActive();
  const [page, set] = useState<Transfer[]>(),
    [failed, fail] = useState(false);
  const old = useRef<Transfer[]>([]),
    { query, status, before } = filter,
    cursor = before.at(-1) ?? null;
  const move = (next: number[]) => {
    set(undefined);
    change({ ...filter, before: next });
  };
  useEffect(() => {
    if (!active) return;
    const task = new AbortController(),
      start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const rows = readHistory(await rpc("telecom_history_v2", { p_before: cursor, p_limit: size + 1 }, task.signal), c);
        if (task.signal.aborted) return;
        if (old.current.some((o) => rows.some((r) => r.request_id === o.request_id && r.status !== o.status))) changed();
        old.current = rows;
        fail(false);
        set(rows);
        if (rows.some((r) => r.status === "wait")) timer = setTimeout(poll, Date.now() - start < 20000 ? 1500 : 8000);
      } catch {
        if (task.signal.aborted) return;
        fail(true);
        if (old.current.some((r) => r.status === "wait")) timer = setTimeout(poll, 8000);
      }
    };
    void poll();
    return () => {
      task.abort();
      clearTimeout(timer);
    };
  }, [active, rpc, c, cursor, attempt, changed]);
  const results = page?.slice(0, size).filter((x) => matches(x, status, query));
  return {
    page, results, failed, cursor,
    newer: cursor ? () => move(before.slice(0, -1)) : undefined,
    older: page && page.length > size ? () => move([...before, page[size - 1].transfer_no]) : undefined,
  };
}
export function Journal({ open, hidden, ...props }: JournalProps & { open: (x: Transfer) => void; hidden: boolean }) {
  const t = useUITheme(),
    { filter, change, c } = props,
    { query, status, before } = filter,
    { page, results, failed, cursor, newer, older } = useJournal(props);
  return (
    <>
      <View
        style={[
          row,
          {
            paddingHorizontal: 12,
            borderWidth: 1,
            borderRadius: 15,
            borderColor: t.fieldLine ?? t.inkSoft,
            backgroundColor: t.window ?? t.surface,
          },
        ]}
      >
        <Icon name="search" color={t.inkSoft} />
        <TextInput
          value={query}
          onChangeText={(query) => change({ ...filter, query })}
          accessibilityLabel="بحث في الصفحة"
          placeholder="الخدمة أو المرجع أو آخر 4 أرقام"
          placeholderTextColor={t.inkSoft}
          style={{
            flex: 1,
            minWidth: 0,
            width: "100%",
            minHeight: 52,
            fontFamily: t.font.regular,
            fontSize: 15 * (t.textScale ?? 1),
            textAlign: "right",
            color: t.ink,
          }}
        />
        {!!query && <Action icon="cross" title="مسح البحث" kind="round" press={() => change({ ...filter, query: "" })} />}
      </View>
      <View style={[wrap, { gap: 3 }]}>
        {[null, ...statusCodes].map((k) => (
          <Action
            key={k ?? "all"}
            kind="bare"
            small
            flex
            active={status === k}
            title={!k ? "الكل" : k === "wait" ? "قيد المتابعة" : statuses[k].title}
            press={() => change({ ...filter, status: k })}
          />
        ))}
      </View>
      <Label size={12} color={t.inkSoft}>
        البحث ضمن الصفحة {before.length + 1}
      </Label>
      {failed && <Notice text="تعذّر تحديث السجل. تحقّق من الاتصال ثم حدّث السجل." />}
      {!page && !failed && <ActivityIndicator color={t.brand} />}
      {results?.length === 0 && (
        <Label center>{!page?.length && !cursor ? "لا توجد عمليات بعد." : "لا توجد عمليات مطابقة في هذه الصفحة."}</Label>
      )}
      {results?.map((r, i) => {
        const info = transferState(r, c),
          day = date(r.created_at);
        return (
          <React.Fragment key={r.request_id}>
            {(!i || date(results[i - 1].created_at) !== day) && (
              <Label bold color={t.inkSoft} size={13}>
                {day}
              </Label>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => open(r)}
              style={({ pressed }) => ({
                padding: 13,
                gap: 6,
                backgroundColor: t.surface,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: t.frame ?? t.line,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View style={between}>
                <View style={row}>
                  <Brand service={r.service} size={26} />
                  <Label bold>{serviceName(r.service)}</Label>
                </View>
                <View
                  style={{
                    backgroundColor: t[`${info.tone}Soft`],
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 12,
                  }}
                >
                  <Label size={13} bold color={t[info.tone]}>
                    {info.title}
                  </Label>
                </View>
              </View>
              <View style={between}>
                <Label ltr color={t.inkSoft}>
                  {hidden ? "••••" : r.phone}
                </Label>
                <Label bold size={14}>
                  {info.effect} {hidden ? "••••" : money(r.price)}
                </Label>
              </View>
              <View style={between}>
                <Label size={13} color={t.inkSoft}>
                  ‎#{r.transfer_no} · {stamp(r.created_at)}
                </Label>
                <Icon name="arrow" color={t.inkSoft} size={17} />
              </View>
            </Pressable>
          </React.Fragment>
        );
      })}
      <View style={wrap}>
        {newer && <Action title="الأحدث" kind="secondary" press={newer} />}
        {older && <Action title="الأقدم" kind="secondary" press={older} />}
      </View>
    </>
  );
}
type ReceiptProps = { original: Transfer; c: boolean; rpc: RPC; changed: () => void; outcome: (s: Status) => void };
/** One operation as the server knows it now: followed until its result comes, and asked about by hand. */
export function useReceipt({ original, c, rpc, changed, outcome }: ReceiptProps) {
  const active = useActive(),
    [r, set] = useState(original),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0);
  const previous = useRef(original.status),
    manual = useRef(false),
    last = useRef(0);
  useEffect(() => {
    if (!active) return;
    const task = new AbortController(),
      start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const refresh = manual.current;
        manual.current = false;
        const next = await lookup(rpc, original.request_id, c, task.signal, refresh);
        if (task.signal.aborted) return;
        if (!next) throw Error("missing");
        if (next.status !== previous.current) {
          changed();
          outcome(next.status);
        }
        previous.current = next.status;
        set(next);
        fail(false);
        const elapsed = Date.now() - start;
        if (next.status === "wait") timer = setTimeout(poll, elapsed < 10000 ? 750 : elapsed < 60000 ? 2000 : 5000);
        if (next.status === "accept") timer = setTimeout(poll, 30000);
      } catch {
        if (task.signal.aborted) return;
        fail(true);
        if (previous.current === "wait") timer = setTimeout(poll, 5000);
      }
    };
    void poll();
    return () => {
      task.abort();
      clearTimeout(timer);
    };
  }, [active, attempt, changed, outcome, c, rpc, original.request_id]);
  const update = () => {
    if (Date.now() - last.current < 800) return;
    last.current = Date.now();
    manual.current = r.status === "wait";
    retry((n) => n + 1);
  };
  return { r, error, update };
}
export function Receipt({ hidden, history, statement, reset, ...props }: ReceiptProps & { hidden: boolean; history: () => void; statement: () => void; reset: () => void }) {
  const t = useUITheme(),
    { c } = props,
    { r, error, update } = useReceipt(props),
    [expanded, expand] = useState(false);
  const info = transferState(r, c),
    value = (n: number) => (hidden ? "••••" : money(n)),
    hide = hidden ? "••••" : null;
  return (
    <>
      <View
        style={{ padding: 16, borderRadius: 23, borderWidth: 1, borderColor: t.frame ?? t.line, backgroundColor: t.surface, gap: 13 }}
      >
        <View style={between}>
          <Label size={13} color={t.inkSoft}>
            عملية ‎#{r.transfer_no}
          </Label>
          <Label color={t.inkSoft} size={13}>
            {date(r.created_at)} · {stamp(r.created_at)}
          </Label>
        </View>
        <View accessibilityLiveRegion="polite">
          <Reveal key={info.headline} style={{ alignItems: "center", gap: 10 }}>
            <Reveal
              mode="pop"
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t[`${info.tone}Soft`],
              }}
            >
              {r.status === "wait" && !info.verify ? (
                <ActivityIndicator color={t.warning} size="large" />
              ) : (
                <Icon
                  name={info.verify ? "shield" : r.status === "accept" ? "check" : r.status === "reject" ? "cross" : "undo"}
                  color={t[info.tone]}
                  size={34}
                />
              )}
            </Reveal>
            <Label bold center size={21} color={t[info.tone]}>
              {info.headline}
            </Label>
            <Label center size={14} color={t.inkSoft}>
              {info.detail}
            </Label>
            {info.verify && (
              <Label center color={t.warning}>
                تحتاج بيانات المزوّد إلى مطابقة. لا تُعد الإرسال.
              </Label>
            )}
            {r.status === "reject" && (
              <Label center color={t.danger} size={14}>
                {issueText(r)
                  .replaceAll("اختاري", c ? "اختر" : "اختاري")
                  .replaceAll("تحقّقي", c ? "تحقّق" : "تحقّقي")}
              </Label>
            )}
            <Label size={13} color={t.inkSoft}>
              {info.effect}
            </Label>
            <Label center size={29} bold>
              {value(r.price)}
            </Label>
          </Reveal>
        </View>
        <View style={{ borderTopWidth: 1, borderStyle: "dashed", borderColor: t.line }} />
        <View style={between}>
          <Brand service={r.service} />
          <Label bold>{serviceName(r.service)}</Label>
          <Label ltr>{hide ?? r.phone}</Label>
        </View>
        <Line label={face(r.service)} value={value(r.amount)} />
        <Line label="فرق السعر" value={value(r.price - r.amount)} />
        <Action
          kind="bare"
          title={expanded ? "إخفاء الأرصدة والمراجع" : "الأرصدة ومراجع العملية"}
          icon="down"
          press={() => expand(!expanded)}
        />
        {expanded && (
          <Reveal style={{ gap: 10 }}>
            <Line label={c ? "العهدة قبل العملية" : "المتاح قبل الحجز"} value={value(r.balance_before)} />
            <Line label={c ? "العهدة بعد الإضافة" : "المتاح بعد الحجز"} value={value(r.balance_after)} />
            {(r.status === "refunded" || r.status === "reject") && (
              <Line label={c ? "عكس الإضافة" : "المبلغ المُعاد"} value={value(r.price)} />
            )}
            {!!r.provider_order_id && <Line label="طلب المزوّد" value={hide ?? r.provider_order_id} />}
            {!!r.transfer_ref && <Line label="مرجع التحويل" value={hide ?? r.transfer_ref} />}
            <Line label="آخر تحديث" value={date(r.updated_at) + " · " + stamp(r.updated_at)} />
          </Reveal>
        )}
      </View>
      {error && <Notice text="تعذّر تحديث الحالة. المعروض آخر حالة مؤكدة. لا تُعد الإرسال." />}
      {(r.status === "wait" || r.status === "accept" || error) && (
        <Action
          kind="secondary"
          icon="refresh"
          title="تحديث الحالة"
          press={update}
        />
      )}
      {r.status === "reject" && <Action title="مراجعة نوع الخدمة" press={reset} />}
      <Action title="سجل العمليات" kind={r.status === "reject" ? "secondary" : "primary"} press={history} />
      <View style={wrap}>
        {r.status !== "reject" && r.status !== "wait" && <Action title="عملية جديدة" kind="secondary" flex press={reset} />}
        <Action title="كشف الحركات" kind="secondary" flex press={statement} />
      </View>
    </>
  );
}
