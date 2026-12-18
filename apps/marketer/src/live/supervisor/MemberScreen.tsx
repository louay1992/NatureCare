// A marketer's file, full screen: contact, figures by period, the supervisor's share of her orders, her orders with
// their customers, and the supervisor's decisions on her (accept or refuse, stop or restart, promote as team deputy,
// move to another of her teams). Every action waits for the server's answer and says the outcome on the same screen.
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { ChartNoAxesCombined, Gift, Settings2, ClipboardList, Crown, MoveLeft, RefreshCw } from "lucide-react-native";
import { ScreenTransition, Segmented, SlideToConfirm, StatePanel } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { formatDate, isolateLtr } from "../../design/format";
import { font, radius, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { useReducedMotionSetting } from "../../design/motion";
import { supervisor, dayTime, DEPUTY_RATES, type DeputyPreview, type DeputyRatePreview, type DeputyState, type TransferCheck } from "./data";
import { deputyActions } from "./earningsView";
import { confirmDecision, moveMember, reasonProblem, transferBlock, REASON_MAX, type Decision } from "./memberActions";
import { decisionTarget, fileChanged, modeAfterRefresh, modeAfterRefusal, moveSeen, openDecision, openMove, refusalNotice, type MemberMode } from "./memberDraft";
import { useLoad } from "./useLoad";
import { deputyEstimateLines, deputyPreviewNote, rateRequested, rateSettled, rateShown, type RatePreviews } from "./ratePreview";
import { deputyConfirmBlock, deputyOutcome, removalOutcome, type DeputyOutcome } from "./deputyDecision";
import { moneyWait, moveNotice, pendingMoney, pendingWait, sendingChanged, type MoneyCard, type Sending } from "./moneyDraft";
import { useWebBack } from "../web/history";
import { MemberContact } from "./MemberContact";
import { MemberLevel, MemberOrders } from "./MemberViews";
import { Performance, TeamRecord } from "./TeamRecords";
import { TeamChat } from "../storefront/TeamChat";
import { TransferOrders } from "./TransferOrders";
import { TeamChoices } from "./TeamPicker";
import { RewardCard } from "./RewardCard";
import { VoucherCard } from "./VoucherCard";
import { ListCard, Line, Loading, Problem, ScreenHeader, ShareRow, StatusPill, message, money } from "./parts";

const decisionText: Record<Decision, { title: string; body: string; confirm: string }> = {
  refuse: { title: "سبب الرفض", body: "يصلها السبب مع القرار.", confirm: "تأكيد الرفض" },
  stop: { title: "سبب الإيقاف", body: "لا تستطيع إنشاء طلبات حتى تعيدي تفعيلها. طلباتها المفتوحة تكمل طريقها.", confirm: "تأكيد الإيقاف" },
  restart: { title: "سبب إعادة التفعيل", body: "تعود إلى إنشاء الطلبات فور الحفظ، ويُحفظ السبب في سجلها. إن كانت الإدارة من أوقفها فإعادتها للإدارة.", confirm: "تأكيد إعادة التفعيل" },
  removeDeputy: { title: "إنهاء النيابة الآن", body: "ينتهي المنصب فوراً. الطلبات التي أُنشئت قبل الآن تحتفظ بحصتها وتُدفع عند التسليم.", confirm: "تأكيد إنهاء النيابة" },
};

export function MemberScreen({ id, intent, onBack, onChanged, hidden, initialPeriod = 30, density }: {
  initialPeriod?: 7 | 30 | 90; density?: "compact" | "detailed"; id: string; intent?: "reward" | "report"; onBack: () => void; onChanged: () => void; hidden: boolean }) {
  const palette = usePalette();
  const notify = useNotify();
  const haptics = useKitHaptics();
  const profile = useLoad(() => supervisor.profile(id), id);
  const [panel, setPanel] = useState<"report" | "orders" | "operations" | null>(intent === "report" ? "report" : null);
  const [orderId, setOrderId] = useState<string>();
  const returnFromPanel = useCallback(() => {
    if (orderId) setOrderId(undefined);
    else if (intent === "report") onBack();
    else setPanel(null);
    return true;
  }, [intent, orderId, onBack]);
  const nested = !!(panel || orderId);
  // Which way the last move inside her file went: closing an order or a panel is a step back, so the view it uncovers
  // (the panel, or the file) comes in from the right, as the order and the panel came in from the left.
  const [nest, setNest] = useState({ panel, orderId, back: 0, closed: false });
  if (nest.panel !== panel || nest.orderId !== orderId) {
    const closed = (!!nest.orderId && !orderId) || (!!nest.panel && !panel);
    setNest({ panel, orderId, back: closed ? nest.back + 1 : nest.back, closed });
  }
  useWebBack(nested && (intent !== "report" || !!orderId), returnFromPanel);
  useEffect(() => {
    if (!nested) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", returnFromPanel);
    return () => sub.remove();
  }, [nested, returnFromPanel]);
  const [rewards, setRewards] = useState(intent === "reward");
  const [type, setType] = useState<"cash" | "voucher">();
  const [managing, setManaging] = useState(false);
  const cashForm = useCallback((open: boolean) => setType(old => open ? "cash" : old === "cash" ? undefined : old), []);
  const voucherForm = useCallback((open: boolean) => setType(old => open ? "voucher" : old === "voucher" ? undefined : old), []);
  const [chat, setChat] = useState<string>();
  const [period, setPeriod] = useState<"7" | "30" | "90">(`${initialPeriod}`);
  // The form as opened; what is shown is what her latest file still allows (memberDraft.ts).
  const [opened, setMode] = useState<MemberMode>({ k: "view" });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [rate, setRate] = useState<number>(20);
  // Previews by rate, each tied to its latest request (ratePreview.ts): picking a rate again waits for its new answer,
  // and the slide is enabled only on that answer.
  const [previews, setPreviews] = useState<RatePreviews<DeputyPreview | DeputyRatePreview>>({});
  const asked = useRef(0);
  const checkSequence = useRef(0);
  const [target, setTarget] = useState<string>();
  const [check, setCheck] = useState<{ team: string; result?: TransferCheck; error?: string }>();
  // One operation id per decision, kept through retries of that decision and renewed once the server has recorded it.
  const [key, setKey] = useState(() => randomUUID());
  // Each outcome (a success or a refusal) brings its message, at the top of her file, wholly into view: a decision is
  // confirmed far down the page (NC355-47). Without motion when she asked for less.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const reduced = useReducedMotionSetting();
  useEffect(() => { if (rewards) scroll.current?.scrollTo({y:0,animated:!reduced}); }, [rewards,reduced]);
  useEffect(() => {
    if (opened.k === "promote" || opened.k === "rate") scroll.current?.scrollTo({ y: 0, animated: !reduced });
  }, [opened.k, reduced]);
  const [outcome, setOutcome] = useState(0);
  useEffect(() => { if (outcome) scroll.current?.scrollTo({ y: 0, animated: !reduced }); }, [outcome, reduced]);
  // Sends closed on this screen: each makes both balance previews stale (NC355-95). A send in flight or unresolved in
  // one card holds the other until it closes.
  const [funds, setFunds] = useState(0);
  const sendingNow = useRef<Sending>({ reward: false, voucher: false });
  const [sending, setSending] = useState<Sending>({ reward: false, voucher: false });
  const onSending = useCallback((card: MoneyCard, open: boolean) => {
    const { next, ended } = sendingChanged(sendingNow.current, card, open);
    if (next === sendingNow.current) return;
    sendingNow.current = next; setSending(next);
    if (ended) setFunds((n) => n + 1);
  }, []);
  // The money cards mount only once this phone's unconfirmed rewards and vouchers are read, so a card never starts on a
  // fresh id over a kept one (NC355-99).
  const pendingStatus = useSyncExternalStore(pendingMoney.subscribe, pendingMoney.status);
  const rewardSending = useCallback((open: boolean) => onSending("reward", open), [onSending]);
  const voucherSending = useCallback((open: boolean) => onSending("voucher", open), [onSending]);
  // The move this screen recorded last, said against her file as read after it (NC355-93).
  const [moved, setMoved] = useState<{ team: string; teamName: string; name: string }>();

  const run = async (work: () => Promise<unknown>, success: string, move?: { team: string; teamName: string; name: string }) => {
    if (busy) return;
    setBusy(true); setError(""); setMoved(undefined);
    try {
      await work();
      notify(true); setDone(move ? "" : success); setMoved(move); setMode({ k: "view" }); setReason(""); setPreviews({}); setCheck(undefined); setTarget(undefined);
      setOutcome((n) => n + 1);
      setKey(randomUUID());
      profile.reload(); onChanged();
    } catch (problem) {
      // Her file is read again on any refusal; a form opened on a file that changed since closes (NC355-92).
      const text = message(problem);
      notify(false); setDone(""); setError(text); setMode((cur) => modeAfterRefusal(cur, text)); setOutcome((n) => n + 1);
      profile.reload();
    } finally { setBusy(false); }
  };
  // A deputy decision is read back before anything is announced (deputyDecision.ts): its operation id is spent either way,
  // and a term cancelled or ended since (a transfer meanwhile) is reported as such, over her refreshed file.
  const settle = async (work: () => Promise<DeputyOutcome>) => {
    if (busy) return;
    setBusy(true); setError(""); setMoved(undefined);
    try {
      const outcome = await work();
      notify(outcome.ok); setDone(outcome.ok ? outcome.message : ""); setError(outcome.ok ? "" : outcome.message); setOutcome((n) => n + 1);
      setMode({ k: "view" }); setPreviews({}); setKey(randomUUID());
      profile.reload(); onChanged();
    } catch (problem) {
      // Her file is read again, so a decision asked again (NC355-86) is confirmed on what is in force now.
      const text = message(problem);
      notify(false); setDone(""); setError(text); setMode((cur) => modeAfterRefusal(cur, text)); setOutcome((n) => n + 1); profile.reload();
    } finally { setBusy(false); }
  };
  // A promotion previews her share of the team's supervision; a rate change previews the new rate against the current one
  // (supervisor_deputy_rate_preview), both on the gross supervision of the last 30 days.
  const loadPreview = (value: number, kind: "promote" | "rate") => {
    const req = ++asked.current;
    setRate(value); setError("");
    setPreviews((all) => rateRequested(all, value, req));
    (kind === "rate" && m ? supervisor.deputyRatePreview(m.team_id, value) : supervisor.deputyPreview(id, value))
      .then((p: DeputyPreview | DeputyRatePreview) => setPreviews((all) => rateSettled(all, value, req, { value: p })),
      (p) => setPreviews((all) => rateSettled(all, value, req, { error: message(p) })));
  };
  // The move's check for the team she picked: the open orders that block it and the target's room, re-read on demand.
  const loadCheck = (team: string) => {
    const sequence = ++checkSequence.current;
    const source = profile.data?.team_id;
    setTarget(team); setCheck({ team }); setError("");
    supervisor.transferCheck(id, team).then(result => {
      // A slow answer for A must not replace the newer check after A → B → A.
      if (sequence !== checkSequence.current) return;
      if (result.member_id !== id || result.from_team !== source || result.to_team !== team) {
        setCheck({ team, error: "تغيّر الفريق. حدّثي ملف المسوّقة وراجعي النقل من جديد." });
        profile.reload();
        return;
      }
      setCheck({ team, result });
    }, p => { if (sequence === checkSequence.current) setCheck({ team, error: message(p) }); });
  };

  if (profile.error && !profile.data) return <View style={{ flex: 1 }}><ScreenHeader title="ملف المسوّقة" onBack={onBack} /><Problem message={profile.error} retry={profile.reload} /></View>;
  const m = profile.data;
  if (!m) return <View style={{ flex: 1 }}><ScreenHeader title="ملف المسوّقة" onBack={onBack} /><Loading label="جارٍ تحميل الملف" count={3} /></View>;
  const p = m.periods?.[period] ?? { count: 0, value: 0 };
  const deputy = m.deputy;
  const result = target && check?.team === target ? check.result : undefined;
  const block = result ? transferBlock(result) : "";
  const shown = rateShown(previews, rate);
  const preview = shown.value;
  const stale = deputyConfirmBlock(preview, { id, team_id: m.team_id });
  const { mode, dropped } = modeAfterRefresh(opened, m);
  // After a refusal her file is read again, and a decision opens only on the file that read brings (NC355-92): while it is
  // read, or when that read failed, they wait. A read after a decision went through leaves them as they are.
  const fileReady = !profile.error && !(profile.loading && !!error);
  // The money cards wait on every read of her file and while the other card's send is open (NC355-94/95): after a change
  // of file, and after a reward or voucher has moved her balance, they go on what that read and a new quote bring.
  const moneyState = { loading: profile.loading, error: profile.error, sending };
  const movedNow = moved && moveNotice(moved, { team_id: m.team_id, team: m.team, loading: profile.loading, error: profile.error });
  const showRewards = m.status === "approved" && (rewards || sending.reward || sending.voucher);
  const hasHistory = m.status === "approved" || m.status === "suspended";
  const periodPicker = <Segmented label="فترة الأرقام" value={period} onChange={setPeriod}
            options={[{ key: "7", label: "7 أيام" }, { key: "30", label: "30 يوماً" }, { key: "90", label: "90 يوماً" }]} />;
  return (
    <View style={{ flex: 1 }}>
      {hasHistory && orderId && <ScreenTransition kind="forward">
        <TeamRecord team={m.team_id} id={orderId} order hidden={hidden} back={returnFromPanel}
          profile={returnFromPanel} manage={returnFromPanel} />
      </ScreenTransition>}
      {hasHistory && panel && <View style={{ flex: 1, display: orderId ? "none" : "flex" }}>
        <ScreenTransition kind={nest.closed ? "back" : "forward"} transitionKey={nest.closed ? `${panel}:${nest.back}` : panel}>
          {panel === "orders"
            ? <MemberOrders key={m.id + m.team_id} profile={m} hidden={hidden} density={density} onBack={returnFromPanel} />
            : <>
              <ScreenHeader title="تقرير المسوّقة" subtitle={m.name + " · " + m.team} onBack={returnFromPanel} />
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}>
                <Performance member={m.id} team={m.team_id} days={Number(period)} hidden={hidden} openOrder={setOrderId}
                  periodControl={periodPicker} initialTab={panel === "operations" ? "operations" : undefined} />
              </ScrollView>
            </>}
        </ScreenTransition>
      </View>}
      <ScreenTransition kind="back" transitionKey={nest.back} initial={false} style={{ display: nested && hasHistory ? "none" : "flex" }}>
      <ScreenHeader title={m.name} subtitle={`${m.team}${m.province ? " · " + m.province : ""}`} onBack={onBack} testID="member-title"
        trailing={<StatusPill status={m.status} member />} />
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
        {!!done && <Banner tone="success" message={done} />}
        {movedNow && <View testID="member-moved"><Banner tone={movedNow.tone} message={movedNow.message} /></View>}
        {!!error && <Banner tone={fileChanged(error) ? "warning" : "danger"} message={refusalNotice(error, profile)} />}
        {dropped && !error && <Banner tone="warning" message="تغيّر ملفها منذ فتحتِ القرار، فأُغلق دون إرسال. راجعيه ثم ابدئي من جديد." />}
        {!!profile.error && (
          <View style={{ gap: space.xs }} testID="member-refresh-failed">
            <Banner tone="warning" message={`تعذّر تحديث ملفها، فالقرارات تنتظر قراءته من جديد. ${profile.error}`} />
            <Button small variant="secondary" title="إعادة المحاولة" testID="member-refresh-retry" onPress={profile.reload} />
          </View>
        )}

        {!showRewards && mode.k !== "promote" && mode.k !== "rate" && <>
          <ListCard>
            <MemberContact key={m.id + m.phone} phone={m.phone} name={m.name} ready={fileReady}
              chat={m.status === "approved" ? () => setChat(m.team_id) : undefined} />
            {chat === m.team_id && m.status === "approved" && <TeamChat key={m.id} member={m.id} team={chat} close={() => setChat(undefined)} />}
            {m.joined_at && <Txt kind="caption" tone="faint">{`انضمّت ${formatDate(m.joined_at)}`}</Txt>}
            {m.balance !== null && <Line label="رصيدها" value={hidden ? "••••" : money(m.balance)} />}
          </ListCard>

          {hasHistory && <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]}>
            <View style={{ flexBasis: 128, flexGrow: 1 }}>
              <Button title="كل الطلبات" variant="secondary" small disabled={!fileReady} icon={ClipboardList}
                onPress={() => setPanel("orders")} testID="member-orders" />
            </View>
            <View style={{ flexBasis: 128, flexGrow: 1 }}>
              <Button title="تقرير الأداء" variant="secondary" small disabled={!fileReady} icon={ChartNoAxesCombined}
                onPress={() => setPanel("report")} testID="member-compare" />
            </View>
          </View>}
          <MemberLevel profile={m} />
          {periodPicker}
          <ListCard testID="member-figures">
            <Line label="طلباتها" value={String(p.count)} strong />
            <Line label="قيمة منتجاتها" value={hidden ? "••••" : money(p.value)} />
            <Line label="حصتي من طلباتها (كل الوقت)" value={hidden ? "••••" : money(m.my_share)} tone="success" />
          </ListCard>

          {hasHistory && <Button title="سجل مكافآتها" small variant="ghost" icon={Gift}
            disabled={!fileReady} onPress={() => setPanel("operations")} testID="member-reward-history" />}
        </>}

        {deputy && !showRewards && (
          <ListCard testID="member-deputy">
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <Crown size={18} color={palette.goldInk} aria-hidden />
              <Txt kind="body" style={{ fontWeight: "700" }}>{deputy.state !== "pending" ? "نائبة الفريق" : deputy.kind === "rate" ? "تغيير نسبة ينتظر السريان" : "ترقية تنتظر السريان"}</Txt>
            </View>
            <Txt kind="small" testID="member-deputy-rate">{deputy.state !== "pending" ? `تأخذ ${deputy.rate}% من حصتكِ في الإشراف على طلبات الفريق الجديدة`
              : deputy.kind === "rate" ? `النسبة الجديدة ${deputy.rate}% تسري ${dayTime(deputy.effective_at)}. حتى ذلك تبقى النسبة الحالية، والطلبات السابقة تحتفظ بحصتها.`
              : `بنسبة ${deputy.rate}% تسري ${dayTime(deputy.effective_at)}`}</Txt>
            {deputy.state === "pending"
              ? <View style={{ flexDirection: "row-reverse", gap: space.sm, flexWrap: "wrap" }}>
                  <Button variant="ghost" title={deputy.kind === "rate" ? "إلغاء تغيير النسبة" : "إلغاء الترقية قبل سريانها"} loading={busy} testID="deputy-cancel"
                    onPress={() => run(() => supervisor.deputyCancel(deputy.id), deputy.kind === "rate" ? "أُلغي تغيير النسبة؛ تبقى النسبة الحالية." : "أُلغيت الترقية قبل سريانها.")} />
                  {/* A waiting rate change has an active deputy behind it: the post can end now without cancelling first. */}
                  {deputyActions(deputy).includes("remove") && mode.k === "view" &&
                    <Button small variant="danger" title="إنهاء النيابة الآن" testID="deputy-remove" disabled={!fileReady} onPress={() => { setReason(""); setMode(openDecision("removeDeputy", m)); }} />}
                </View>
              : mode.k === "view" && <View style={{ flexDirection: "row-reverse", gap: space.sm, flexWrap: "wrap" }}>
                  <Button small variant="secondary" title="تغيير النسبة" testID="deputy-rate-change" disabled={!fileReady}
                    onPress={() => { const next = DEPUTY_RATES.find((r) => r !== Number(deputy.rate)) ?? 20; setPreviews({}); setMode({ k: "rate" }); loadPreview(next, "rate"); }} />
                  <Button small variant="danger" title="إنهاء النيابة" testID="deputy-remove" disabled={!fileReady} onPress={() => { setReason(""); setMode(openDecision("removeDeputy", m)); }} />
                </View>}
          </ListCard>
        )}

        {/* Decisions: one at a time, each with what it changes in words before it is sent. */}
        {mode.k === "view" && (
          <View style={{ gap: space.sm }}>
            {m.status === "pending" && <>
              <Button title="قبول في الفريق" loading={busy} testID="member-approve" disabled={!fileReady} onPress={() => run(() => supervisor.decide(id, true, ""), `انضمّت ${m.name} إلى فريقكِ.`)} />
              <Button variant="ghost" title="رفض الطلب" testID="member-refuse" disabled={!fileReady} onPress={() => { setReason(""); setMode(openDecision("refuse", m)); }} />
            </>}
            {m.status === "approved" && <>
              {!showRewards && <Button icon={Gift} title="إرسال مكافأة" testID="member-rewards" onPress={() => setRewards(true)} />}
              <View style={{ display: showRewards ? "flex" : "none", gap: space.md }}>
              {showRewards && !type && <ScreenTransition kind="riseIn" fill={false} style={{ gap: space.xs }}>
                <Txt kind="heading" accessibilityRole="header">اختاري نوع المكافأة</Txt>
                <Txt kind="small" tone="soft">راجعي المبلغ ورصيدكِ قبل تأكيد الإرسال.</Txt>
              </ScreenTransition>}
              {/* The money actions go on her file as on screen, and wait while it is read again (NC355-94). */}
              {pendingStatus === "ready" ? <>
                <RewardCard key={`reward:${id}`} member={id} name={m.name} hidden={hidden} onRewarded={() => { profile.reload(); onChanged(); }}
                  seen={{ team: m.team_id, revision: m.revision ?? null }} wait={moneyWait("reward", moneyState)} onFileChanged={profile.reload}
                  funds={funds} onSending={rewardSending} onForm={cashForm} otherOpen={type === "voucher"} />
                <VoucherCard key={`voucher:${id}`} member={id} name={m.name} hidden={hidden} onSent={() => { profile.reload(); onChanged(); }}
                  seen={{ team: m.team_id, revision: m.revision ?? null }} wait={moneyWait("voucher", moneyState)} onFileChanged={profile.reload}
                  funds={funds} onSending={voucherSending} onForm={voucherForm} otherOpen={type === "cash"} />
              </> : (
                <View style={{ gap: space.xs }} testID="money-pending-wait">
                  {pendingStatus === "failed"
                    ? <><Banner tone="warning" message={pendingWait(pendingStatus)} />
                        <Button small variant="secondary" title="إعادة المحاولة" testID="money-pending-retry" onPress={pendingMoney.retry} /></>
                    : <Txt kind="caption" tone="faint">{pendingWait(pendingStatus)}</Txt>}
                </View>
              )}
              {!type && <Button title="العودة إلى الملف" variant="ghost" disabled={sending.reward || sending.voucher}
                testID="member-rewards-close" onPress={() => setRewards(false)} />}
              </View>
            </>}
            {!showRewards && (m.status === "approved" || m.status === "suspended") && <Button icon={Settings2} title={managing ? "إغلاق إدارة العضوية" : "إدارة العضوية"}
              testID="member-management" variant="ghost" disabled={sending.reward || sending.voucher} onPress={() => setManaging(!managing)} />}
            {!showRewards && managing && <ScreenTransition kind="riseIn" fill={false} style={{ gap: space.sm }}>
            {m.status === "approved" && <>
              {!deputy && <Button variant="secondary" title="ترقيتها نائبةً للفريق" icon={Crown} testID="member-promote" disabled={!fileReady} onPress={() => { setMode({ k: "promote" }); loadPreview(rate, "promote"); }} />}
              <Button variant="ghost" title="إيقافها مؤقتاً" testID="member-stop" disabled={!fileReady} onPress={() => { setReason(""); setMode(openDecision("stop", m)); }} />
            </>}
            {(m.status === "approved" || m.status === "suspended") && m.move_to.length > 0 && <Button variant="secondary" title="نقلها إلى فريق آخر" icon={MoveLeft} testID="member-move" disabled={!fileReady || busy} onPress={() => { setReason(""); setCheck(undefined); setTarget(undefined); setMode(openMove(m, randomUUID())); }} />}
            {m.status === "suspended" && <Button title="إعادة تفعيلها" testID="member-restart" disabled={!fileReady} onPress={() => { setReason(""); setMode(openDecision("restart", m)); }} />}
            </ScreenTransition>}
          </View>
        )}
        {(mode.k === "refuse" || mode.k === "stop" || mode.k === "restart" || mode.k === "removeDeputy") && (() => {
          const kind = mode.k;
          const target = decisionTarget(mode, id);
          const words = decisionText[kind];
          return (
            <ListCard testID={`member-decision-${kind}`}>
              <Txt kind="body" style={{ fontWeight: "700" }}>{words.title}</Txt>
              <Txt kind="small" tone="soft">{words.body}</Txt>
              <Field label={kind === "removeDeputy" ? "السبب (اختياري)" : "السبب"} value={reason} onChangeText={setReason} testID="member-reason"
                multiline maxLength={REASON_MAX} />
              <Button variant={kind === "refuse" || kind === "restart" ? "primary" : "danger"} loading={busy} testID="member-confirm" title={words.confirm}
                disabled={kind !== "removeDeputy" && !!reasonProblem(reason)}
                onPress={() => kind === "removeDeputy"
                  ? settle(async () => removalOutcome(await confirmDecision(supervisor, kind, target, reason) as DeputyState, id))
                  : run(() => confirmDecision(supervisor, kind, target, reason),
                    kind === "refuse" ? "رُفض الطلب وأُبلغت بالسبب." : kind === "stop" ? `أُوقفت ${m.name}.` : `عادت ${m.name} إلى العمل.`)} />
              <Button variant="ghost" title="تراجع" onPress={() => { setMode({ k: "view" }); setError(""); }} />
            </ListCard>
          );
        })()}
        {(mode.k === "promote" || (mode.k === "rate" && deputy)) && (
          <ListCard testID={mode.k === "promote" ? "deputy-promote" : "deputy-rate"}>
            <Txt kind="body" style={{ fontWeight: "700" }}>{mode.k === "promote" ? `ترقية ${m.name} نائبةً للفريق` : `تغيير نسبة ${m.name}`}</Txt>
            <Txt kind="small" tone="soft">{mode.k === "promote"
              ? "تأخذ نسبة من حصتكِ أنتِ في الإشراف، على الطلبات التي تُنشأ بعد 24 ساعة من الحفظ. لا تمسّ ربح المسوّقات ولا الإدارة."
              : `النسبة الحالية ${deputy?.rate}% تبقى على كل طلب يُنشأ قبل سريان الجديدة بعد 24 ساعة من الحفظ، والطلبات السابقة تحتفظ بحصتها.`}</Txt>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
              {DEPUTY_RATES.filter((r) => mode.k === "promote" || r !== Number(deputy?.rate)).map((r) =>
                <Chip key={r} title={`${r}%`} active={rate === r} radio onPress={() => loadPreview(r, mode.k === "rate" ? "rate" : "promote")} testID={`deputy-rate-${r}`} />)}
            </View>
            {preview ? (
              <View style={{ gap: 4 }} testID="deputy-preview">
                <Line label="من كل 1000 من حصتكِ" value={money(preview.per_1000)} strong />
                <Txt kind="caption" tone="faint">تقدير على إشراف الفريق في آخر 30 يوماً</Txt>
                {deputyEstimateLines(preview).map((line) => <Line key={line.label} label={line.label} value={hidden ? "••••" : money(line.value)} />)}
                <Line label="تسري" value={dayTime(preview.effective_at)} />
                {!!deputyPreviewNote(preview) && <Txt kind="caption" tone="soft">{deputyPreviewNote(preview)}</Txt>}
              </View>
            ) : shown.error ? (
              <View style={{ gap: 4 }} testID="deputy-preview-error">
                <Banner tone="danger" message={shown.error} />
                <Button small variant="ghost" title="إعادة المعاينة" onPress={() => loadPreview(rate, mode.k === "rate" ? "rate" : "promote")} testID="deputy-preview-retry" />
              </View>
            ) : <Txt kind="caption" tone="faint" testID="deputy-preview-pending">جارٍ حساب المعاينة…</Txt>}
            {!!stale && (
              <View style={{ gap: 4 }} testID="deputy-preview-stale">
                <Banner tone="warning" message={stale} />
                <Button small variant="secondary" title="إعادة المعاينة" onPress={() => loadPreview(rate, mode.k === "rate" ? "rate" : "promote")} testID="deputy-preview-again" />
              </View>
            )}
            <SlideToConfirm label={mode.k === "promote" ? "اسحبي لتأكيد الترقية" : "اسحبي لتأكيد النسبة الجديدة"}
              accessibilityLabel={mode.k === "promote" ? "تأكيد ترقية النائبة" : `تأكيد نسبة ${rate}% لنائبة الفريق`} busyLabel="جارٍ الحفظ…"
              doneLabel={mode.k === "promote" ? "حُفظت الترقية" : "حُفظت النسبة"} disabled={!shown.ready || !!stale || busy} busy={busy} onHaptic={haptics} testID="deputy-slide"
              onConfirm={() => {
                if (!preview || stale) return;
                const kind = mode.k === "promote" ? "promote" : "rate";
                const reviewed = { team_id: preview.team_id, member_id: preview.member_id };
                void settle(async () => deputyOutcome(kind, kind === "promote"
                  ? await supervisor.deputyPromote(key, id, rate, preview.team_id)
                  : await supervisor.deputyRate(key, preview.team_id, rate, "term_id" in preview ? preview.term_id : ""), reviewed, dayTime));
              }} />
            <Button variant="ghost" title="تراجع" onPress={() => { setMode({ k: "view" }); setError(""); }} />
          </ListCard>
        )}
        {mode.k === "move" && (
          <ScreenTransition kind="expand" fill={false}>
            <ListCard testID="member-move-card">
              <View style={[rtlRow, { gap: space.md }]}>
                <View style={{ padding: space.md, borderRadius: radius.md, backgroundColor: palette.brandSoft }}>
                  <MoveLeft color={palette.brand} size={22} aria-hidden />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt kind="body" style={{ fontFamily: font.bold }} accessibilityRole="header">نقل {m.name}</Txt>
                  <Txt kind="small" tone="soft">من «{m.team}»</Txt>
                </View>
              </View>
              <Txt kind="small" tone="soft">تبقى طلباتها السابقة وحقوقها المالية مع فريق المنشأ. يجب إغلاق الطلبات المفتوحة قبل النقل.</Txt>
              {!!deputy && <Banner tone="warning" message="ينتهي دورها كنائبة أو تُلغى ترقيتها المعلّقة عند النقل." />}
              {m.status === "suspended" && <Banner tone="info" message="تبقى عضويتها موقوفة بعد النقل." />}
              <Txt kind="body" style={{ fontFamily: font.bold }}>إلى أي فريق؟</Txt>
              <TeamChoices label="الفريق الجديد" testID="move-team" value={target} disabled={busy || !fileReady}
                teams={m.move_to.map(t => ({ ...t, testID: `move-${t.name}` }))} onChange={loadCheck} />
              {target && check?.team === target && (
                  <View style={{ gap: space.sm }} testID="move-check">
                    {!result && !check.error && <Txt kind="caption" tone="faint">جارٍ فحص طلباتها المفتوحة ومكان الفريق…</Txt>}
                    {!!check.error && <Banner tone="danger" message={check.error} />}
                    {result && <ScreenTransition kind="fade" fill={false} style={{ gap: space.sm }}>
                      <Line label="الفريق الجديد" value={m.move_to.find(t => t.id === target)?.name ?? ""} strong />
                      <Line label="المفعّلات في الفريق الهدف" value={isolateLtr(result.target_active + " / " + result.capacity)} />
                      {!!block && <Banner tone="warning" message={block} />}
                      {!block && <Line label="المفعّلات بعد النقل" value={isolateLtr((result.target_active + Number(result.counts_toward_cap)) + " / " + result.capacity)} tone="success" />}
                      {!!result.open_orders.length && <TransferOrders member={id} orders={result.open_orders} hidden={hidden}
                        recheck={() => loadCheck(target)} />}
                    </ScreenTransition>}
                    {(!!block || !!check.error) && <Button small variant="secondary" icon={RefreshCw} title="إعادة الفحص" testID="move-recheck" disabled={busy} onPress={() => loadCheck(target)} />}
                  </View>
              )}
              <Field label="سبب النقل" value={reason} onChangeText={setReason} testID="move-reason" editable={!busy} multiline maxLength={REASON_MAX} hint="3 أحرف على الأقل" />
              <Button title="نقلها الآن" loading={busy} testID="member-move-confirm"
                disabled={!fileReady || profile.loading || !target || check?.team !== target || !check.result || !!transferBlock(check.result) || !!reasonProblem(reason)}
                onPress={() => target && run(() => moveMember(supervisor, mode.key, id, target, reason, moveSeen(mode)), "",
                  { team: target, teamName: m.move_to.find((t) => t.id === target)?.name ?? "", name: m.name })} />
              <Button variant="ghost" title="تراجع" disabled={busy} onPress={() => { ++checkSequence.current; setMode({ k: "view" }); setError(""); }} />
            </ListCard>
          </ScreenTransition>
        )}

        {!showRewards && <>
        <Txt kind="heading" accessibilityRole="header">طلباتها الأخيرة</Txt>
        {m.orders.length === 0 ? <StatePanel title="لا طلبات بعد" body="أول طلب لها يظهر هنا مع زبونه وحصتكِ منه." /> : m.orders.map((o) => (
          <ListCard key={o.id} testID={`member-order-${o.order_no}`}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
              <Txt kind="body" selectable style={{ fontWeight: "700" }} numeric>{`#${o.order_no}`}</Txt>
              <StatusPill status={o.status} />
            </View>
            <Txt kind="small" tone="soft">{`${o.customer} · ${o.customer_phone}`}</Txt>
            <Line label="قيمة المنتجات" value={hidden ? "••••" : money(o.items_total)} />
            <ShareRow row={o} hidden={hidden} />
          </ListCard>
        ))}
        </>}
      </ScrollView>
      </ScreenTransition>
    </View>
  );
}
