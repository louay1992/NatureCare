// The supervisor's three lists: «الرئيسية» (figures, inbox, deputy), «الطلبات» (her team's orders and her own sales)
// and «فريقي» (her marketers). Each keeps its filter and scroll while she opens a record and comes back (the tabs stay
// mounted in SupervisorApp).
import React, { useEffect, useRef, useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { AlarmClock, BellRing, Crown, Megaphone, Search, Send, UserPlus } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { MetricTile, RefreshControl, Segmented, StatePanel } from "@naturecare/ui";
import { WebRefreshBar } from "../storefront/WebRefresh";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { space, radius } from "../../design/tokens";
import { formatDate } from "../../design/format";
import {
  supervisor, readFigures, inboxOwner, inboxTitle, waited, memberFilters, orderStates, dayTime,
  type InboxItem, type MemberFilter, type OrderState, type SupervisorTeam, type TeamOrder, type MySale,
} from "./data";
import { useLoad } from "./useLoad";
import { escalationArrived, escalationAttempt, escalationForm, escalationNoteProblem, escalationRef, escalationReplied, escalationView, ESCALATION_NOTE_MAX, type EscalationForm } from "./escalation";
import {
  followUpChoices, followUpNext, followUpSaved, followUpView, followUpsToday, inboxResultBelow, inboxResultUnder, reminderView,
  type FollowChoice, type FollowLast, type InboxResult,
} from "./reminders";
import { capacityView, mergeRows, nextOffset, pageStillCurrent, revalidated, revalidateOffsets, totalsRead } from "./lists";
import { PAGE } from "./client";
import { ListCard, Line, Loading, Problem, StaleProblem, StatusPill, message, money } from "./parts";

export type Period = 7 | 30 | 90;
const periods: { key: "7" | "30" | "90"; label: string }[] = [{ key: "7", label: "7 أيام" }, { key: "30", label: "30 يوماً" }, { key: "90", label: "90 يوماً" }];

export function HomeTab({ team, period, setPeriod, hidden, openOrders, openTeam, openMember, openEarnings, openStatement, refreshKey, active = true }: {
  active?: boolean; team: SupervisorTeam; period: Period; setPeriod: (p: Period) => void; hidden: boolean;
  /** «أرباحي من الفريق» and «كشفي», full screen over the tabs. */
  openEarnings: () => void; openStatement: () => void;
  openOrders: (state: OrderState, since?: string) => void; openTeam: (filter: MemberFilter) => void; openMember: (id: string) => void; refreshKey: number;
}) {
  const palette = usePalette();
  const home = useLoad(() => supervisor.home(team.id, period), `${team.id}:${period}`, refreshKey, active);
  const f = home.data ? readFigures(home.data.figures) : null;
  const inbox = home.data?.inbox ?? [];
  const deputy = home.data?.deputy;
  // «تصعيد»: one item at a time; the key is kept while she retries the same note, so a lost reply never sends two, and an
  // edited note is a new request the server answers with the note that did arrive (NC355-76). The form carries its team,
  // note and refusal, and a reply only ever closes or marks the form it was sent from (NC355-81).
  const notify = useNotify();
  const [escalating, setEscalating] = useState<EscalationForm | null>(null);
  const [escBusy, setEscBusy] = useState<{ team: string; ref: string } | null>(null);
  // The result of an action shows under the card it was taken on, so a long list never hides it (NC355-47); when the
  // item has left the list (its cause ended) it shows below the list. It belongs to the team it was taken on, whose id is
  // read when the action starts, so a reply that comes back after she switched teams never shows on another (NC355-81).
  const [result, setResult] = useState<InboxResult | null>(null);
  const escalate = async (item: InboxItem, ref: string) => {
    const form = escalating;
    if (!form || form.ref !== ref || escBusy || (item.kind !== "pricing" && item.kind !== "late_order")) return;
    const problem = escalationNoteProblem(form.note);
    if (problem) { setEscalating({ ...form, error: problem }); return; }
    const attempt = escalationAttempt(form.attempt, form.note, randomUUID), on = form.team;
    setEscalating({ ...form, attempt, error: "" }); setEscBusy({ team: on, ref });
    try {
      await supervisor.escalate(attempt.key, on, item.kind, ref, attempt.note);
      notify(true); setEscalating((cur) => escalationReplied(cur, on, ref, "closed"));
      setResult({ team: on, ref, tone: "success", message: "وصل تصعيدكِ إلى الإدارة، ويصلكِ ردّها على البند نفسه." });
      home.reload();
    } catch (problem) {
      notify(false);
      const text = message(problem);
      // An escalation of the item already waits for the administration: the card shows it with its note once refreshed.
      if (escalationArrived(text)) { setEscalating((cur) => escalationReplied(cur, on, ref, "closed")); setResult({ team: on, ref, tone: "warning", message: text }); home.reload(); }
      else setEscalating((cur) => escalationReplied(cur, on, ref, { error: text }));
    }
    finally { setEscBusy(null); }
  };
  // «تذكير المسوّقة» and «ذكّريني» (20261214002100): one action at a time; a reminder keeps its key until it goes
  // through, so a lost reply never reminds her twice. Each follow-up choice keeps its own key and time while she
  // retries it in a row, and the line she reads is the time the server saved (NC355-78).
  const remindKeys = useRef<Record<string, string>>({});
  const [acting, setActing] = useState<string | null>(null);
  const [following, setFollowing] = useState<{ ref: string; last: FollowLast | null } | null>(null);
  const run = async <T,>(ref: string, busy: string, call: (on: string) => Promise<T>, done: (value: T) => string) => {
    if (acting) return false;
    const on = team.id;
    setActing(busy); setResult(null);
    try { const value = await call(on); notify(true); setResult({ team: on, ref, tone: "success", message: done(value) }); home.reload(); return true; }
    catch (problem) { notify(false); setResult({ team: on, ref, tone: "danger", message: message(problem) }); return false; }
    finally { setActing(null); }
  };
  const remind = async (item: InboxItem, ref: string) => {
    if (item.kind !== "pricing" && item.kind !== "late_order") return;
    const key = remindKeys.current[ref] ?? (remindKeys.current[ref] = randomUUID());
    if (await run(ref, `remind:${ref}`, (on) => supervisor.remind(key, on, item.kind, ref), () => `وصل تذكيركِ إلى ${item.name}.`)) delete remindKeys.current[ref];
  };
  const follow = async (item: InboxItem, ref: string, choice: FollowChoice) => {
    if (!following || acting || (item.kind !== "pricing" && item.kind !== "late_order")) return;
    const next = followUpNext(following.last, choice, randomUUID), { attempt } = next;
    setFollowing({ ref, last: next });
    if (await run(ref, `follow:${ref}`, (on) => supervisor.followUp(attempt.key, on, item.kind, ref, attempt.at), followUpSaved)) setFollowing(null);
  };
  const unfollow = async (id: string, ref: string) => {
    if (await run(ref, `follow:${ref}`, () => supervisor.followUpCancel(id), () => "ألغيتِ موعد المتابعة.")) setFollowing(null);
  };
  // The clock moves each minute, so «تذكير المسوّقة» comes back two hours on and a follow-up turns due on screen.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = followUpsToday(inbox, now);
  const below = inboxResultBelow(result, team.id, inbox.map(escalationRef).filter((r): r is string => !!r));
  const act = (item: InboxItem) => {
    if (item.kind === "join_request") openMember(item.member_id);
    else if (item.kind === "deputy_waiting") openMember(item.term.member_id);
    else if (item.kind === "late_order" || item.kind === "pricing") openOrders("open");
  };
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 }}
      refreshControl={<RefreshControl refreshing={home.loading && !!home.data} onRefresh={home.reload} />}>
      <WebRefreshBar refreshing={home.loading && !!home.data} onRefresh={home.reload} />
      <Segmented label="الفترة" testID="supervisor-period" value={String(period) as "7" | "30" | "90"} options={periods}
        onChange={(k) => setPeriod(Number(k) as Period)} />
      {home.error && !home.data ? <Problem message={home.error} retry={home.reload} /> : !f ? <Loading label="جارٍ تحميل أرقام الفريق" count={3} /> : (
        <>
          <View style={{ gap: space.sm }} testID="supervisor-figures">
            <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
              <MetricTile index={0} label="طلبات الفريق" value={String(f.created_count)} note={money(f.created_value)} hidden={false}
                onPress={() => openOrders("all", home.data?.since)} hint="تفتح طلبات الفريق" testID="figure-created" />
              <MetricTile index={1} label="المسلّمة" value={String(f.delivered_count)} note={money(f.delivered_value)} tone="done"
                onPress={() => openOrders("delivered", home.data?.since)} hint="تفتح الطلبات المسلّمة" testID="figure-delivered" />
            </View>
            <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
              <MetricTile index={2} label="مفتوحة الآن" value={String(f.open_count)} note={`متوقَّع لكِ ${hidden ? "••••" : money(f.expected)}`}
                tone={f.open_count ? "attention" : undefined} onPress={() => openOrders("open", home.data?.since)} hint="تفتح الطلبات المفتوحة" testID="figure-open" />
              <MetricTile index={3} label="حصتي من الإشراف" value={money(f.my_share)} hidden={hidden} tone="done"
                note={f.returned ? `بعد مرتجع ${money(f.returned)}` : "صافية بعد حصة النائبة"}
                onPress={openEarnings} hint="تفتح أرباحي من الفريق حسب المسوّقة والطلب" testID="figure-share" />
            </View>
            {(f.deputy_share > 0 || f.deputy_expected > 0 || f.held > 0) && (
              <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
                {(f.deputy_share > 0 || f.deputy_expected > 0) && (
                  <MetricTile index={4} label="حصة نائبة الفريق" value={money(f.deputy_share)} hidden={hidden}
                    note={f.deputy_expected > 0 ? `ومتوقَّع لها ${hidden ? "••••" : money(f.deputy_expected)}` : "من إشرافكِ، بنسبتها"}
                    onPress={openEarnings} hint="تفتح أرباحي من الفريق" testID="figure-deputy" />
                )}
                {f.held > 0 && (
                  <MetricTile index={5} label="محجوز من رصيدي" value={money(f.held)} hidden={hidden} tone="attention"
                    note="قسائم وتحدّيات ومشتريات لم تكتمل" onPress={openStatement} hint="يفتح كشفي" testID="figure-held" />
                )}
              </View>
            )}
          </View>

          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <BellRing size={20} color={palette.brand} aria-hidden />
              <Txt kind="heading" accessibilityRole="header">ما ينتظر</Txt>
              {inbox.length > 0 && <Txt kind="small" tone="soft">{`(${inbox.length})`}</Txt>}
              {today > 0 && <Txt kind="small" tone="gold" testID="inbox-today">{`تابعي اليوم: ${today}`}</Txt>}
            </View>
            {inbox.length === 0 ? (
              <StatePanel title="لا شيء ينتظر الآن" body="طلبات الانضمام والطلبات المتأخرة وتعديلات الأسعار تظهر هنا أولاً بأول." testID="inbox-empty" />
            ) : inbox.map((item, i) => {
              // Not her decision: no decision button, «بانتظار [صاحبة القرار]» and «تصعيد» (decision 25).
              const view = escalationView(item), ref = escalationRef(item), open = !!ref && escalating?.ref === ref && escalating.team === team.id;
              const rv = reminderView(item, now), fv = followUpView(item, now), picking = !!ref && following?.ref === ref;
              const shown = ref ? inboxResultUnder(result, team.id, ref) : null;
              const sendingHere = !!ref && escBusy?.team === team.id && escBusy.ref === ref;
              return (
                <View key={item.kind + i} style={{ gap: space.xs }}>
                  <ListCard testID={`inbox-${item.kind}`} label={inboxTitle(item)}
                    onPress={item.owner === "supervisor" || item.kind === "late_order" || item.kind === "pricing" ? () => act(item) : undefined}>
                    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: space.sm }}>
                      <Txt kind="body" style={{ flex: 1 }} numberOfLines={2}>{inboxTitle(item)}</Txt>
                      <View style={{ paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, alignSelf: "flex-start",
                        backgroundColor: item.owner === "supervisor" ? palette.goldSoft : palette.surfaceAlt }}>
                        <Txt kind="caption" style={{ color: item.owner === "supervisor" ? palette.goldInk : palette.inkSoft }}>{view?.waitsFor ?? inboxOwner[item.owner]}</Txt>
                      </View>
                    </View>
                    <Txt kind="caption" tone={item.age_hours >= 48 ? "danger" : "faint"}>{waited(item.age_hours)}</Txt>
                    {!!rv?.line && <Txt kind="small" tone="soft" testID="inbox-reminded">{rv.line}</Txt>}
                    {!!fv?.line && <Txt kind="small" tone={fv.state === "due" ? "gold" : "soft"} testID={`inbox-follow-${fv.state}`}>{fv.line}</Txt>}
                    {!!view?.line && <Txt kind="small" tone={view.state === "answered" ? "success" : "warning"} testID={`inbox-escalation-${view.state}`}>{view.line}</Txt>}
                  </ListCard>
                  {ref && rv && !open && !picking && (
                    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.xs }}>
                      <Button small variant="ghost" icon={Send} title="تذكير المسوّقة" loading={acting === `remind:${ref}`}
                        disabled={!rv.canRemind || (!!acting && acting !== `remind:${ref}`)}
                        hint={rv.canRemind ? `إشعار إلى المسوّقة عن ${inboxTitle(item)}` : "مرة كل ساعتين للبند نفسه"}
                        testID={`inbox-remind-${item.kind}`} onPress={() => void remind(item, ref)} />
                      <Button small variant="ghost" icon={AlarmClock} title={fv?.state === "none" ? "ذكّريني" : "موعد آخر"}
                        hint={`موعد تتابعين فيه ${inboxTitle(item)}`} testID={`inbox-follow-${item.kind}`} disabled={!!acting}
                        onPress={() => { setFollowing({ ref, last: null }); setEscalating(null); setResult(null); }} />
                      {view?.canEscalate && (
                        <Button small variant="ghost" icon={Megaphone} title={view.state === "answered" ? "تصعيد مجدداً" : "تصعيد للإدارة"}
                          hint={`ملاحظة للإدارة عن ${inboxTitle(item)}`} testID={`inbox-escalate-${item.kind}`} disabled={!!acting}
                          onPress={() => { setEscalating(escalationForm(team.id, ref)); setFollowing(null); setResult(null); }} />
                      )}
                    </View>
                  )}
                  {!!shown && <Banner tone={shown.tone} message={shown.message} />}
                  {picking && ref && fv && (
                    <ListCard testID="inbox-follow-form">
                      <Txt kind="body" style={{ fontWeight: "700" }}>متى أذكّركِ بمتابعته؟</Txt>
                      <Txt kind="small" tone="soft">يصلكِ إشعار في «إشعاراتي» في الموعد، ويُلغى وحده إذا لم يعد البند ينتظر. لا يصل شيء إلى المسوّقة.</Txt>
                      <View style={{ flexDirection: "row-reverse", gap: space.xs }}>
                        {followUpChoices(now).map((c) => (
                          <Chip key={c.key} grow title={c.label} active={false} disabled={!!acting} testID={`inbox-follow-${c.key}`}
                            onPress={() => void follow(item, ref, c)} />
                        ))}
                      </View>
                      {!!fv.id && <Button variant="ghost" title="إلغاء موعد المتابعة" disabled={!!acting} testID="inbox-follow-clear"
                        onPress={() => void unfollow(fv.id as string, ref)} />}
                      <Button variant="ghost" title="تراجع" disabled={!!acting} testID="inbox-follow-close" onPress={() => setFollowing(null)} />
                    </ListCard>
                  )}
                  {open && ref && escalating && (
                    <ListCard testID="inbox-escalate-form">
                      <Txt kind="body" style={{ fontWeight: "700" }}>تصعيد إلى الإدارة</Txt>
                      <Txt kind="small" tone="soft">{`تصل ملاحظتكِ إلى الإدارة في «يحتاج تدخلك». لا تنقل القرار: يبقى البند ${view?.waitsFor ?? ""}، ويصلكِ ردّ الإدارة هنا.`}</Txt>
                      <Field label="ملاحظتكِ للإدارة" value={escalating.note} testID="inbox-escalate-note"
                        onChangeText={(t) => setEscalating((cur) => cur && { ...cur, note: t, error: "" })}
                        multiline maxLength={ESCALATION_NOTE_MAX} editable={!sendingHere} error={escalating.error || undefined}
                        hint={`${escalating.note.length} / ${ESCALATION_NOTE_MAX}`} />
                      <Button title="إرسال التصعيد" icon={Megaphone} loading={sendingHere}
                        disabled={!!escalationNoteProblem(escalating.note) || (!!escBusy && !sendingHere)} testID="inbox-escalate-send"
                        onPress={() => void escalate(item, ref)} />
                      <Button variant="ghost" title="تراجع" disabled={sendingHere} testID="inbox-escalate-cancel" onPress={() => setEscalating(null)} />
                    </ListCard>
                  )}
                </View>
              );
            })}
            {!!below && <Banner tone={below.tone} message={below.message} />}
          </View>

          <ListCard testID="deputy-card" label="نائبة الفريق" onPress={() => openTeam("all")}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <Crown size={20} color={palette.goldInk} aria-hidden />
              <Txt kind="body" style={{ fontWeight: "700" }}>نائبة الفريق</Txt>
            </View>
            {deputy?.current ? <Txt kind="small">{`${deputy.current.name} — ${deputy.current.rate}% من حصتكِ في الإشراف`}</Txt>
              : <Txt kind="small" tone="soft">لا نائبة الآن. يمكنكِ ترقية مسوّقة مفعّلة من ملفها في «فريقي».</Txt>}
            {deputy?.pending && <Txt kind="caption" tone="warning">{`تغيير ينتظر السريان ${dayTime(deputy.pending.effective_at)}: ${deputy.pending.name} بنسبة ${deputy.pending.rate}%`}</Txt>}
          </ListCard>
        </>
      )}
    </ScrollView>
  );
}

/** What each state of the team list holds, by the rule of the home figure that opens it (NC355-07). */
const stateRule: Record<OrderState, (days: number) => string> = {
  all: (d) => `أُنشئت في آخر ${d} يوماً، دون الملغاة`,
  delivered: (d) => `سُلّمت في آخر ${d} يوماً، مهما كان تاريخ إنشائها`,
  open: () => "مفتوحة الآن، مهما كان تاريخ إنشائها",
  cancelled: (d) => `ملغاة أو مرتجعة، أُنشئت في آخر ${d} يوماً`,
};
type OrdersData = { since?: string; rows: (TeamOrder | MySale)[] };

/** `since`: the cutoff of the home figure that opened the list, so the list holds exactly what the figure counted. */
export function OrdersTab({ team, state, setState, view, setView, hidden, refreshKey, period, since, active = true }: {
  active?: boolean;
  team: SupervisorTeam; state: OrderState; setState: (s: OrderState) => void; view: "team" | "mine"; setView: (v: "team" | "mine") => void; hidden: boolean;
  refreshKey: number; period: Period; since?: string;
}) {
  const orders = useLoad<OrdersData>(() => view === "team"
    ? supervisor.orders(team.id, state, period, since).then((p) => ({ since: p.since, rows: p.rows }))
    : supervisor.mySales().then((rows) => ({ rows })),
  `${view}:${view === "team" ? `${team.id}:${state}:${period}:${since ?? ""}` : ""}`, refreshKey, active);
  // Paging belongs to the read on screen: its end and its next page are those of `orders.wanted` only (NC355-08).
  const [paging, setPaging] = useState<{ read: string; busy?: boolean; end?: boolean }>();
  const rows = orders.data?.rows ?? [];
  // Pages extend the list on screen (`page`): not `wanted` after a failed refresh (NC355-31), and a new list each time the
  // read answers again, as on coming back to a team or view already paged (NC355-36).
  const here = paging?.read === orders.page ? paging : undefined;
  const loadMore = () => {
    if (here?.busy || here?.end || rows.length < PAGE || orders.loading || !orders.data || !orders.page) return;
    const read = orders.page;
    const last = rows[rows.length - 1];
    setPaging({ read, busy: true });
    const next: Promise<(TeamOrder | MySale)[]> = view === "team"
      ? supervisor.orders(team.id, state, period, orders.data.since, last as TeamOrder).then((p) => p.rows)
      : supervisor.mySales({ at: last.created_at, id: last.id });
    next.then((more) => { orders.append(read, (d) => ({ ...d, rows: mergeRows(d.rows, more) })); setPaging((p) => (p?.read === read ? { read, end: more.length < PAGE } : p)); },
      () => setPaging((p) => (p?.read === read ? { read } : p)));
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <WebRefreshBar refreshing={orders.loading && !!orders.data} onRefresh={orders.reload} />
        <Segmented label="الطلبات" testID="orders-view" value={view} onChange={setView}
          options={[{ key: "team", label: "طلبات الفريق" }, { key: "mine", label: "مبيعاتي" }]} />
        {view === "team" && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm, paddingVertical: 2 }}>
            {orderStates.map((s) => <Chip key={s.key} title={s.label} active={state === s.key} testID={`orders-state-${s.key}`} onPress={() => setState(s.key)} />)}
          </ScrollView>
        )}
        {view === "team" && <Txt kind="caption" tone="faint" testID="orders-rule">{stateRule[state](period)}</Txt>}
      </View>
      {!!orders.error && !!orders.data && <View style={{ paddingHorizontal: space.lg }}><StaleProblem message={orders.error} retry={orders.reload} testID="orders-stale" /></View>}
      {orders.error && !orders.data ? <Problem message={orders.error} retry={orders.reload} /> : !orders.data ? <Loading label="جارٍ تحميل الطلبات" /> : (
        <FlatList data={rows} keyExtractor={(o) => o.id} onEndReached={loadMore} onEndReachedThreshold={0.4}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 }}
          ListFooterComponent={here?.busy ? <Loading label="جارٍ تحميل المزيد" count={1} /> : undefined}
          refreshControl={<RefreshControl refreshing={orders.loading && !!orders.data} onRefresh={orders.reload} />}
          ListEmptyComponent={<StatePanel title={view === "mine" ? "لا مبيعات باسمكِ بعد" : "لا طلبات بهذا الفلتر"}
            body={view === "mine" ? "اضغطي «طلب جديد» في الأسفل لتبيعي باسمكِ بسعر الإدارة." : "غيّري الفلتر أو الفترة لتري طلبات أخرى."} testID="orders-empty" />}
          renderItem={({ item }) => (
            <ListCard testID={`order-${item.order_no}`}>
              <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                <Txt kind="body" style={{ fontWeight: "700" }} numeric>{`#${item.order_no}`}</Txt>
                <StatusPill status={item.status} />
              </View>
              <Txt kind="small" tone="soft" numberOfLines={1}>{"marketer" in item && item.marketer ? `${item.marketer} · ${item.customer}` : item.customer}</Txt>
              <Line label="قيمة المنتجات" value={money(item.items_total)} />
              {"my_share" in item ? <Line label="حصتي" value={hidden ? "••••" : money(item.my_share)} tone="success" />
                : <Line label="ربحي" value={hidden ? "••••" : money(item.profit)} tone="success" />}
              <Txt kind="caption" tone="faint">{formatDate(item.created_at)}</Txt>
            </ListCard>
          )} />
      )}
    </View>
  );
}

export function TeamTab({ team, filter, setFilter, period, openMember, refreshKey, active = true, readTotals, totalsError }: {
  active?: boolean;
  team: SupervisorTeam; filter: MemberFilter; setFilter: (f: MemberFilter) => void; period: Period; openMember: (id: string) => void; refreshKey: number;
  /** Reads her session again: the capacity bar and the pending badge come from it, not from the filtered list (NC355-54). */
  readTotals?: () => void;
  /** Her session read failed: the bar and the badge are the last ones read, and say so with a retry (NC355-54). */
  totalsError?: string;
}) {
  const palette = usePalette();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const page = useLoad(() => supervisor.members(team.id, filter, query, period), `${team.id}:${filter}:${query}:${period}`, refreshKey, active);
  const counts = page.data?.counts;
  const cap = capacityView(team);
  const reload = () => { page.reload(); readTotals?.(); };
  // The list pages to its end (NC355-05); its paging resets with the team, filter, search or period (the read's scope).
  const [paging, setPaging] = useState<{ read: string; busy?: boolean; again?: boolean; last?: number; stale?: string }>();
  const here = paging?.read === page.page ? paging : undefined;
  const rows = page.data?.rows ?? [];
  // NC355-55: on her return every page she loaded is read again in place (same filter, search and position), so a member
  // who moved out or in shows even when the totals did not change. A failed read keeps the list and says it may be old.
  // A page still being read when she left is read again with the others and its late answer dropped (`reads`).
  const reads = useRef(0);
  const revalidate = () => {
    const read = page.page;
    if (!read || !page.data) return;
    const inFlight = !!here?.busy && !here.again;
    const last = here?.last;
    const asked = ++reads.current;
    setPaging({ read, busy: true, again: true, last });
    Promise.all(revalidateOffsets(page.data.rows.length, PAGE, inFlight).map((offset) => supervisor.members(team.id, filter, query, period, offset)))
      .then((pages) => {
        if (!pageStillCurrent(asked, reads.current)) return;
        const fresh = revalidated(pages); page.append(read, () => fresh.data); setPaging((x) => (x?.read === read ? { read, last: fresh.last } : x));
      }, (problem: unknown) => { if (pageStillCurrent(asked, reads.current)) setPaging((x) => (x?.read === read ? { read, last, stale: message(problem) } : x)); });
  };
  // The team-wide totals are read whenever the tab comes into view or she switches team on it (NC355-54), and with the
  // list on her refresh; a return reads the list's loaded pages again too (NC355-55).
  const shown = useRef<{ active: boolean; team: string } | undefined>(undefined);
  useEffect(() => {
    const read = totalsRead(shown.current, { active, team: team.id });
    shown.current = { active, team: team.id };
    if (read === "none") return;
    readTotals?.();
    if (read === "return") revalidate();
    // `revalidate` reads the list as it is when she arrives; only her arrival triggers it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, team.id, readTotals]);
  const loadMore = () => {
    const offset = nextOffset(rows, here?.last ?? rows.length);
    if (here?.busy || offset === null || page.loading || !page.data || !page.page) return;
    const read = page.page;
    const asked = reads.current;
    setPaging({ read, busy: true, last: here?.last });
    supervisor.members(team.id, filter, query, period, offset)
      .then((next) => {
        if (!pageStillCurrent(asked, reads.current)) return;
        page.append(read, (p) => ({ ...p, rows: mergeRows(p.rows, next.rows) })); setPaging((x) => (x?.read === read ? { read, last: next.rows.length } : x));
      }, () => { if (pageStillCurrent(asked, reads.current)) setPaging((x) => (x?.read === read ? { read, last: here?.last } : x)); });
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm }}>
        <WebRefreshBar refreshing={page.loading && !!page.data} onRefresh={reload} />
        {!!totalsError && <StaleProblem message={totalsError} retry={() => readTotals?.()} testID="team-totals-stale" />}
        <View testID="team-capacity" accessible style={{ gap: 4 }}
          accessibilityLabel={`المفعّلات ${cap.label.replace(" / ", " من ")}${cap.pending ? "، و" + cap.pending : ""}`}>
          <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: space.sm }}>
            <Txt kind="small" tone="soft">{`كود الانضمام ${team.join_code}`}</Txt>
            <Txt kind="small" tone={cap.warn ? "warning" : "soft"} numeric testID="team-capacity-count">{cap.label}</Txt>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: palette.surfaceAlt, overflow: "hidden", flexDirection: "row-reverse" }}>
            <View style={{ width: `${cap.ratio * 100}%`, backgroundColor: cap.warn ? palette.warning : palette.brand }} />
          </View>
          {(!!cap.pending || cap.warn) && (
            <Txt kind="caption" tone={cap.warn ? "warning" : "faint"} testID="team-capacity-note">
              {[cap.full ? "الفريق مكتمل؛ لا تُقبل مسوّقة جديدة قبل أن يفرغ مكان" : cap.warn ? "الفريق يقترب من الحد" : "", cap.pending].filter(Boolean).join(" · ")}
            </Txt>
          )}
        </View>
        <Field label="ابحثي باسم أو رقم" hideLabel placeholder="ابحثي باسم أو رقم" value={search} onChangeText={setSearch} icon={Search}
          returnKeyType="search" onSubmitEditing={() => setQuery(search.trim())} onBlur={() => setQuery(search.trim())} testID="team-search" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: space.sm, paddingVertical: 2 }}>
          {memberFilters.map((m) => (
            <Chip key={m.key} testID={`team-filter-${m.key}`} active={filter === m.key} onPress={() => setFilter(m.key)}
              title={counts ? `${m.label} ${counts[m.key]}` : m.label} />
          ))}
        </ScrollView>
      </View>
      {!!page.error && !!page.data && <View style={{ paddingHorizontal: space.lg }}><StaleProblem message={page.error} retry={page.reload} testID="team-stale" /></View>}
      {!!here?.stale && !page.error && <View style={{ paddingHorizontal: space.lg }}><StaleProblem message={here.stale} retry={revalidate} testID="team-list-stale" /></View>}
      {page.error && !page.data ? <Problem message={page.error} retry={page.reload} /> : !page.data ? <Loading label="جارٍ تحميل الفريق" /> : (
        <FlatList data={rows} keyExtractor={(m) => m.id} onEndReached={loadMore} onEndReachedThreshold={0.4}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: space.xxl * 2 }}
          ListFooterComponent={here?.busy && !here.again ? <Loading label="جارٍ تحميل المزيد" count={1} /> : undefined}
          refreshControl={<RefreshControl refreshing={page.loading && !!page.data} onRefresh={reload} />}
          ListEmptyComponent={<StatePanel title={filter === "pending" ? "لا طلبات انضمام" : "لا مسوّقات بهذا الفلتر"}
            icon={<UserPlus size={24} color={palette.brand} aria-hidden />}
            body={filter === "pending" ? `من تنضمّ بكود ${team.join_code} تظهر هنا لتقرّري.` : "جرّبي فلتراً آخر أو امسحي البحث."} testID="team-empty" />}
          renderItem={({ item }) => (
            <ListCard testID={`member-${item.name}`} label={`ملف ${item.name}`} onPress={() => openMember(item.id)}>
              <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
                <Txt kind="body" style={{ flex: 1, fontWeight: "700" }} numberOfLines={1}>{item.name}</Txt>
                {item.deputy && <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: palette.goldSoft }}>
                  <Crown size={14} color={palette.goldInk} aria-hidden /><Txt kind="caption" style={{ color: palette.goldInk }}>نائبة</Txt></View>}
                <StatusPill status={item.status} member />
              </View>
              <Line label={`طلبات ${period} يوماً`} value={`${item.period_count} · ${money(item.period_value)}`} />
              <Txt kind="caption" tone="faint">{item.last_order ? `آخر طلب ${formatDate(item.last_order)}` : "لم تطلب بعد"}</Txt>
            </ListCard>
          )} />
      )}
    </View>
  );
}
