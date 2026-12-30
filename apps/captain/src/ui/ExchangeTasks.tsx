import { resolveExchangeNotice, type ExchangeNotice } from "../domain/exchangeNotice";
import React, { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { api, NetworkError } from "../services/api";
import { countAr, PIECES } from "../domain/arabic";
import { date, money, phone } from "../domain/model";
import { cashForTask, confirmedExchange, exchangeCommand, exchangeStage, exchangeStep,
  type ExchangeCommand, type ExchangeTask } from "../domain/exchanges";
import type { Preferences } from "../domain/preferences";
import { BackBar, Button, Card, Empty, Icon, SegmentTabs, Sheet, StatusBadge, Text, useTheme } from "./primitives";
import { PullRefresh, Stagger } from "./motion";
import { HoldToConfirm } from "./DeliveryConfirm";
import { ListLoading } from "./Loading";
import { AnimatedLogo } from "./AnimatedLogo";

type Props = {
  target?: ExchangeNotice; unlocked: boolean; validate: () => Promise<boolean>;
  prefs: Preferences; readonly: boolean; currency: string; backLabel: string;
  busyRef: React.RefObject<boolean>; onBack: () => void; onChanged: () => void;
};

function errorMessage(e: unknown) {
  return e instanceof Error && /[ء-ي]/.test(e.message) ? e.message : "تعذّر تحميل المهمة. حاول مجددًا.";
}

const reference = (n: number) => "\u2066#" + n + "\u2069";

function cashLabel(t: ExchangeTask, currency: string, receipt = false) {
  const amount = cashForTask(t);
  if (amount === null) return "تأكّد من المبلغ مع الإدارة";
  if (!amount) return "دون تحصيل أو دفع";
  const direction = amount > 0 ? (receipt ? "استلمت من الزبون" : "حصّل من الزبون")
    : (receipt ? "سلّمت للزبون" : "أعطِ الزبون");
  return direction + " " + money(Math.abs(amount), currency);
}

export function ExchangeTasks(props: Props) {
  const { s, colors } = useTheme();
  const [rows, setRows] = useState<ExchangeTask[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [next, setNext] = useState(0);
  const [filter, setFilter] = useState<"active" | "history">("active");
  const [opened, setOpened] = useState<ExchangeTask>();
  // The parent keys this screen by owner and event. A later tap or logout
  // unmounts the old request before its response can populate the sheet.
  const [noticeState, setNoticeState] = useState<"waiting" | "retry" | "missing" | "done">(props.target ? "waiting" : "done");
  const validate = useEffectEvent(props.validate);
  const target = props.target;
  const canResolve = props.unlocked && !props.readonly && noticeState === "waiting";
  useEffect(() => {
    if (!target || !canResolve) return;
    let live = true;
    void resolveExchangeNotice(target, async () => live && await validate(), api.exchangeNotice)
      .then((task) => {
        if (!live) return;
        if (task) setOpened(task);
        setNoticeState(task ? "done" : "missing");
      }).catch(() => { if (live) setNoticeState("retry"); });
    return () => { live = false; };
  }, [target, canResolve]);
  const latestRead = useRef<symbol | null>(null);
  const load = useCallback(async (offset = 0) => {
    const request = Symbol();
    latestRead.current = request;
    setLoading(true);
    setError("");
    try {
      const page = await api.exchangeTasks(offset);
      if (latestRead.current !== request) return;
      setNext(page.length === 100 ? offset + 100 : 0);
      setRows((prev) => {
        const byId = new Map((offset ? prev : []).map((t) => [t.id, t]));
        for (const t of page) if (t?.id && t.shipping === false) byId.set(t.id, t);
        return Array.from(byId.values());
      });
    } catch (e) {
      if (latestRead.current === request) setError(errorMessage(e));
    } finally {
      if (latestRead.current === request) setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (noticeState !== "done") return;
    let disposed = false;
    void Promise.resolve().then(() => { if (!disposed) void load(); });
    return () => { disposed = true; latestRead.current = null; };
  }, [load, noticeState]);
  const active = rows.filter((t) => t.status === "assigned");
  const shown = filter === "active" ? active : rows.filter((t) => t.status !== "assigned");
  const reload = () => { if (!opened && !loading) void load(); };
  if (noticeState !== "done") {
    const unavailable = noticeState === "missing";
    const offline = props.readonly || noticeState === "retry";
    return <ScrollView contentContainerStyle={s.content} testID="exchange-notice">
      <BackBar label={props.backLabel} title="مهام التبديل" onPress={props.onBack} />
      {unavailable || offline ? <Card style={{ gap: 12 }}>
        <Text accessibilityRole="alert">{unavailable ? "لم تعد هذه المهمة متاحة لحسابك." : "تعذّر التحقق من المهمة. أعد المحاولة عند الاتصال."}</Text>
        {!unavailable && <Button label="إعادة المحاولة" icon="refresh" disabled={props.readonly} onPress={() => setNoticeState("waiting")} />}
        <Button label="عرض مهامي" icon="swap" outline onPress={() => setNoticeState("done")} />
      </Card> : <ListLoading label="جارٍ التحقق من المهمة" count={1} lines={3} />}
    </ScrollView>;
  }
  return <View style={{ flex: 1 }} testID="exchanges-screen">
    <PullRefresh refreshing={loading && rows.length > 0} onRefresh={reload}>
      <ScrollView contentContainerStyle={[s.content, { gap: 14 }]}>
        <BackBar label={props.backLabel} title="مهام التبديل" onPress={props.onBack} />
        <SegmentTabs<"active" | "history"> items={[{ key: "active", label: "بانتظارك", badge: active.length },
          { key: "history", label: "السجل" }]} value={filter} onChange={setFilter} />
        {props.readonly && <Text style={{ color: colors.warning }}>للعرض فقط. اتصل بالخادم قبل تنفيذ أي خطوة.</Text>}
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        {loading && !rows.length ? <ListLoading label="جارٍ تحميل مهام التبديل" count={2} lines={3} /> :
          !shown.length && !error ? <Empty icon={filter === "active" ? "swap" : "receipt"}
            title={next ? "لا توجد نتائج ضمن الصفحة الحالية" : filter === "active" ? "أنجزت مهامك الحالية" : "لا توجد مهام سابقة"}
            detail={filter === "active" ? "ستظهر مهام التبديل هنا عند إسنادها إليك." : "ستجد هنا إيصالاتك والمهام المحالة للإدارة."} /> :
            shown.map((t, i) => <Stagger key={t.id} index={i} group={"exchanges-" + filter}>
              <Card style={{ gap: 10 }}>
                <View style={[s.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                  <StatusBadge label={exchangeStage(t)} tone={t.status === "failed" ? "warning" : t.status === "assigned" ? "info" : "neutral"} />
                  <Text style={s.muted}>{"تبديل " + reference(t.request_no)}</Text>
                </View>
                <Text style={s.heading}>{t.customer_name || "طلب " + reference(t.order_no)}</Text>
                {t.status === "assigned" ? <>
                  {!!t.customer_address && <Text style={s.muted}>{t.customer_address}</Text>}
                  <Text>{!t.picked ? "استلام " + (t.actual_name || t.product_name)
                    : t.leg === "giveback" ? "إعادة " + (t.actual_name || t.product_name)
                    : t.solution === "refund" ? "القطعة مستلمة" : "تسليم " + (t.replacement_name || "البديل")} · {countAr(t.qty, PIECES)}</Text>
                  {!props.prefs.hideBalance && <Text style={{ color: colors.primary, fontWeight: "700" }}>{cashLabel(t, props.currency)}</Text>}
                </> : <Text style={s.muted}>{date(t.updated_at)}</Text>}
                <Button testID={"exchange-open-" + t.request_no} label={t.status === "assigned" ? "تفاصيل المهمة" : "عرض السجل"}
                  outline icon="eye" disabled={loading || !!error} onPress={() => setOpened(t)} />
              </Card>
            </Stagger>)}
        {!!next && !error && <Button label="عرض المزيد" outline icon="more" disabled={loading} onPress={() => void load(next)} />}
        <Button label={error ? "إعادة المحاولة" : "تحديث المهام"} icon="refresh" outline disabled={loading} onPress={reload} />
      </ScrollView>
    </PullRefresh>
    {!!opened && props.unlocked && <TaskSheet {...props} initial={opened} onDismiss={(refresh) => {
      setOpened(undefined);
      if (refresh) { props.onChanged(); void load(); }
    }} />}
  </View>;
}

function TaskSheet({ initial, prefs, currency, readonly, busyRef, onDismiss }: Props & {
  initial: ExchangeTask; onDismiss: (refresh: boolean) => void;
}) {
  const { s, colors } = useTheme();
  const [t, setTask] = useState(initial);
  const [fail, setFail] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [issue, setIssue] = useState("");
  const [retry, setRetry] = useState<ExchangeCommand>();
  const [reveal, setReveal] = useState(!prefs.hideBalance);
  const [callError, setCallError] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const changed = t.revision !== initial.revision;
  const active = t.status === "assigned";
  const paid = ["closed", "completed"].includes(t.status);
  const step = exchangeStep(t);
  const incoming = t.actual_name || t.product_name;
  const outgoing = t.leg === "giveback" ? incoming : t.leg === "inspection" || t.solution === "refund" ? null : t.replacement_name;
  const amount = cashForTask(t);
  const number = phone(t.customer_phone || "", "");
  const action = fail ? "تسجيل التعذّر" : step === "pickup" ? "تأكيد استلام القطعة"
    : t.leg === "giveback" ? "تأكيد إعادة القطعة" : t.solution === "refund" ? "تأكيد ردّ المبلغ"
    : amount ? "تأكيد التسليم والمبلغ" : "تأكيد تسليم البديل";

  async function record() {
    if (readonly || busyRef.current || (!fail && !step)) return;
    busyRef.current = true;
    setBusy(true);
    let command = retry;
    try {
      command ??= exchangeCommand(t, fail ? "fail" : step!, randomUUID(), note);
      const result = await api.executeExchange(command);
      if (!result) throw new NetworkError("لم يصل تأكيد التنفيذ.");
      if (!confirmedExchange(command, result)) throw Error("تغيّرت حالة المهمة. لا تكرّر الدفع أو التسليم. حدّث المهام وراجع الإدارة.");
      setTask(result);
      setFail(false);
      setIssue("");
      setRetry(undefined);
      setChecked(false);
      scroll.current?.scrollTo({ y: 0, animated: false });
      AccessibilityInfo.announceForAccessibility?.(result.status === "assigned" ? "تم استلام القطعة" : exchangeStage(result));
    } catch (e) {
      // Lost reply: retry only the identical operation with the same id and revision.
      const uncertain = e instanceof NetworkError;
      setRetry(uncertain ? command : undefined);
      setIssue(uncertain ? "لم يصل التأكيد. لا تكرّر التسليم أو الدفع. تحقّق من العملية عند عودة الاتصال." : errorMessage(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const close = () => closeRef.current?.();
  const cashDone = cashLabel(t, currency, true);
  const confirmation = step === "pickup" ? "استلمت الصنف والكمية المطابقين" : t.leg === "giveback" ? "أعدت القطعة للزبون"
    : t.solution === "refund" ? cashDone : amount ? "سلّمت البديل و" + cashDone : "سلّمت الصنف والكمية المطابقين";
  const hidden = !reveal && !!amount;
  const footer = <View style={{ gap: 8 }}>
    {!!issue && <Text accessibilityRole="alert" style={{ color: colors.red }}>{issue}</Text>}
    {retry ? <Button testID="exchange-retry" icon="refresh" label="تحقّق من العملية" disabled={busy || readonly} onPress={() => void record()} />
      : issue || !active || readonly ? <Button testID="exchange-done" label={issue ? "العودة وتحديث المهام" : "تم"} onPress={close} />
      : <>
        {!fail && step && (hidden ?
          <Button label="إظهار المبلغ قبل التأكيد" icon="eye" outline onPress={() => setReveal(true)} /> :
          <Pressable testID="exchange-check" accessibilityRole="checkbox" accessibilityLabel={confirmation}
            accessibilityState={{ checked, disabled: busy }} style={[s.row, { minHeight: 44 }]} disabled={busy} onPress={() => setChecked(!checked)}>
            <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center", borderRadius: 7,
              borderWidth: 2, borderColor: checked ? colors.action : colors.field, backgroundColor: checked ? colors.action : colors.paper }}>
              {checked && <Icon name="check" size={18} color="#fff" />}
            </View>
            <Text style={{ flex: 1, fontWeight: "700", fontSize: 14 }}>{confirmation}</Text>
          </Pressable>)}
        {(fail || step) && <HoldToConfirm key={action + t.revision} testID="exchange-confirm" prefs={prefs} action={action}
          pending={busy} pendingLabel="جارٍ تثبيت العملية…" onConfirm={() => void record()}
          disabled={fail ? !note.trim() : !checked || hidden} />}
        <Button testID="exchange-fail" label={fail ? "العودة إلى المهمة" : "تعذّر التنفيذ"} outline icon={fail ? "back" : "flag"}
          disabled={busy} onPress={() => { setFail(!fail); setChecked(false); scroll.current?.scrollTo({ y: 0, animated: false }); }} />
      </>}
  </View>;
  return <Sheet title={"تبديل " + reference(t.request_no)} testID="exchange-sheet" closeRef={closeRef} holdHeight steady scrollRef={scroll}
    onClose={() => onDismiss(changed || !!issue)} closeDisabled={busy} footer={footer}>
    <Stagger key={String(t.revision) + fail} index={0} group="exchange-details">
      <View style={{ gap: 12 }}>
        {changed && !fail && <View style={{ flexDirection: active ? "row-reverse" : "column", alignItems: "center", gap: 6 }} testID="exchange-receipt">
          <AnimatedLogo variant="done" size={active ? 36 : 64} label="تم التسجيل" />
          <Text style={s.heading}>{active ? "تم استلام القطعة" : t.status === "failed" ? "أُحيلت المهمة للإدارة" : exchangeStage(t)}</Text>
        </View>}
        <View style={[s.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
          <StatusBadge label={exchangeStage(t)} tone={active ? "info" : t.status === "failed" ? "warning" : "neutral"} />
          <Text style={s.muted}>{"الطلب " + reference(t.order_no)}</Text>
        </View>
        {(!active || changed) && <Text style={s.muted}>{"مرجع التبديل " + reference(t.request_no) + " · " + date(t.updated_at)}</Text>}
        {fail ? <>
          <Text style={s.heading}>ما الذي منعك من إتمام المهمة؟</Text>
          <Text style={s.muted}>{t.picked ? "الاستلام مسجّل. احتفظ بالقطعة واتّبع تعليمات الإدارة." : "إن استلمت القطعة، سجّل استلامها أولًا."} لا تُسلّم أو تُحصّل أي مبلغ.</Text>
          <TextInput testID="exchange-failure-reason" accessibilityLabel="سبب التعذّر" placeholder="مثلاً، الصنف لا يطابق المهمة" multiline
            placeholderTextColor={colors.muted} style={[s.input, { textAlign: "right", minHeight: 100, textAlignVertical: "top" }]}
            value={note} editable={!busy && !issue} onChangeText={setNote} maxLength={500} />
        </> : <>
          {!!t.customer_name && <Text style={s.heading}>{t.customer_name}</Text>}
          {active && !!t.customer_address && <Text style={s.muted}>{t.customer_address}</Text>}
          <View style={{ backgroundColor: colors.soft, padding: 14, borderRadius: 16, gap: 10 }}>
            {active && !t.picked && t.leg === "exchange" && <Text style={s.muted}>سجّل الاستلام أولًا، ثم أتمّ التسوية.</Text>}
            {t.leg !== "giveback" && <ProductLine label={t.picked ? "تم الاستلام" : active ? "استلم من الزبون" : "القطعة المطلوبة"}
              name={incoming} qty={t.qty} icon={t.picked ? "checkc" : "inbound"} />}
            {!!outgoing && <ProductLine label={paid || t.status === "rejected" ? "تم التسليم" : !active ? "القطعة المقررة" : t.leg === "giveback" ? "أعِد للزبون" : "سلّم للزبون"}
              name={outgoing} qty={t.qty} icon={t.leg === "giveback" ? "undo" : "box"} />}
          </View>
          {active && t.leg === "inspection" && <Text style={s.muted}>سلّم القطعة للإدارة للفحص. تتولى الإدارة قرار قبول الطلب.</Text>}
          {active && !step && <Text style={{ color: colors.red }}>تعليمات التنفيذ غير مكتملة. راجع الإدارة قبل المتابعة.</Text>}
          {active || paid ? reveal || (!amount && !t.fee) ?
            <View style={{ backgroundColor: amount && amount < 0 ? colors.warningFill : colors.infoFill, padding: 14, borderRadius: 16, gap: 6 }}>
              <Text testID="exchange-cash" style={s.heading}>{cashLabel(t, currency, paid)}</Text>
              {active && !!amount && amount < 0 && <Text>استخدم المبلغ الذي سلّمته لك الشركة فقط.</Text>}
              {!!t.fee && t.leg === "exchange" && <Text style={s.muted}>{"أجرتك منفصلة عن مبلغ الزبون · " + money(t.fee, currency)}</Text>}
            </View>
            : hidden && active ? <Text style={s.muted}>المبلغ مخفي لحماية خصوصيتك.</Text>
              : <Button label="إظهار تفاصيل المبلغ" icon="eye" outline onPress={() => setReveal(true)} />
            : t.status === "failed" && <Text style={s.muted}>بانتظار مراجعة الإدارة. لم تُسجّل حركة نقدية.</Text>}
          {!!t.task_note && <Text>{t.task_note}</Text>}
          {active && !!number && <Button label={"اتصال · " + number} icon="phone" outline disabled={busy}
            onPress={() => void Linking.openURL("tel:" + (number.startsWith("0") ? "" : "+") + number).catch(() => setCallError(true))} />}
          {callError && <Text style={s.muted}>تعذّر فتح الاتصال. استخدم الرقم أعلاه.</Text>}
          {active && readonly && <Text style={{ color: colors.warning }}>يلزم الاتصال بالخادم لتنفيذ المهمة.</Text>}
        </>}
      </View>
    </Stagger>
  </Sheet>;
}

function ProductLine({ label, name, qty, icon }: { label: string; name: string; qty: number; icon: string }) {
  const { s, colors } = useTheme();
  return <View style={s.row}>
    <Icon name={icon} color={colors.primary} size={22} />
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={s.muted}>{label} · {countAr(qty, PIECES)}</Text>
      <Text style={{ fontWeight: "700" }}>{name}</Text>
    </View>
  </View>;
}
