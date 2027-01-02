// The supervisor's three lists: «الرئيسية» (figures, inbox, deputy), «الطلبات» (her team's orders and her own sales)
// and «فريقي» (her marketers). Each keeps its filter and scroll while she opens a record and comes back (the tabs stay
// mounted in SupervisorApp).
import {Capacity} from "../../design/interaction/Artwork";
import React, { useEffect, useRef, useState } from "react";
import { FlatList, ScrollView, useWindowDimensions, View } from "react-native";
import { AlarmClock, ListChecks, SlidersHorizontal, Gift, ChartNoAxesCombined, ArrowLeft, ChevronLeft, CircleCheck, Crown, Megaphone, PackageSearch, Plus, Search, Send, UserPlus, UsersRound } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { RefreshControl, Segmented, StatePanel, ScreenTransition } from "@naturecare/ui";
import { RtlRail } from "../storefront/RtlRail";
import { WebRefreshBar } from "../storefront/WebRefresh";
import { JasmineIcon } from "../../design/JasmineIcon";
import { usePalette, useCorners, useJasmine } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { font, space, radius } from "../../design/tokens";
import { formatDate } from "../../design/format";
import {
  supervisor, readFigures, inboxOwner, inboxTitle, waited, memberFilters, orderStates, dayTime,
  type InboxItem, type MemberFilter, type OrderState, type SupervisorTeam, type TeamOrder, type MySale,
} from "./data";
import { useLoad } from "./useLoad";
import { escalationArrived, escalationAttempt, escalationForm, escalationNoteProblem, escalationRef, escalationReplied, escalationView, ESCALATION_NOTE_MAX, type EscalationForm } from "./escalation";
import {
  followUpChoices, followUpNext, followUpSaved, followUpView, inboxResultBelow, inboxResultUnder, reminderView,
  type FollowChoice, type FollowLast, type InboxResult,
} from "./reminders";
import { capacityView, mergeRows, nextOffset, pageStillCurrent, readTeamPages, revalidated, revalidateOffsets, totalsRead } from "./lists";
import { memberPeriodLabel, ordersRule } from "./periodCopy";
import { PAGE } from "./client";
import { ActionPressable } from "../../design/ActionPressable";
import { Sheet, rtlRow, SearchClear } from "../storefront/controls";

import { tasks, type Focus } from "./priorities";
import { Updated } from "./TeamRecords";
import { TeamOverview } from "./TeamOverview";
import { MemberSummary } from "./MemberSummary";
import { emptyMembers, shownMoney } from "./overview";
import { InviteCode, TeamInvitation } from "./TeamCodes";
import { FilterRail, TeamHeading, ListCard, Line, Loading, Problem, ShareRow, StaleProblem, StatusPill, message } from "./parts";

export type Period = 7 | 30 | 90;
export const periods: { key: "7" | "30" | "90"; label: string }[] = [{ key: "7", label: "7 أيام" }, { key: "30", label: "30 يوماً" }, { key: "90", label: "90 يوماً" }];

export function HomeTab({ openChallenges, team, period, setPeriod, hidden, readTotals, openOrder, openOrders, openTeam, openManagement, openMember, openBoard, openGifts, openShowcases, openEarnings, openStatement, refreshKey, active = true }: {
  active?: boolean; readTotals?: () => void; team: SupervisorTeam; period: Period; setPeriod: (p: Period) => void; hidden: boolean;
  /** «أرباحي من الفريق» and «كشفي», full screen over the tabs. */
  openChallenges?: () => void; openBoard: () => void; openGifts: () => void; openShowcases?: () => void; openEarnings: () => void; openStatement: () => void;
  openOrder: (id: string) => void; openOrders: (state: OrderState, since?: string) => void; openTeam: (filter: MemberFilter) => void; openManagement: () => void; openMember: (id: string) => void; refreshKey: number;
}) {
  const palette = usePalette();
  const jasmine = useJasmine();
  const home = useLoad(() => supervisor.home(team.id, period), `${team.id}:${period}`, refreshKey, active);
  const f = home.data ? readFigures(home.data.figures) : null;
  const inbox = home.data?.inbox ?? [];
  const deputy = home.data?.deputy;
  const snapshot = home.data?.team ?? team;
  const invite = !home.error && !home.loading && !deputy?.current && !deputy?.pending && Number(snapshot.active_members) === 0 && Number(snapshot.pending_members) === 0 &&
    !inbox.some((item) => item.kind === "join_request");
  const refresh = () => { home.reload(); readTotals?.(); };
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
  // «تذكير المسوّقة» and «ذكّريني» (20261214022100): one action at a time; a reminder keeps its key until it goes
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
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = requestAnimationFrame(tick);
    const timer = setInterval(tick, 60000);
    return () => { cancelAnimationFrame(first); clearInterval(timer); };
  }, [active]);
  const [focus, setFocus] = useState<{ team: string; key: Focus }>();
  const [picked, setPicked] = useState<{ team: string; follow: string }>();
  const { rows: queue, decisions, today, current, due } = tasks(inbox, now, focus?.team === team.id ? focus.key : "all",
    picked?.team === team.id ? picked.follow : undefined);
  const below = inboxResultBelow(result, team.id, inbox.map(escalationRef).filter((r): r is string => !!r));
  const corners = useCorners();
  const {height,width} = useWindowDimensions();
  const short = height < 500 && width > height;
  const taskFilters = !!inbox.length && <View style={[rtlRow, { flexWrap: "wrap", gap: space.xs }]} testID="team-tasks">
              <Chip title="كل المهام" active={current === "all"} onPress={() => setFocus(undefined)} />
              {!!today && <Chip title={`مواعيد اليوم ${today}`} active={current === "today"} onPress={() => setFocus({ team: team.id, key: "today" })} />}
              {!!decisions && <Chip title={`تحتاج قراركِ ${decisions}`} active={current === "decision"} onPress={() => setFocus({ team: team.id, key: "decision" })} />}
            </View>;
  const overview = f && <View style={{gap:space.sm}}>
      <Segmented dense label="الفترة" testID="supervisor-period" value={String(period) as "7" | "30" | "90"} options={periods}
        onChange={(k) => setPeriod(Number(k) as Period)} />
      {!jasmine && <Updated at={home.updatedAt} compact />}
          <TeamOverview period={period} openChallenges={openChallenges} openBoard={openBoard} openGifts={openGifts} openShowcases={openShowcases} key={team.id} team={snapshot} figures={f} hidden={hidden}
            openOrders={(state) => openOrders(state, home.data?.since)} openTeam={openTeam}
            openEarnings={openEarnings} openStatement={openStatement} />
  </View>;
  const act = (item: InboxItem) => {
    if (item.kind === "join_request") openMember(item.member_id);
    else if (item.kind === "deputy_waiting") openMember(item.term.member_id);
    else if (item.kind === "late_order" || item.kind === "pricing") openOrder(item.order_id);
    else openManagement();
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl * 2 }}
      refreshControl={<RefreshControl refreshing={home.loading && !!home.data} onRefresh={refresh} />}>
      <WebRefreshBar refreshing={home.loading && !!home.data} onRefresh={refresh} />
      {home.error && !home.data ? <Problem message={home.error} retry={home.reload} /> : !f ? <Loading label="جارٍ تحميل أرقام الفريق" count={3} /> : (
        <>
          {(jasmine || !queue.length) && !invite && overview}
          {!!home.error && <StaleProblem message={home.error} retry={refresh} testID="home-stale" />}
          {invite && inbox.length === 0 && <ScreenTransition kind="riseIn" fill={false}>
            <ListCard testID="home-invitation">
              <TeamHeading icon={UserPlus} title="ابدئي بتكوين فريقكِ" />
              <Txt kind="small" tone="soft">{`هامش الفريق الحالي ${team.margin}%. راجعي الأسعار، ثم شاركي كود الانضمام مع أول مسوّقة.`}</Txt>
              <Button title="دعوة مسوّقة" icon={UserPlus} testID="home-invite" onPress={() => openTeam("all")} />
              <Button variant="ghost" title="إدارة الفريق والأسعار" testID="home-management" onPress={openManagement} />
            </ListCard>
          </ScreenTransition>}
          {invite && (jasmine || !queue.length) && overview}
          {(!invite || inbox.length > 0) && <View style={{ gap: space.sm }}>
            <TeamHeading icon={ListChecks} title="بانتظار المتابعة" count={inbox.length}>
              {today > 0 && <Txt kind="small" tone="gold" testID="inbox-today">{`تابعي اليوم: ${today}`}</Txt>}
            </TeamHeading>
            {!short && taskFilters}
            {due.length > 1 && <RtlRail fade={palette.ivory} contentContainerStyle={{ gap: space.sm }} testID="due-rail">
              {due.map(item => <Chip key={item.follow_up.id} title={`${item.kind === "pricing" ? "تسعير" : "متأخّر"} ${item.order_no}`}
                active={queue[0] === item} onPress={() => setPicked({ team: team.id, follow: item.follow_up.id })} />)}
            </RtlRail>}
            {inbox.length === 0 ? (
                <ListCard testID="inbox-empty">
                  <View style={[rtlRow, { gap: space.sm }]}>
                    <CircleCheck size={21} color={palette.success} aria-hidden />
                    <Txt style={{ fontFamily: font.bold, flex: 1 }}>لا شيء ينتظر الآن</Txt>
                  </View>
                  <Txt kind="small" tone="soft">ستظهر هنا طلبات الانضمام والطلبات المتأخرة وتعديلات الأسعار.</Txt>
                </ListCard>
            ) : queue.map((item, index) => {
              // Not her decision: no decision button, «بانتظار [صاحبة القرار]» and «تصعيد» (decision 25).
              const view = escalationView(item), ref = escalationRef(item), open = !!ref && escalating?.ref === ref && escalating.team === team.id;
              const rv = reminderView(item, now), fv = followUpView(item, now), picking = !!ref && following?.ref === ref;
              const shown = ref ? inboxResultUnder(result, team.id, ref) : null;
              const sendingHere = !!ref && escBusy?.team === team.id && escBusy.ref === ref;
              const actionTitle = item.kind === "join_request" ? "مراجعة الانضمام" : item.kind === "deputy_waiting" ? "عرض ملف النائبة" : item.kind === "team_request" ? "عرض طلب الفريق" : "مراجعة الطلب";
              return (
                <View key={index === 0 ? "primary" : item.kind + ":" + (item.kind === "join_request" ? item.member_id : item.kind === "deputy_waiting" ? item.term.id : item.kind === "late_order" ? item.order_id : item.id)} style={{ gap: space.xs }}>
                  {!jasmine && index === 0 ? <ScreenTransition kind="riseIn" fill={false} transitionKey={team.id + current + item.kind + ref + item.at}>
                    <ActionPressable testID={`inbox-${item.kind}`} accessibilityRole="button"
                      accessibilityLabel={[actionTitle, inboxTitle(item), waited(item.age_hours), view?.waitsFor ?? inboxOwner[item.owner], fv?.line, rv?.line, view?.line].filter(Boolean).join("، ")}
                      onPress={() => act(item)}
                      style={({ pressed }) => ({ padding: short ? space.md : space.lg, gap: space.sm, borderRadius: corners.lg, flexDirection: short ? "row-reverse" : "column", alignItems: short ? "center" : "stretch", backgroundColor: palette.heroFrom, opacity: pressed ? 0.86 : 1 })}>
                      <View style={{gap:space.xs, flex: short ? 1 : undefined}}>
                        <View style={[rtlRow, { flexWrap: "wrap", justifyContent: "space-between", gap: space.xs }]}>
                          <Txt kind="small" style={{ color: palette.heroAccent, fontFamily: font.bold }}>{view?.waitsFor ?? inboxOwner[item.owner]}</Txt>
                          <Txt kind="small" style={{ color: palette.heroMuted }}>{waited(item.age_hours)}</Txt>
                        </View>
                        <Txt kind="heading" tone="onHero">{inboxTitle(item)}</Txt>
                        {!!rv?.line && <Txt kind="small" tone="onHero" testID="inbox-reminded">{rv.line}</Txt>}
                        {!!fv?.line && <Txt kind="small" tone="onHero" testID={`inbox-follow-${fv.state}`}>{fv.line}</Txt>}
                        {!!view?.line && <Txt kind="small" tone="onHero" testID={`inbox-escalation-${view.state}`}>{view.line}</Txt>}
                      </View>
                      <View testID="primary-task-action" style={[rtlRow,{maxWidth:short ? "38%" : "100%", justifyContent:"center", gap:space.sm, backgroundColor:palette.onHero, minHeight:48, borderRadius:corners.md, paddingHorizontal:space.sm}]}>
                        <Txt style={{color:palette.heroFrom, fontFamily:font.bold, flexShrink:1}}>{actionTitle}</Txt>
                        <ArrowLeft color={palette.heroFrom} size={18} aria-hidden />
                      </View>
                    </ActionPressable>
                  </ScreenTransition> : <ListCard testID={`inbox-${item.kind}`} label={inboxTitle(item)}
                    onPress={() => act(item)}>
                    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", flexWrap: "wrap", gap: space.sm }}>
                      {jasmine && <JasmineIcon size={34} name={item.kind === "join_request" ? "useradd" : item.kind === "deputy_waiting" ? "crown" : item.kind === "pricing" ? "calc" : item.kind === "late_order" ? "clock" : "people"} />}
                      <Txt kind="body" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 155, fontFamily: font.bold }}>{inboxTitle(item)}</Txt>
                      <View style={{ paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, alignSelf: "flex-start",
                        backgroundColor: item.owner === "supervisor" ? palette.goldSoft : palette.surfaceAlt }}>
                        <Txt kind="caption" style={{ color: item.owner === "supervisor" ? palette.goldInk : palette.inkSoft }}>{view?.waitsFor ?? inboxOwner[item.owner]}</Txt>
                      </View>
                    </View>
                    <Txt kind="caption" tone={item.age_hours >= 48 ? "danger" : "faint"}>{waited(item.age_hours)}</Txt>
                    {!!rv?.line && <Txt kind="small" tone="soft" testID="inbox-reminded">{rv.line}</Txt>}
                    {!!fv?.line && <Txt kind="small" tone={fv.state === "due" ? "gold" : "soft"} testID={`inbox-follow-${fv.state}`}>{fv.line}</Txt>}
                    {!!view?.line && <Txt kind="small" tone={view.state === "answered" ? "success" : "warning"} testID={`inbox-escalation-${view.state}`}>{view.line}</Txt>}
                  </ListCard>}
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
                      <Txt kind="small" tone="soft">يصلكِ إشعار ضمن «الفريق» في جرس التطبيق في الموعد، ويُلغى وحده إذا لم يعد البند ينتظر. لا يصل شيء إلى المسوّقة.</Txt>
                      <View style={{ flexDirection: "row-reverse", flexWrap:"wrap", gap: space.xs }}>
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
                  {index === 0 && short && taskFilters}
                  {!jasmine && index === 0 && overview}
                  {!jasmine && index === 0 && queue.length > 1 && <TeamHeading icon={ListChecks} title="بقية المهام" count={queue.length - 1} />}
                </View>
              );
            })}
            {!!below && <Banner tone={below.tone} message={below.message} />}
          </View>}

          {jasmine && !invite && <>
            <Txt kind="heading" accessibilityRole="header">أداء الفريق</Txt>
            <ListCard label="مقارنة الفترات، تفاصيل حصتي" testID="team-comparison" onPress={openEarnings}>
              <View style={[rtlRow, {gap: space.sm}]}>
                <JasmineIcon name="chart" size={37} />
                <View style={{flex: 1}}>
                  <Txt style={{fontFamily: font.bold}}>مقارنة الفترات</Txt>
                  <Txt kind="small" tone="soft">الأرباح وأسباب تغيّر حصّتكِ من الإشراف</Txt>
                </View>
                <ChevronLeft size={18} color={palette.inkFaint} aria-hidden />
              </View>
            </ListCard>
            <ListCard label="المحجوز من رصيدي" testID="team-held" onPress={openStatement}>
              <View style={[rtlRow, {gap: space.sm}]}>
                <JasmineIcon name="wallet" size={37} />
                <Txt style={{fontFamily: font.bold, flex: 1}}>المحجوز من رصيدي</Txt>
                <Txt kind="small" numeric tone="brand" style={{flexShrink: 1}}>{shownMoney(f.held, hidden)}</Txt>
                <ChevronLeft size={18} color={palette.inkFaint} aria-hidden />
              </View>
            </ListCard>
            <ListCard label="المسوّقات بلا طلبات" testID="team-idle" onPress={() => openTeam("idle")}>
              <View style={[rtlRow, {gap: space.sm}]}>
                <JasmineIcon name="calendar" size={37} />
                <Txt style={{fontFamily: font.bold, flex: 1}}>المسوّقات بلا طلبات</Txt>
                <ChevronLeft size={18} color={palette.inkFaint} aria-hidden />
              </View>
            </ListCard>
          </>}
          {!invite && <ListCard testID="deputy-card" label={deputy?.current ? `نائبة الفريق، ${deputy.current.name}` : "نائبة الفريق"}
            onPress={() => deputy?.current ? openMember(deputy.current.member_id) : openTeam("all")}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              {jasmine ? <JasmineIcon name="crown" size={37} /> : <Crown size={20} color={palette.goldInk} aria-hidden />}
              <Txt kind="body" style={{ fontFamily: font.bold, flex: 1 }}>نائبة الفريق</Txt>
              <ChevronLeft size={18} color={palette.inkFaint} aria-hidden />
            </View>
            {deputy?.current ? <Txt kind="small">{`${deputy.current.name} — ${deputy.current.rate}% من حصتكِ في الإشراف`}</Txt>
              : <Txt kind="small" tone="soft">يمكنكِ ترقية مسوّقة مفعّلة من ملفها في «المسوّقات».</Txt>}
            {deputy?.pending && <Txt kind="caption" tone="warning">{`تغيير ينتظر السريان ${dayTime(deputy.pending.effective_at)}: ${deputy.pending.name} بنسبة ${deputy.pending.rate}%`}</Txt>}
          </ListCard>}
          {jasmine && <Updated at={home.updatedAt} compact />}
        </>
      )}
    </ScrollView>
  );
}

type OrdersData = { since?: string; rows: (TeamOrder | MySale)[] };

/** `since`: the cutoff of the home figure that opened the list, so the list holds exactly what the figure counted. */
export function OrdersTab({ team, openOrder, state, setState, view, setView, hidden, refreshKey, period, setPeriod, since, active = true, newOrder }: {
  openOrder: (id: string) => void; active?: boolean; setPeriod: (period: Period) => void; newOrder?: () => void;
  team: SupervisorTeam; state: OrderState; setState: (s: OrderState) => void; view: "team" | "mine"; setView: (v: "team" | "mine") => void; hidden: boolean;
  refreshKey: number; period: Period; since?: string;
}) {
  const orders = useLoad<OrdersData>(() => view === "team"
    ? supervisor.orders(team.id, state, period, since).then((p) => ({ since: p.since, rows: p.rows }))
    : supervisor.mySales().then((rows) => ({ rows })),
  `${view}:${view === "team" ? `${team.id}:${state}:${period}:${since ?? ""}` : ""}`, refreshKey, active);
  // Paging belongs to the read on screen: its end and its next page are those of `orders.wanted` only (NC355-08).
  const [paging, setPaging] = useState<{ read: string; busy?: boolean; end?: boolean; error?: string }>();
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
      (problem: unknown) => setPaging((p) => (p?.read === read ? { read, error: message(problem) } : p)));
  };
  const palette = usePalette();
  const header = (
    <View style={{ gap: space.sm }}>
      <WebRefreshBar refreshing={orders.loading && !!orders.data} onRefresh={orders.reload} />
      <Segmented dense label="الطلبات" testID="orders-view" value={view} onChange={setView}
        options={[{ key: "team", label: "طلبات الفريق" }, { key: "mine", label: "مبيعاتي" }]} />
      {view === "team" && (
        <>
          <FilterRail prefix="orders-state" options={orderStates} value={state} onChange={setState} />
          {/* Open orders have no cutoff. Every other count reuses the same home period and its server cutoff. */}
          {state !== "open" && <Segmented dense label="فترة الطلبات" testID="orders-period"
            value={String(period) as "7" | "30" | "90"} options={periods} onChange={(k) => setPeriod(Number(k) as Period)} />}
          <Txt kind="caption" tone="soft" testID="orders-rule">{ordersRule(state, period)}</Txt>
        </>
      )}
      <Updated at={orders.updatedAt} />
      {!!orders.error && !!orders.data && <StaleProblem message={orders.error} retry={orders.reload} testID="orders-stale" />}
    </View>
  );
  const action = view === "mine" ? (newOrder && <Button title="طلب جديد" icon={Plus} onPress={newOrder} testID="orders-create" />)
    : state !== "all" ? <Button title="كل طلبات الفريق" variant="secondary" onPress={() => setState("all")} testID="orders-clear" />
    : period !== 90 ? <Button title="عرض آخر 90 يوماً" variant="secondary" onPress={() => setPeriod(90)} testID="orders-expand" /> : undefined;
  return (
    <FlatList data={rows} keyExtractor={(o) => o.id} onEndReached={loadMore} onEndReachedThreshold={0.4}
      contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl * 2 }}
      ListHeaderComponent={header}
      ListFooterComponent={here?.busy ? <Loading label="جارٍ تحميل المزيد" count={1} />
        : here?.error ? <Banner tone="warning" message={here.error} action={{ title: "إعادة المحاولة", onPress: loadMore }} /> : undefined}
      refreshControl={<RefreshControl refreshing={orders.loading && !!orders.data} onRefresh={orders.reload} />}
      ListEmptyComponent={orders.error && !orders.data ? <Problem message={orders.error} retry={orders.reload} />
        : !orders.data ? <Loading label="جارٍ تحميل الطلبات" />
        : <StatePanel title={view === "mine" ? "لا مبيعات باسمكِ بعد" : "لا طلبات بهذا الفلتر"}
          body={view === "mine" ? "أنشئي أول طلب باسمكِ بسعر الإدارة." : state === "open" ? "لا توجد طلبات مفتوحة للفريق الآن." : "غيّري الحالة أو الفترة لعرض طلبات أخرى."}
          action={action} icon={<PackageSearch size={24} color={palette.brand} aria-hidden />} testID="orders-empty" />}
      renderItem={({ item }) => (
        <ListCard testID={`order-${item.order_no}`} onPress={view === "team" ? () => openOrder(item.id) : undefined}>
          <View style={[rtlRow, { justifyContent: "space-between", flexWrap: "wrap", gap: space.sm }]}>
            <Txt kind="body" style={{ fontFamily: font.bold }} numeric>{`#${item.order_no}`}</Txt>
            <StatusPill status={item.status} />
          </View>
          <Txt kind="small" tone="soft">{"marketer" in item && item.marketer ? `${item.marketer} · ${item.customer}` : item.customer}</Txt>
          <Line label="قيمة المنتجات" value={shownMoney(item.items_total, hidden)} />
          {"my_share" in item ? <ShareRow row={item} hidden={hidden} />
            : <Line label="ربحي" value={shownMoney(item.profit, hidden)} tone="success" />}
          {view === "team" && state === "open" && orders.updatedAt && <OrderAge status={item.status} created={item.created_at} at={orders.updatedAt} />}
          <Txt kind="caption" tone="faint">{formatDate(item.created_at)}</Txt>
        </ListCard>
      )} />
  );
}

export function TeamTab({ choosing, cancelChoice, team, filter, setFilter, period, setPeriod, openMember, refreshKey, active = true, readTotals, totalsError, hidden = false }: {
  active?: boolean; hidden?: boolean;
  choosing?:boolean; cancelChoice?:()=>void; team: SupervisorTeam; filter: MemberFilter; setFilter: (f: MemberFilter) => void; period: Period; setPeriod: (period: Period) => void; openMember: (id: string, intent?: "report" | "reward") => void; refreshKey: number;
  /** Reads her session again: the capacity bar and the pending badge come from it, not from the filtered list (NC355-54). */
  readTotals?: () => void;
  /** Her session read failed: the bar and the badge are the last ones read, and say so with a retry (NC355-54). */
  totalsError?: string;
}) {
  const palette = usePalette();
  const [filtering,setFiltering] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [inviting, setInviting] = useState(false);
  const [searchTeam, setSearchTeam] = useState(team.id);
  if (searchTeam !== team.id) {
    setSearchTeam(team.id); setSearch(""); setQuery(""); setInviting(false);
  }
  const clear = () => { setSearch(""); setQuery(""); };
  useEffect(() => {
    if (!active || search.trim() === query) return;
    const timeout = setTimeout(() => setQuery(search.trim()), 320);
    return () => clearTimeout(timeout);
  }, [active, search, query]);
  const page = useLoad(() => supervisor.members(team.id, filter, query, period), `${team.id}:${filter}:${query}:${period}`, refreshKey, active);
  const counts = page.data?.counts;
  const cap = capacityView(team);
  const reload = () => { page.reload(); readTotals?.(); };
  // The list pages to its end (NC355-05); its paging resets with the team, filter, search or period (the read's scope).
  const [paging, setPaging] = useState<{ read: string; busy?: boolean; again?: boolean; last?: number; stale?: string; error?: string }>();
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
    readTeamPages(revalidateOffsets(page.data.rows.length, PAGE, inFlight),
      (offset) => supervisor.members(team.id, filter, query, period, offset),
      () => pageStillCurrent(asked, reads.current))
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
      }, (problem: unknown) => { if (pageStillCurrent(asked, reads.current)) setPaging((x) => (x?.read === read ? { read, last: here?.last, error: message(problem) } : x)); });
  };
  const empty = emptyMembers(filter, search.trim() || query, counts, team, !!(page.error || totalsError || here?.stale));
  const firstInvite = empty === "invite" && !!page.data && rows.length === 0;
  const options = memberFilters.filter(o=>!choosing || (o.key!=="pending" && o.key!=="suspended")).map(({ key, label }) => ({ key, label: counts ? `${label} ${counts[key]}` : label }));
  const header = (
    <View style={{ gap: space.sm }}>
      <WebRefreshBar refreshing={page.loading && !!page.data} onRefresh={reload} />
      {!!totalsError && <StaleProblem message={totalsError} retry={() => readTotals?.()} testID="team-totals-stale" />}
      {choosing ? <View style={[rtlRow,{gap:space.sm}]}>
        <Txt style={{flex:1,fontFamily:font.bold}}>اختاري مسوّقة للمكافأة</Txt>
        <Button small title="إلغاء" variant="ghost" onPress={()=>cancelChoice?.()}/>
      </View> : <View testID="team-capacity" style={{gap:space.xs}}>
        <View testID="capacity-band" style={[rtlRow, {justifyContent:"space-between", gap:space.sm}]}>
          <View style={{flex:1}}>
            <Txt kind="caption" tone="soft">المفعّلات</Txt>
            <Txt tone={cap.warn ? "warning" : "brand"} numeric testID="team-capacity-count"
              style={{fontFamily:font.bold,writingDirection:"ltr"}}>{cap.label}</Txt>
            <Capacity small active={team.active_members} total={team.capacity} />
          </View>
          {!cap.full && empty !== "invite" && <Button small variant="secondary" title={inviting ? "إغلاق الدعوة" : "دعوة مسوّقة"} icon={UserPlus}
            onPress={() => setInviting(!inviting)} testID="team-invite" />}
        </View>
        {cap.warn && <Txt kind="caption" tone="warning" testID="team-capacity-note">{cap.full ? "اكتمل الفريق. يمكنكِ قبول مسوّقة جديدة عند توفّر مكان" : "الفريق يقترب من الحد"}</Txt>}
        {inviting && !cap.full && empty !== "invite" && <InviteCode team={team} testID="team-invite-code" onRetry={readTotals} />}
      </View>}
      {!firstInvite && <>
      {!choosing && cap.pending && filter !== "pending" && <Button small variant="secondary" title={`مراجعة طلبات الانضمام · ${team.pending_members}`}
        testID="team-pending-shortcut" onPress={() => { clear(); setFilter("pending"); }} />}
      <Field label="ابحثي باسم أو رقم" hideLabel placeholder="ابحثي باسم أو رقم" value={search} onChangeText={setSearch} icon={Search}
        leading={search ? () => <SearchClear query={search} clear={clear} /> : undefined} returnKeyType="search" autoCorrect={false}
        onSubmitEditing={() => setQuery(search.trim())} onBlur={() => setQuery(search.trim())} testID="team-search" />
      <View style={[rtlRow, {gap:space.sm}]}>
        <Button small icon={SlidersHorizontal} variant="ghost" title="تصفية" testID="team-filters" onPress={() => setFiltering(true)} />
        <View style={{flex:1}}>
          <Txt kind="small" style={{fontFamily:font.bold}}>{options.find(o => o.key === filter)?.label}{filter !== "pending" && filter !== "suspended" ? " · " + period + " يوماً" : ""}</Txt>
          <Updated at={page.updatedAt} compact />
        </View>
      </View>
      {active && filtering && <Sheet title="تصفية المسوّقات" onClose={() => setFiltering(false)}
        footer={<Button title="عرض النتائج" onPress={() => setFiltering(false)} />}>
        <Txt tone="soft">حالة المسوّقة ونشاطها</Txt>
        <View style={[rtlRow,{flexWrap:"wrap",gap:space.sm}]}>
          {options.map(o => <Chip key={o.key} testID={`team-filter-${o.key}`} title={o.label} active={filter === o.key} onPress={() => setFilter(o.key)} />)}
        </View>
      {filter !== "pending" && filter !== "suspended" && <Segmented dense label="فترة أداء المسوّقات" testID="members-period"
        value={String(period) as "7" | "30" | "90"} options={periods} onChange={(v) => setPeriod(Number(v) as Period)} />}
      </Sheet>}
      </>}
      {!!page.error && !!page.data && <StaleProblem message={page.error} retry={page.reload} testID="team-stale" />}
      {!!here?.stale && !page.error && <StaleProblem message={here.stale} retry={revalidate} testID="team-list-stale" />}
    </View>
  );
  const noMembers = () => {
    if (page.error && !page.data) return <Problem message={page.error} retry={page.reload} />;
    if (!page.data) return <Loading label="جارٍ تحميل الفريق" />;
    if (empty === "invite") return <TeamInvitation team={team} testID="team-invitation" onRetry={readTotals} />;
    const [title, body, action, press] = empty === "search"
      ? ["لم نجد مسوّقة بهذه البيانات", "جرّبي اسماً أو رقم موبايل آخر ضمن هذه القائمة.", "مسح البحث", clear] as const
      : empty === "pending" ? ["طلبات انضمام بانتظاركِ", "راجعي الطلبات لتفعيل المسوّقات في فريقكِ.", "مراجعة الطلبات", () => setFilter("pending")] as const
      : empty === "suspended" ? ["لا مسوّقات مفعّلات", "يمكنكِ مراجعة ملفات المسوّقات الموقوفات.", "عرض الموقوفات", () => setFilter("suspended")] as const
      : empty === "refresh" ? ["تحقّقي من قائمة الفريق", "حدّثي القائمة للحصول على آخر تغييرات العضوية.", "تحديث الفريق", reload] as const
      : [filter === "pending" ? "لا طلبات انضمام" : "لا مسوّقات بهذا الفلتر",
        filter === "pending" ? "ستظهر هنا كل مسوّقة تسجّل بكود الفريق." : "اختاري فئة أخرى أو اعرضي المفعّلات جميعاً.",
        "عرض المفعّلات", () => setFilter("all")] as const;
    return (
      <StatePanel title={title} body={body} testID="team-empty" icon={<UsersRound size={24} color={palette.brand} aria-hidden />}
        action={<Button title={action} onPress={press} variant="secondary" testID={`team-empty-${empty}`} />} />
    );
  };
  return (
    <FlatList data={rows} keyExtractor={(m) => m.id} onEndReached={loadMore} onEndReachedThreshold={0.4}
      // Android detaches rows outside the screen by default. In run 52827222923 rows in view vanished with no scroll and
      // the list stayed blank for 38 seconds, so they stay attached, as in the captain's order list.
      removeClippedSubviews={false}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl * 2 }}
      ListHeaderComponent={header}
      ListFooterComponent={here?.busy && !here.again ? <Loading label="جارٍ تحميل المزيد" count={1} />
        : here?.error ? <Banner tone="warning" message={here.error} action={{ title: "إعادة المحاولة", onPress: loadMore }} /> : undefined}
      refreshControl={<RefreshControl refreshing={page.loading && !!page.data} onRefresh={reload} />}
      ListEmptyComponent={rows.length === 0 ? noMembers() : undefined}
      renderItem={({ item }) => (
        <View testID="roster102" style={{gap:space.xs}}><ListCard testID={`member-${item.name}`} label={choosing ? `مكافأة ${item.name}` : `ملف ${item.name}`} onPress={() => openMember(item.id,choosing ? "reward" : undefined)}>
          <View style={[rtlRow, { gap: space.sm }]}>
            <View testID="initial102" style={{ width: 40, height: 40, borderRadius: radius.pill, backgroundColor: item.deputy ? palette.goldSoft : palette.brandSoft,
              alignItems: "center", justifyContent: "center" }}>
              {item.deputy ? <Crown size={20} color={palette.goldInk} aria-hidden />
                : <Txt tone="brand" style={{ fontFamily: font.bold }} numberOfLines={1}>{Array.from(item.name.trim())[0]}</Txt>}
            </View>
            <View style={[rtlRow, { flex: 1, flexWrap: "wrap", gap: space.xs }]}>
              <Txt kind="body" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 105, fontFamily: font.bold }}>{item.name}</Txt>
              {item.deputy && <Txt kind="small" tone="gold">نائبة</Txt>}
              <StatusPill status={item.status} member />
            </View>
            <ChevronLeft size={17} color={palette.inkFaint} aria-hidden />
          </View>
          <Line label={memberPeriodLabel(period)} value={`${item.period_count} · ${shownMoney(item.period_value, hidden)}`} />
          <MemberSummary member={item} />
        </ListCard>
        {!choosing && item.status === "approved" && <View style={[rtlRow,{gap:space.sm,flexWrap:"wrap"}]}>
          <View style={{flexGrow:1,flexBasis:120}}><Button small variant="ghost" testID="member-report" title="التقرير" icon={ChartNoAxesCombined} onPress={() => openMember(item.id,"report")} /></View>
          <View style={{flexGrow:1,flexBasis:120}}><Button small variant="secondary" testID="member-gift" title="مكافأة" icon={Gift} onPress={() => openMember(item.id,"reward")} /></View>
        </View>}</View>
      )} />
  );
}

// Same late-order boundary as the team inbox. Never infer an assignment from age alone.
function OrderAge({status,created,at}:{status:string; created:string; at:string}) {
  const hours = (Date.parse(at)-Date.parse(created))/3600000;
  if (!Number.isFinite(hours)) return null;
  const late = hours > 48 && ["new","assigned","no_answer","closed","other"].includes(status);
  return <Txt kind="small" tone={late ? "warning" : "soft"}>
    {late ? `متابعة الكابتن · أُنشئ ${waited(hours)}` : `أُنشئ ${waited(hours)}`}
  </Txt>;
}
