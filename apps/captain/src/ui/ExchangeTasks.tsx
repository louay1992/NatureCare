// «التبديل والإرجاع»: the pieces he takes from a customer, and what he gives for them. Two acts that are never one: first the piece in his hand,
// then the product or the money. Only the server chooses the solution and the amount; here he sees which side of the exchange is now.
import React, { useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Image, Linking, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Amount, DewButton, Field, L, LeafButton, LeafIcon, LeafPage, Note, OrderRow, PageScroll, PaperPage, SkeletonBlock, Strip, landRun, leaf, useDew, useGutter, useLeaf, useLetters, useRoom } from "@naturecare/ui";
import { native } from "@naturecare/ui/src/motion";
import { api, NetworkError } from "../services/api";
import { money, phone } from "../domain/model";
import { clock, damascusDay } from "../domain/operations34";
import { dayWords } from "../domain/sales";
import { cleanAddress } from "../domain/location";
import { cashForTask, confirmedExchange, exchangeCommand, exchangeDone, exchangeFace, exchangeLine, exchangeStage, exchangeStep, type ExchangeCommand, type ExchangeSide, type ExchangeTask } from "../domain/exchanges";
import { resolveExchangeNotice, type ExchangeNotice } from "../domain/exchangeNotice";
import type { Preferences } from "../domain/preferences";
import { useAnimatedValue } from "./animation";
import { HoldToConfirm } from "./DeliveryConfirm";
import { useMotion } from "./primitives";
import { Nothing } from "./sale/Gallery";
import { OverPage, Window, pictureOf, twoActs } from "./sale/parts";

/** Says something over the page's foot, which is `room` high. */
type Say = (text: string, icon?: string, room?: number) => void;
type Props = {
  target?: ExchangeNotice; unlocked: boolean; validate: () => Promise<boolean>;
  prefs: Preferences; readonly: boolean; currency: string; say: Say;
  busyRef: React.RefObject<boolean>; /** Closes the task that lies over the list; false when there is none. */ innerBack: React.Ref<() => boolean>; onChanged: () => void;
};
const TITLE = "التبديل والإرجاع";

function errorMessage(e: unknown) {
  return e instanceof Error && /[ء-ي]/.test(e.message) ? e.message : "تعذّر تحميل المهمة. حاول مجددًا.";
}
const when = (at: string) => `${dayWords(damascusDay(at))}، ${clock(at)}`;

export function ExchangeTasks(props: Props) {
  const side = useGutter(), { prefs, readonly, say } = props;
  const [rows, setRows] = useState<ExchangeTask[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [next, setNext] = useState(0);
  const [filter, setFilter] = useState<"active" | "history">("active");
  const [opened, setOpened] = useState<ExchangeTask>();
  // The parent keys this screen by owner and event. A later tap or logout
  // unmounts the old request before its response can populate the page.
  const [noticeState, setNoticeState] = useState<"waiting" | "retry" | "missing" | "done">(props.target ? "waiting" : "done");
  const validate = useEffectEvent(props.validate);
  const target = props.target;
  const canResolve = props.unlocked && !readonly && noticeState === "waiting";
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
  // A list that could not be read again may be behind: a task is opened from what the server said last, never from it.
  const open = (t: ExchangeTask) => { if (error) say("حدّث المهام أولاً، ثم افتح المهمة", "refresh"); else if (!loading) setOpened(t); };

  if (noticeState !== "done") {
    const missing = noticeState === "missing", stuck = readonly || noticeState === "retry", mine = <LeafButton kind={missing ? "second" : "text"} icon={missing ? "swap" : undefined} label="اعرض مهامي" onPress={() => setNoticeState("done")} />;
    return (
      <PaperPage title={TITLE} testID="exchange-notice">
        <PageScroll>
          {missing ? <Nothing alert icon="swap" title="انتهت هذه المهمة" note="لم تعد هذه المهمة متاحة لحسابك." action={mine} />
            : stuck ? <Nothing alert icon="refresh" title="لم نتحقق من المهمة" note="انقطع الاتصال قبل أن تصل. لم يتغير شيء فيها." action={
              <View style={{ gap: 4 }}><LeafButton icon="refresh" label="أعد المحاولة" disabled={readonly} onPress={() => setNoticeState("waiting")} />{mine}</View>} />
            : <TasksLoading label="جارٍ التحقق من المهمة" count={1} />}
        </PageScroll>
      </PaperPage>
    );
  }
  return (
    <View style={{ flex: 1 }} testID="exchanges-screen">
      <PaperPage title={TITLE} refresh={{ refreshing: loading && rows.length > 0, onRefresh: reload }}
        strip={<Strip inset={side} label="المهام" value={filter} onChange={setFilter} items={[{ key: "active", label: "بانتظارك", count: active.length || undefined }, { key: "history", label: "السجل" }]} />}>
        <PageScroll>
          {readonly && <Note icon="info" tone="warn" style={{ marginBottom: 10 }}>تراها فقط الآن. تُنفَّذ الخطوات حين يعود الاتصال.</Note>}
          {!!error && <Note alert icon="info" tone="bad" title="لم تتحدّث المهام" style={{ marginBottom: 10 }} action={<LeafButton size="small" kind="second" icon="refresh" label="أعد المحاولة" onPress={reload} />}>{error}</Note>}
          {loading && !rows.length ? <TasksLoading label="جارٍ تحميل المهام" /> : shown.map((t) => <TaskRow key={t.id} task={t} hidden={prefs.hideBalance} onPress={() => open(t)} />)}
          {!loading && !error && !shown.length && <Nothing icon={filter === "active" ? "swap" : "receipt"} title="لا مهام هنا"
            note={next ? "قد تجد مهام أقدم في الصفحة التالية." : filter === "active" ? "تظهر المهام عند إسنادها إليك." : "تجد هنا ما أنجزته، وما أحلته إلى الإدارة."} />}
          {!!next && !error && <LeafButton kind="quiet" label="مهام أقدم" disabled={loading} onPress={() => void load(next)} style={{ marginTop: 14 }} />}
        </PageScroll>
      </PaperPage>
      {!!opened && props.unlocked && <TaskPage key={opened.id} {...props} initial={opened} onDismiss={(refresh) => {
        setOpened(undefined);
        if (refresh) { props.onChanged(); void load(); }
      }} />}
    </View>
  );
}

const MARK = { inspection: "search", giveback: "undo", exchange: "swap" } as const;
function TaskRow({ task: t, hidden, onPress }: { task: ExchangeTask; hidden: boolean; onPress: () => void }) {
  const open = t.status === "assigned", cash = open ? cashForTask(t) : 0, face = exchangeFace(t), name = t.customer_name || "زبون", figure = cash ? (hidden ? "••••" : money(Math.abs(cash), "")) : undefined, word = cash && cash > 0 ? "حصّل" : "أعطه";
  const line = open ? exchangeLine(t) : `${exchangeStage(t)}، ${when(t.updated_at)}`;
  return (
    <OrderRow testID={"exchange-open-" + t.request_no} no={t.order_no} name={name} place={cleanAddress(t.customer_address) || undefined} amount={figure} amountWord={word} done={!open} tone={open ? "" : t.status === "failed" ? "wait" : face.tone === "done" ? "done" : "off"}
      lines={[{ icon: MARK[t.leg], text: line, tone: open || t.status !== "failed" ? "quiet" : "warn" }]}
      label={[face.title, `الطلب ${t.order_no}`, name, t.customer_address, figure && `${word} ${hidden ? "مبلغاً مخفياً" : figure}`, line].filter(Boolean).join("، ")} onPress={onPress} />
  );
}

/** The tasks that come, in their shape: the number, the name and its amount, the place, and what to do there. */
function TasksLoading({ label, count = 3 }: { label: string; count?: number }) {
  return (
    <View testID="list-loading" accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
      {Array.from({ length: count }, (_, n) => (
        <View key={n} style={{ flexDirection: "row-reverse", gap: 14, paddingVertical: 11 }}>
          <View style={[{ overflow: "hidden" }, leaf("key")]}><SkeletonBlock width={58} height={50} /></View>
          <View style={{ flex: 1, gap: 10, paddingTop: 5 }}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}><SkeletonBlock width={n % 2 ? "46%" : "36%"} height={15} /><SkeletonBlock width="22%" height={15} /></View>
            <View style={{ alignItems: "flex-end", gap: 10 }}><SkeletonBlock width="54%" height={11} /><SkeletonBlock width="78%" height={11} /></View>
          </View>
        </View>
      ))}
    </View>
  );
}

function TaskPage({ initial, prefs, currency, readonly, busyRef, innerBack, say, onDismiss }: Props & { initial: ExchangeTask; onDismiss: (refresh: boolean) => void }) {
  const c = useLeaf();
  const [t, setTask] = useState(initial);
  const [failing, setFailing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [retry, setRetry] = useState<ExchangeCommand>();
  const [reveal, setReveal] = useState(!prefs.hideBalance);
  const close = useRef<(() => void) | null>(null);
  useImperativeHandle(innerBack, () => () => { close.current?.(); return true; }, []);
  const changed = t.revision !== initial.revision;
  const active = t.status === "assigned", step = exchangeStep(t), face = exchangeFace(t), over = face.tone === "done", bad = face.tone === "off";
  const amount = cashForTask(t), hidden = !reveal && !!amount;
  const cash = (n: number) => money(n, currency);

  async function record(action: ExchangeCommand["action"], note = "") {
    if (readonly || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    let command = retry;
    const asked = !!retry;
    try {
      command ??= exchangeCommand(t, action, randomUUID(), note);
      const result = await api.executeExchange(command);
      if (!result) throw new NetworkError("لم يصل تأكيد التنفيذ.");
      if (!confirmedExchange(command, result)) throw Error("تغيّرت حالة المهمة. لا تكرّر الدفع أو التسليم. حدّث المهام وراجع الإدارة.");
      setTask(result);
      setIssue("");
      setRetry(undefined);
      const said = asked ? "وُجدت العملية مسجّلة. لا تكرّر التسليم أو الدفع" : result.status === "failed" ? "أُحيلت المهمة إلى الإدارة"
        : result.status === "assigned" ? "القطعة مسجلة معك. بقيت الخطوة الثانية" : result.leg === "inspection" ? "القطعة معك للفحص. سلّمها للإدارة"
        : result.leg === "giveback" ? "سُجّلت إعادة القطعة إلى الزبون" : exchangeStage(result) + (cashForTask(result) ? "، وسُجّل المال مرة واحدة" : "");
      say(said, "checkc", result.status === "assigned" ? 152 : 88);
      AccessibilityInfo.announceForAccessibility?.(said);
    } catch (e) {
      // Lost reply: retry only the identical operation with the same id and revision.
      const uncertain = e instanceof NetworkError;
      setRetry(uncertain ? command : undefined);
      setIssue(uncertain ? "انقطع الردّ بعد الإرسال. لا تكرّر التسليم أو الدفع، وتحقّق من النتيجة عند عودة الاتصال." : errorMessage(e));
    } finally {
      setFailing(false);
      busyRef.current = false;
      setBusy(false);
    }
  }
  const number = phone(t.customer_phone || "", "");
  const call = () => void Linking.openURL("tel:" + (number.startsWith("0") ? "" : "+") + number).catch(() => say(`لم تُفتح المكالمة. الرقم ${number}`, "phone", 152));
  const cut = () => say("الخطوة تحتاج اتصالاً. لم يُسجَّل شيء بعد", "info", 152);
  const verb = step === "pickup" ? "تأكيد استلام القطعة" : t.leg === "giveback" ? "تأكيد إعادة القطعة" : t.solution === "refund" ? "تأكيد ردّ المبلغ" : amount ? "تأكيد التسليم والمبلغ" : "تأكيد تسليم البديل";
  // The first step has no money in it. The second is never confirmed on an amount he does not see.
  const blind = step === "complete" && hidden;
  const foot = retry ? <LeafButton testID="exchange-retry" kind="gold" icon="replyWait" label={busy ? "جارٍ التحقق" : "تحقّق من النتيجة"} busy={busy} disabled={readonly} onPress={() => void record(retry.action)} />
    : issue ? <LeafButton testID="exchange-done" icon="refresh" label="عُد وحدّث المهام" onPress={() => close.current?.()} />
    : !active ? <LeafButton testID="exchange-done" kind="second" label="تم" onPress={() => close.current?.()} />
    : (
      <View style={{ gap: 4 }}>
        {step && (blind ? <LeafButton testID="exchange-reveal" kind="second" icon="eye" label="أظهر المبلغ لتؤكده" onPress={() => setReveal(true)} />
          : <HoldToConfirm key={step + t.revision} testID="exchange-confirm" icon="" prefs={twoActs(prefs)} pending={busy} pendingLabel="تُسجَّل الخطوة" disabled={readonly} onWhy={cut} action={verb} label={exchangeDone(t, cash)} onConfirm={() => void record(step)} />)}
        <LeafButton testID="exchange-fail" kind="text" label="تعذّر التنفيذ" disabled={busy} onPress={() => { if (readonly) cut(); else setFailing(true); }} />
      </View>
    );
  return (
    <OverPage testID="exchange-sheet" onLeaf closeRef={close} locked={busy} onLocked={() => say("انتظر حتى يصلك تأكيد المهمة", "replyWait", 152)} onClose={() => onDismiss(changed || !!issue)}>
      <LeafPage ground tone={face.tone} title={face.title} sub={active ? face.sub : `${face.sub}، ${when(t.updated_at)}`} foot={foot} lead={<View testID={changed ? "exchange-receipt" : undefined}>
        <Who no={t.order_no} name={t.customer_name || "زبون"} address={cleanAddress(t.customer_address)} call={active && !!number ? call : undefined} />
        <Sides sides={face.sides} qty={t.qty} label={t.leg === "exchange" ? "خذ من الزبون ثم أعطه" : face.title} />
      </View>}>
        <View style={{ gap: 12 }}>
          {!!issue && <Note alert icon={retry ? "replyWait" : "info"} tone={retry ? "warn" : "bad"} title={retry ? "النتيجة غير مؤكدة" : "لم تُسجَّل الخطوة"}>{issue}</Note>}
          {active && !step && <Note alert icon="info" tone="bad" title="تعليمات المهمة غير مكتملة">راجع الإدارة قبل أن تأخذ أو تعطي شيئاً.</Note>}
          {active && readonly && !issue && <Note icon="info" tone="warn">تراها فقط الآن. تُنفَّذ الخطوات حين يعود الاتصال.</Note>}
          {!!t.task_note && !over && <Note icon="note">{t.task_note}</Note>}
          {!bad && (amount ? <Money amount={amount} hidden={hidden} over={over} now={t.picked} currency={currency} /> : amount === 0 && <L testID="exchange-cash" color={c.muted}>{over ? "لم يكن في هذه المهمة مال." : "لا مال في هذه المهمة. لا تحصّل ولا تدفع شيئاً."}</L>)}
          {!bad && hidden && !blind && <LeafButton kind="text" size="small" icon="eye" label={active ? "أظهر المبلغ قبل التأكيد" : "أظهر المبلغ"} onPress={() => setReveal(true)} style={{ alignSelf: "center" }} />}
          {!bad && t.leg === "exchange" && !!t.fee && (
            <View style={{ flexDirection: "row-reverse", gap: 7, paddingHorizontal: 2 }}>
              <View style={{ paddingTop: 3 }}><LeafIcon name="wallet" size={20} color={c.muted} /></View>
              <L color={c.muted} style={{ flex: 1 }}>أجرتك <L weight={700} color={c.muted}>{reveal ? cash(t.fee) : "••••"}</L>{over ? " خُصمت مما عليك للإدارة، فتبقى معك." : "، منفصلة عن مبلغ الزبون."}</L>
            </View>
          )}
          {bad && t.status === "failed" && <Note icon="msg" tone="warn" title={t.picked ? "القطعة معك. احتفظ بها واتبع تعليمات الإدارة." : undefined}>أُحيلت إلى الإدارة، ولم تُسجَّل حركة نقدية.</Note>}
          {!bad && t.leg === "inspection" && (t.picked
            ? <Note icon="shield" tone="info" title="سلّم القطعة للإدارة للفحص">هي التي تقرر قبول الطلب، ثم تصلك مهمة جديدة إن لزم.</Note>
            : <Note icon="shield" tone="info">بعد أن تستلمها، تسلّمها للإدارة. هي التي تقرر قبول الطلب، فلا تَعِد الزبون بشيء.</Note>)}
          {!bad && t.leg === "exchange" && t.picked && <Note icon="box" tone="info">{over ? "القطعة التي أخذتها محجوزة للإدارة، ولا تدخل المتاح في مخزونك." : "القطعة مسجلة معك، ومحجوزة للإدارة."}</Note>}
          <L size={14} color={c.muted}>{`رقم التبديل ${t.request_no}`}</L>
        </View>
      </LeafPage>
      {failing && <FailWindow held={t.picked} pending={busy} onClose={() => setFailing(false)} onSend={(why) => void record("fail", why)} />}
    </OverPage>
  );
}

/** Whose task it is: the order's number as large as on his bag, and where to go. */
function Who({ no, name, address, call }: { no: number; name: string; address?: string | null; call?: () => void }) {
  const dew = useDew(), { width } = useRoom(), letters = useLetters(), w = Math.min(width, 600), text = String(no), long = text.length > 3;
  const size = long ? Math.min(62, w * (text.length > 4 ? 0.13 : 0.16)) : Math.min(96, w * 0.255), big = letters >= 1.3 && w < 400;
  // The building is what he looks for now; the area he already knows stands quiet under it.
  const [area, ...near] = (address ?? "").split(/\s*،\s*/).filter(Boolean), place = near.length ? near.join("، ") : area;
  return (
    <View accessible={!call} style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: width <= 345 ? 12 : 16, flexWrap: big ? "wrap" : "nowrap" }}>
      <L weight={800} size={size / letters} color="#FFFFFF" numberOfLines={1} style={{ lineHeight: Math.round(size * (long ? 1.18 : 1)), writingDirection: "ltr", letterSpacing: -size * 0.01, fontVariant: ["proportional-nums"] }}>{text}</L>
      <View style={{ flex: 1, minWidth: big ? 190 : 0, paddingTop: long ? 4 : 8 }}>
        <L accessibilityRole="header" size={Math.min(25, (w * 0.084) / letters)} weight={800} color="#FFFFFF">{name}</L>
        {!!place && <L color="#FFFFFF">{place}</L>}
        {!!near.length && <L size={14} color={dew.soft}>{area}</L>}
      </View>
      {!!call && <View style={{ paddingTop: 4 }}><DewButton icon="phone" label={"اتصل بـ " + name} onPress={call} /></View>}
    </View>
  );
}

/** The two hands of the exchange. The ivory one is what he does now; the check says what is done. */
function Sides({ sides, qty, label }: { sides: readonly [ExchangeSide, ExchangeSide]; qty: number; label: string }) {
  const c = useLeaf(), { height } = useRoom(), low = height <= 700;
  return (
    <View accessibilityLabel={label} style={{ flexDirection: "row-reverse", gap: 14, paddingTop: 18 }}>
      {sides.map((side, n) => <Side key={n} side={side} qty={qty} low={low} last={!!n} />)}
      <View pointerEvents="none" style={{ position: "absolute", top: low ? 40 : 56, left: "50%", marginLeft: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", boxShadow: "0px 6px 16px -6px rgba(0,16,6,0.55)" }}>
        <LeafIcon name="leftArrow" size={21} color={c.onIvory} />
      </View>
    </View>
  );
}
function Side({ side, qty, low, last }: { side: ExchangeSide; qty: number; low: boolean; last: boolean }) {
  const c = useLeaf(), dew = useDew(), motion = useMotion(), lit = useAnimatedValue(side.now ? 1 : 0), ink = side.now ? c.onIvory : "#FFFFFF", size = low ? 68 : 92;
  const corners = { borderRadius: 30, ...(last ? { borderBottomRightRadius: 10 } : { borderBottomLeftRadius: 10 }) };
  useEffect(() => {
    if (!motion) { lit.stopAnimation(); lit.setValue(side.now ? 1 : 0); return; }
    return landRun(Animated.timing(lit, { toValue: side.now ? 1 : 0, duration: 240, useNativeDriver: native, isInteraction: false }), () => lit.setValue(side.now ? 1 : 0), 240);
  }, [side.now, motion, lit]);
  const what = side.from ? (side.from === "cash" ? "نقداً من الشركة" : "الإدارة") : (side.name ?? "").replace(/(\d) (?=\S{1,5}$)/, "$1\u00a0") + (qty > 1 ? ` \u200F×${qty}` : "");
  return (
    <View accessible accessibilityLabel={`${side.title}: ${what}`} accessibilityState={{ selected: side.now }} style={{ flex: 1, minWidth: 0 }}>
      <View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }, dew.face, corners]} />
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.ivory, opacity: lit, boxShadow: "0px 16px 28px -16px rgba(0,0,0,0.7)" }, corners]} />
      <View style={{ alignItems: "center", paddingTop: low ? 10 : 14, paddingBottom: 16, paddingHorizontal: 8 }}>
        {side.from ? <View style={{ height: size, justifyContent: "center" }}><LeafIcon name={side.from === "cash" ? "handcash" : "shield"} size={46} color={ink} /></View>
          : <Image source={pictureOf(null, side.name)} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors style={{ width: size, height: size, borderRadius: 26, borderBottomLeftRadius: 9, opacity: side.now || side.done ? 1 : 0.86 }} />}
        <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 10 }}>
          {side.done && <LeafIcon name="check" size={20} color={ink} />}
          <L center size={17} weight={700} color={ink} style={{ flexShrink: 1 }}>{side.title}</L>
        </View>
        <L center size={14} color={ink}>{what}</L>
      </View>
    </View>
  );
}

/** What passes between them in cash. It is quiet until its step comes. */
function Money({ amount, hidden, over, now, currency }: { amount: number; hidden: boolean; over: boolean; now: boolean; currency: string }) {
  const c = useLeaf(), { width } = useRoom(), letters = useLetters(), takes = amount > 0, under = letters >= 1.3 && width < 400;
  const text = takes ? (over ? "حصّلت منه" : now ? "حصّل منه" : "ثم حصّل منه") : over ? "أعطيته نقداً" : now ? "أعطه نقداً" : "ثم أعطه نقداً";
  return (
    <View testID="exchange-cash" style={[{ flexDirection: under ? "column" : "row-reverse", alignItems: under ? "flex-end" : "center", justifyContent: "space-between", gap: under ? 4 : 12, minHeight: 60, paddingVertical: 12, paddingHorizontal: 18, backgroundColor: c.wash }, leaf("body")]}>
      <View style={{ flexShrink: 1 }}>
        <L weight={now ? 700 : 400}>{text}</L>
        {!takes && !over && <L size={13} color={c.muted}>من المبلغ الذي سلّمته لك الشركة فقط</L>}
      </View>
      <Amount quick value={Math.abs(amount)} hidden={hidden} currency={currency} size={now ? 27 : 21} weight={now ? 800 : 700} name={text} />
    </View>
  );
}

/** Why it could not be done: the administration reads it and decides. Nothing is taken or given by this. */
function FailWindow({ held, pending, onClose, onSend }: { held: boolean; pending: boolean; onClose: () => void; onSend: (why: string) => void }) {
  const close = useRef<(() => void) | null>(null), field = useRef<React.ElementRef<typeof TextInput>>(null), [why, setWhy] = useState(""), [missing, setMissing] = useState(false);
  const send = () => { if (why.trim()) onSend(why.trim()); else { setMissing(true); field.current?.focus(); } };
  return (
    <Window testID="exchange-fail-window" title="ما الذي منعك؟" onClose={onClose} closeRef={close} closeDisabled={pending}
      footer={<View style={{ gap: 4 }}><LeafButton testID="exchange-fail-go" label={pending ? "تُحال إلى الإدارة" : "أحلها إلى الإدارة"} busy={pending} soft={!why.trim()} onPress={send} /><LeafButton kind="text" label="ارجع إلى المهمة" disabled={pending} onPress={() => close.current?.()} /></View>}>
      <View style={{ gap: 14 }}>
        <Note icon="info">{held ? "القطعة معك. احتفظ بها واتبع تعليمات الإدارة." : "لم تستلم شيئاً بعد. إن استلمت القطعة فسجّل استلامها أولاً."}</Note>
        <Field ref={field} testID="exchange-failure-reason" label="السبب" placeholder="مثلاً: الصنف لا يطابق المهمة" value={why} multiline maxLength={500} editable={!pending} onChangeText={(text) => { setWhy(text); setMissing(false); }} error={missing ? "اكتب السبب" : undefined} />
      </View>
    </Window>
  );
}
