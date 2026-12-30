// «الطلبات المؤثرة»: the orders that move his ratio, in the approved design. What needs him first, the longest late above, each with its next step
// under his thumb; what waits for the administration after it; and the orders of each count. One that counts against him may be asked about, once.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ScrollView, View } from "react-native";
import * as Haptics from "expo-haptics";
import { randomUUID } from "expo-crypto";
import { Chip, Field, L, LeafButton, Note, OrderRow, PageScroll, PaperPage, RoundButton, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { statuses, cashDue, money } from "../domain/model";
import type { Order } from "../domain/types";
import { nameParts, placeOf } from "../domain/pocket";
import { classLabel, itemActions, lastResult, type IncentiveAction, type IncentiveItem, type IncentivePage, type OrdersGroup } from "../domain/incentives";
import { lateFor } from "../domain/incentive-track";
import { keepNumbers } from "../domain/money-view";
import { Failure, LinesLoading, MoneyWindow, RunButton, moment } from "./MoneyKit";
import { ChipLine } from "./Period";
import { Empty } from "./primitives";
import type { GroupCounts } from "./Incentives";

const message = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)) || "تعذّر الاتصال بالخادم";
const groups: { key: OrdersGroup; label: string }[] = [
  { key: "affecting", label: "المؤثرة" }, { key: "late", label: "متأخرة" }, { key: "cancel_counted", label: "إلغاءات" }, { key: "delivered", label: "مسلّمة" }, { key: "on_time", label: "في موعدها" }, { key: "excluded", label: "مستبعدة" },
];
/** Where he was in each list, so an action, an order or a window brings him back to the same line. */
const listMemory = new Map<string, number>();
const statusWords = statuses as unknown as Record<string, { label: string }>;
const looks: Partial<Record<IncentiveItem["class"], string>> = { delivered: "checkc", on_time: "clock", excluded: "checkc", needs_review: "hourglass" };

export function AffectingOrders({ cycle, span, open, initial, counts, orders, hidden, currency, readonly, onAction, onNotice, refreshKey }: {
  cycle: string; span: string; open: boolean; initial: OrdersGroup; /** The counts of the page he came from. */ counts?: GroupCounts; /** The orders on the phone: their names and places stand on the lines. */ orders: Order[]; hidden: boolean; currency: string; readonly: boolean;
  onAction: (kind: IncentiveAction, id: string) => void; onNotice?: (text: string, error?: boolean) => void; refreshKey?: number;
}) {
  const [group, setGroup] = useState<OrdersGroup>(initial), [page, setPage] = useState<IncentivePage | null | undefined>(undefined), [error, setError] = useState(""), [pulling, setPulling] = useState(false), [now, setNow] = useState(() => Date.now());
  const [more, setMore] = useState<IncentiveItem | null>(null), [asking, setAsking] = useState<IncentiveItem | null>(null), [drafts] = useState(() => new Map<string, string>());
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null), restored = useRef(false), mounted = useRef(true), memoryKey = cycle + ":" + group;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const load = useCallback(async (next = false) => {
    try {
      const got = await api.incentiveOrders(cycle, group, next && page ? page.items.length : 0, 50);
      if (!mounted.current) return;
      setPage(next && page && got ? { ...got, items: [...page.items, ...got.items] } : got); setError(""); setNow(Date.now());
    } catch (e) { if (mounted.current) setError(message(e)); }
  }, [cycle, group, page]);
  // Another group starts from its own remembered place; a refresh after an action keeps the place he is at.
  const choose = (next: OrdersGroup) => { if (next === group) return; restored.current = false; setPage(undefined); setError(""); setGroup(next); };
  useEffect(() => { if (page === undefined) queueMicrotask(() => void load()); }, [page, group]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (refreshKey) queueMicrotask(() => void load()); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!page || restored.current) return;
    restored.current = true;
    const y = listMemory.get(memoryKey);
    if (y) requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
  }, [page, memoryKey]);

  const items = page?.items ?? [], known = new Map(orders.map((o) => [o.id, o])), names = orders.map((o) => o.customer_name);
  const run = (kind: IncentiveAction, item: IncentiveItem) => { setMore(null); onAction(kind, item.order_id); };
  const ask = (item: IncentiveItem) => { setMore(null); setAsking(item); };
  const props = { open, readonly, now, known, names, currency, hidden, onRun: run, onMore: setMore };
  const act = items.filter((i) => i.section === "act"), today = items.filter((i) => i.section === "today"), waiting = items.filter((i) => i.section === "waiting"), rest = items.filter((i) => !i.section);
  const whole = !!page && page.total <= items.length;
  return (
    <View style={{ flex: 1 }} testID="incentive-orders-screen">
      <PaperPage title="الطلبات المؤثرة" titleTestID="page-title" sub={open ? "طلبات الشحن خارج الحساب" : `${span}، دورة منتهية`} refresh={{ refreshing: pulling, onRefresh: () => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); } }}
        strip={
          <ChipLine label="مجموعات الطلبات" role="radiogroup">
            {groups.map((g) => <Chip key={g.key} testID={"incentive-group-" + g.key} role="radio" label={g.label} count={g.key === group && page ? page.total : counts?.[g.key]} on={g.key === group} onPress={() => choose(g.key)} />)}
          </ChipLine>
        }>
        <PageScroll ref={scroll} gap={0} scrollEventThrottle={64} onScroll={(e) => { listMemory.set(memoryKey, e.nativeEvent.contentOffset.y); }}>
          {!!error && !!page && <View style={{ marginBottom: 12 }}><Failure testID="incentive-orders-stale" title="تعذّر التحديث" onRetry={() => load()}>{error}</Failure></View>}
          {page === undefined ? (error ? <Failure testID="incentive-orders-error" title="تعذّر جلب الطلبات" onRetry={() => load()}>{error}</Failure> : <LinesLoading label="جارٍ جلب الطلبات" count={5} />)
            : page === null ? <Empty icon="unavailable" title="القائمة غير متاحة بعد" detail="حدّث التطبيق أو تواصل مع الإدارة." />
            : !items.length ? <Empty testID="incentive-orders-empty" icon="checkc" title={group === "affecting" || group === "late" ? "لا طلب يحتاج متابعتك الآن" : "لا طلبات في هذه المجموعة"} detail="تتغيّر القائمة مع كل تسليم ومتابعة." />
            : <>
              {!!act.length && <><Section title="تحتاج إجراءك" end="الأقدم أولاً" first />{act.map((i) => <Affecting key={i.order_id} item={i} {...props} />)}</>}
              {!!today.length && <><Section title="تستحق اليوم" end="مواعيد ومتابعات" first={!act.length} />{today.map((i) => <Affecting key={i.order_id} item={i} {...props} />)}</>}
              {!!waiting.length && <><Section title="عند الإدارة" end="لا شيء عليك الآن" first={!act.length && !today.length} />{waiting.map((i) => <Affecting key={i.order_id} item={i} {...props} />)}</>}
              {!!rest.length && <Rows>{rest.map((i) => <Counted key={i.order_id} item={i} open={open} known={known} onPress={() => (itemActions(i, open).includes("objection") || i.objection ? setMore(i) : run("details", i))} />)}</Rows>}
            </>}
          {!!page && !whole && <RunButton testID="incentive-orders-more" kind="text" label="اعرض المزيد" onPress={() => load(true)} />}
        </PageScroll>
      </PaperPage>
      {!!more && <OrderChoices item={more} open={open} readonly={readonly} known={known} onRun={run} onAsk={ask} onClose={() => setMore(null)} />}
      {!!asking && <ReviewWindow cycle={cycle} item={asking} drafts={drafts} onClose={() => setAsking(null)} onDone={(text) => { setAsking(null); onNotice?.(text); void load(); }} />}
    </View>
  );
}

type Shared = { open: boolean; readonly: boolean; now: number; known: Map<string, Order>; names: string[]; currency: string; hidden: boolean; onRun: (kind: IncentiveAction, item: IncentiveItem) => void; onMore: (item: IncentiveItem) => void };
/** One he can still work: who, where, how late, and the next step under it. */
function Affecting({ item, open, readonly, now, known, names, currency, hidden, onRun, onMore }: Shared & { item: IncentiveItem }) {
  const order = known.get(item.order_id), actions = itemActions(item, open), late = item.class === "late" ? lateFor(item.due_at, now) : null, last = lastResult(item, statusWords), waits = item.section === "waiting", due = order ? cashDue(order) : 0;
  const name = order?.customer_name ?? (item.area ? "طلب في " + item.area : "الطلب " + item.order_no), place = order ? placeOf(order, item.area) : item.area && order ? item.area : "", can = !readonly;
  const lines = [
    item.objection === "open" ? { key: "ask", icon: "hourglass", text: "طلبت مراجعته، ويبقى محتسباً حتى القرار", tone: "info" as const } : null,
    waits ? { key: "wait", icon: "shield", text: item.reason || "ينتظر قرار الإدارة", tone: "warn" as const } : late ? { key: "late", icon: "clock", text: late, tone: "warn" as const } : item.due_at ? { key: "due", icon: "calendar", text: `موعده ${moment(item.due_at)}`, tone: "quiet" as const } : null,
    !waits && !late && item.reason ? { key: "why", icon: "info", text: item.reason, tone: "quiet" as const } : null,
    last ? { key: "last", icon: "note", text: `آخر نتيجة: ${last.replace(" · ", "، ")}${item.last_at ? "، " + moment(item.last_at) : ""}`, tone: "quiet" as const } : null,
  ].filter((x) => x !== null);
  return (
    <View testID={"incentive-item-" + item.order_no} style={{ paddingBottom: actions.length > 2 ? 10 : 0 }}>
      <OrderRow no={item.order_no} name={order ? nameParts(name, names) : name} place={keepNumbers(place) || undefined} amount={order && due > 0 && !waits ? (hidden ? "••••" : money(due, "").trim()) : undefined} lines={lines} label={[`الطلب ${item.order_no}`, name, place, ...lines.map((x) => x.text)].filter(Boolean).join("، ")} onPress={() => onRun("details", item)}
        tools={waits && actions.includes("call") ? <RoundButton testID={"incentive-call-" + item.order_no} icon="phone" label={`اتصل بخصوص الطلب ${item.order_no}`} disabled={!can} onPress={() => onRun("call", item)} /> : undefined} />
      {actions.length > 2 && (
        <View style={{ flexDirection: "row-reverse", gap: 10, marginTop: 4 }}>
          <LeafButton testID={"incentive-call-" + item.order_no} kind="second" size="small" icon="phone" label="اتصل الآن" name={`اتصل الآن بزبون الطلب ${item.order_no}`} disabled={!can} onPress={() => onRun("call", item)} style={{ flex: 1 }} />
          <RoundButton box testID={"incentive-whatsapp-" + item.order_no} icon="wa" label={`راسل زبون الطلب ${item.order_no} على واتساب`} disabled={!can} onPress={() => onRun("whatsapp", item)} />
          <RoundButton box testID={"incentive-more-" + item.order_no} icon="more" label={`خيارات أخرى للطلب ${item.order_no}`} onPress={() => onMore(item)} />
        </View>
      )}
    </View>
  );
}
/** One that is settled for this cycle: why it stands where it stands. */
function Counted({ item, open, known, onPress }: { item: IncentiveItem; open: boolean; known: Map<string, Order>; onPress: () => void }) {
  const c = useLeaf(), order = known.get(item.order_id), at = item.ref_at || item.last_at || item.due_at, against = item.class === "cancel_counted" || item.class === "late", title = [`الطلب ${item.order_no}`, order?.customer_name || item.area].filter(Boolean).join("، ");
  const note = [item.reason || classLabel(item.class), at && moment(at)].filter(Boolean).join("، ") + (item.objection === "open" ? ". طلبت مراجعته" : item.objection === "decided" ? ". ردّت الإدارة" : "");
  return <Row testID={"incentive-item-" + item.order_no} icon={item.class === "late" ? "clock" : looks[item.class] ?? "xc"} tone={item.class === "late" ? "warn" : undefined} title={title} note={note} noteColor={item.objection === "open" ? c.info : undefined} numberOfLines={2} label={`${title}، ${note}${against && !item.objection && !open ? ". تستطيع طلب مراجعته" : ""}`} onPress={onPress} />;
}

/** What else he may do with one order. */
function OrderChoices({ item, open, readonly, known, onRun, onAsk, onClose }: { item: IncentiveItem; open: boolean; readonly: boolean; known: Map<string, Order>; onRun: Shared["onRun"]; onAsk: (item: IncentiveItem) => void; onClose: () => void }) {
  const actions = itemActions(item, open), settled = !item.section, name = known.get(item.order_id)?.customer_name, no = item.order_no, at = item.ref_at || item.due_at;
  const row = (kind: IncentiveAction | "objection", icon: string, title: string, note: string) => (actions as string[]).includes(kind) && (
    <Row key={kind} testID={`incentive-${kind}-${no}`} icon={icon} title={title} note={note} label={`${title}، الطلب ${no}`} disabled={readonly && kind !== "details"} onPress={() => (kind === "objection" ? onAsk(item) : onRun(kind, item))} />
  );
  return (
    <MoneyWindow testID="incentive-choices" title={`الطلب ${no}`} detail={[name, item.area].filter(Boolean).join("، ")} onClose={onClose}>
      <View style={{ gap: 12 }}>
        {settled && <Note icon={item.class === "excluded" ? "checkc" : "xc"} title={item.class === "cancel_counted" ? "إلغاء محتسب عليك" : item.class === "late" ? "متأخر محتسب عليك" : classLabel(item.class)}>{[item.reason, at && moment(at)].filter(Boolean).join("، ")}</Note>}
        {item.objection === "open" && <Note icon="hourglass" tone="info" title="طلبت مراجعته">يبقى محتسباً حتى قرار الإدارة.</Note>}
        <Rows>
          {row("remind", "clock", "ذكّرني أتصل", "تنبيه في الوقت الذي تختاره")}
          {row("postpone", "calendar", "أجّل", "بموعد متفق عليه مع الزبون")}
          {row("decision", "shield", "بحاجة قرار من الإدارة", "يخرج من حسابك حتى تقرر")}
          {row("objection", "flag", "اطلب مراجعة احتسابه", "إن كان محتسباً عليك خطأً")}
          {row("details", "external", "افتح الطلب", "تفاصيله وسجله")}
        </Rows>
      </View>
    </MoneyWindow>
  );
}

function ReviewWindow({ cycle, item, drafts, onClose, onDone }: { cycle: string; item: IncentiveItem; /** What he wrote stays if he closes. */ drafts: Map<string, string>; onClose: () => void; onDone: (text: string) => void }) {
  const c = useLeaf(), [note, setNote] = useState(() => drafts.get(item.order_id) ?? ""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [asked, setAsked] = useState(false), request = useRef(randomUUID());
  const short = note.trim().length < 3;
  const send = async () => {
    if (short) { setAsked(true); return; }
    setBusy(true); setProblem("");
    try {
      await api.incentiveObjection(cycle, item.order_id, note, request.current);
      drafts.delete(item.order_id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      AccessibilityInfo.announceForAccessibility?.("أُرسل طلب المراجعة");
      onDone(`أُرسل طلب مراجعة الطلب ${item.order_no}. يبقى محتسباً حتى قرار الإدارة`);
    } catch (e) { setProblem(message(e)); setBusy(false); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); }
  };
  return (
    <MoneyWindow testID="incentive-objection-sheet" title={`راجعوا احتساب الطلب ${item.order_no}`} onClose={onClose} closeDisabled={busy}
      footer={<LeafButton testID="incentive-objection-send" icon="msg" label={busy ? "يُرسل طلبك…" : "أرسل طلب المراجعة"} busy={busy} soft={short} onPress={() => void send()} />}>
      <View style={{ gap: 12 }}>
        <L>يبقى محتسباً كما هو حتى تقرر الإدارة.</L>
        {!!item.reason && <L size={14} color={c.muted}>{`${classLabel(item.class)}: ${item.reason}`}</L>}
        <Field testID="incentive-objection-note" label="لماذا لا يُحتسب عليك؟" name="سبب طلب المراجعة" multiline value={note} maxLength={500} editable={!busy} placeholder="مثلاً: ألغى الزبون الطلب بنفسه واتصلت بالإدارة" onChangeText={(text) => { setNote(text); drafts.set(item.order_id, text); setProblem(""); }} error={asked && short ? "اكتب السبب، ثلاثة أحرف على الأقل" : undefined} />
        {!!problem && <Note testID="incentive-objection-error" icon="unavailable" tone="bad" alert title="لم يُرسل طلبك">{problem}</Note>}
      </View>
    </MoneyWindow>
  );
}
