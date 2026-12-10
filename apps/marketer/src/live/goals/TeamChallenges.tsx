// «تحديات فريقي» · the team challenges a marketer can see and join, inside «أهدافي» (goals/motion.ts rows 11, 14 and
// 16–19). The supervisor pays the prize; joining is her own choice and costs nothing.
//
// What the section stands on:
// - While the first read is pending, the Plus gallery holds its place. An account with the section off, or no visible
//   challenges, sees the empty state once that read completes.
// - Joining, leaving and every figure are the server's. Her chip enters the row and «صار إلكِ مكان معنا» appears only
//   after the server answered; a lost connection keeps the sheet, and asking again cannot join twice.
// - The clock is coarse (it changes at most once a minute) and is never a live region.
// - A share is «نصيب تقديري» until the ledger holds it. The payout scene plays once per challenge per phone, only from
//   an answer the server gave in this visit, and never while another scene owns the screen.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CircleCheck, Flag, Hourglass, Leaf, ReceiptText } from "lucide-react-native";
import { Celebration, MeaningBadge, StatePanel, Timeline, useToast, type Meaning } from "@naturecare/ui";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { formatAmount, formatMoney, formatQty } from "../../design/format";
import { useSound } from "../../sound/SoundProvider";
import { useNotify } from "../../design/Feedback";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { AnimatedChevron, Collapsible, tabular } from "../storefront/ClubParts";
import { maskMoney } from "../storefront/club";
import { rtlRow, Sheet } from "../storefront/controls";
import { useCoversScene } from "../plus/ambience/screen";
import { vault } from "../vault";
import { joinChallenge, leaveChallenge } from "./api";
import {
  challengeAmount, challengeClock, challengeGoalLine, damascusMoment, ESTIMATE_NOTE, marketerCards, membersLine, myPart, outcomeLine, receiptLines, sponsorLine, trackLine,
  termsLines, type Challenge,
} from "./challenge";
import { PrizeArt } from "./ChallengeArt";
import {
  ChallengeHead, ClockLine, Fact, GoalRow, IconLine, loadChallengesPage, Members, Moments, PrizeBlock, problemOf, serverNow, SheetHeading, TeamTrack, TermsList,
  useStacked, type Problem,
} from "./ChallengeParts";
import { GoalDeck, type GoalPreview } from "./GoalDeck";
import { GoalGalleryWaiting } from "./GoalGalleryWaiting";
import type { GoalBrowse } from "./GoalsHome";
import { teamGoalMeter } from "./goalViews";
import { useResource } from "./useResource";

export type TeamChallengesProps = {
  owner: string;
  hidden: boolean;
  now: number;
  /** Changes when the screen around it was refreshed. */
  refreshKey: number;
  /** Another scene owns the screen: a payout scene waits for it to end. */
  quiet: boolean;
  browse: GoalBrowse;
};

/** Payout scenes already shown (or found shown on this phone) in this app session. */
const paidSeen = new Set<string>();
const paidKey = (owner: string, id: string) => `challenge.paid.${owner}.${id}`;

export function TeamChallenges({ owner, hidden, now: phoneNow, refreshKey, quiet, browse }: TeamChallengesProps) {
  const resource = useResource("challenges", owner, loadChallengesPage, refreshKey);
  const { data: page, accept, refresh } = resource;
  const now = serverNow(phoneNow);
  const notify = useNotify();
  const sound = useSound();
  const palette = usePalette();
  const toast = useToast();
  const [joinFor, setJoinFor] = useState<string | null>(null);
  const [detailsFor, setDetailsFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // The challenge whose chip is arriving now (set only from the server's answer to a join).
  const [entered, setEntered] = useState<string | null>(null);
  const [scene, setScene] = useState<{ challenge: Challenge; visible: boolean } | null>(null);
  // Its sheets and the payout scene hold the seasonal scene on the Plus card behind them.
  useCoversScene(!!joinFor || !!detailsFor || !!scene);
  const running = useRef(false);
  const mounted = useRef(true);
  const joined = useRef<Challenge | null>(null);
  const closeJoin = useRef<(() => void) | null>(null);
  const closeDetails = useRef<(() => void) | null>(null);
  const joinAfterDetails = useRef<string | null>(null);
  // The sheet to close once the write is no longer in flight (a busy sheet does not close under her finger).
  const closing = useRef<"join" | "details" | null>(null);
  useEffect(() => {
    if (busy || !closing.current) return;
    const which = closing.current;
    closing.current = null;
    (which === "join" ? closeJoin : closeDetails).current?.();
  }, [busy]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const replace = useCallback((next: Challenge) => accept((current) => ({ ...current, challenges: current.challenges.map((c) => (c.id === next.id ? next : c)) })), [accept]);

  // The payout scene (row 19): the page came from the server in this visit, her share is paid, nothing else owns the
  // screen, and this phone has not shown it before.
  const playing = !!scene;
  useEffect(() => {
    if (quiet || playing || !page?.enabled || resource.stale || resource.fresh === 0) return;
    const paid = page.challenges.find((c) => c.state === "settled" && c.my?.share_state === "paid" && !paidSeen.has(paidKey(owner, c.id)));
    if (!paid) return;
    let current = true;
    void vault.get<boolean>(paidKey(owner, paid.id)).then((seen) => seen ?? vault.get<boolean>("challenge.paid." + paid.id)).then((seen) => {
      if (!current) return;
      if (seen) { paidSeen.add(paidKey(owner, paid.id)); return; }
      setScene({ challenge: paid, visible: true });
    }).catch(() => {
      // The phone cannot say whether it was shown: it is not played, the receipt card says it all.
    });
    return () => { current = false; };
  }, [quiet, playing, page, resource.stale, resource.fresh, owner]);

  if (page === undefined) {
    return resource.error ? <StatePanel tone="problem" icon={<Flag size={28} color={palette.danger} />} title="تعذّر تحميل أهداف الفريق"
      action={<Button title="إعادة المحاولة" small onPress={refresh} />} testID="team-goals-error" />
      : <GoalGalleryWaiting layout={browse.layout} testID="team-goals-loading" label="جارٍ تحميل أهداف الفريق" />;
  }
  const empty = <StatePanel icon={<Flag size={28} color={palette.brand} />} title="لا أهداف للفريق الآن"
    body="تظهر هنا الأهداف التعاونية عندما تنشرها مشرفتكِ." testID="team-goals-empty" />;
  if (!page?.enabled) return empty;
  const cards = marketerCards(page, now);
  if (!cards.any) return empty;
  const find = (id: string | null) => (id ? page.challenges.find((c) => c.id === id) : undefined);
  const joinChallengeOpen = find(joinFor), detailsChallenge = find(detailsFor);

  async function join(c: Challenge) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const next = await joinChallenge(c.id);
      if (!mounted.current) return;
      // The sheet leaves first; her chip enters the row once it is out of the way (the row is behind it until then).
      joined.current = next;
      notify(true);
      closing.current = "join";
    } catch (e) {
      if (!mounted.current) return;
      const p = problemOf(e);
      setProblem(p);
      notify(false);
      // A refusal (joining closed meanwhile): the card behind is read again.
      if (!p.connection) refresh();
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function joinClosed() {
    const next = joined.current;
    joined.current = null;
    setJoinFor(null);
    setProblem(null);
    if (next) { replace(next); if (next.joined) setEntered(next.id); }
  }
  async function leave(c: Challenge) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const next = await leaveChallenge(c.id);
      if (!mounted.current) return;
      replace(next);
      closing.current = "details";
      toast.show({ title: "انسحبتِ من التحدّي", message: "يمكنكِ العودة ما دام الانضمام مفتوحاً.", meaning: "info" });
    } catch (e) {
      if (!mounted.current) return;
      const p = problemOf(e);
      setProblem(p);
      notify(false);
      if (!p.connection) refresh();
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const openDetails = (id: string) => { setProblem(null); setDetailsFor(id); };
  const openJoin = (id: string) => { setProblem(null); setJoinFor(id); };
  const active = cards.live.find((c) => c.id === browse.focus) ?? cards.live[0];
  const paidPart = scene ? myPart(scene.challenge) : null;
  return (
    <>
      {!!resource.error && (
        <Banner tone="warning" message={`${resource.error} تُعرض آخر نسخة وصلت في هذه الجلسة، وقد لا تكون محدّثة.`}
          action={{ title: "إعادة تحميل التحديات", onPress: refresh }} />
      )}
      <GoalDeck items={cards.live.map((c) => teamPreview(c, now, hidden))} {...browse} onOpen={openDetails} testID="team-goals-gallery" dialogOpen={!!detailsChallenge || !!joinChallengeOpen} openLabel="تفاصيل التحدّي"
          action={(item) => {
            const c = find(item.id);
            return c && canJoin(c) ? <Button title="أنا مع الفريق" onPress={() => openJoin(c.id)} /> : undefined;
          }} />
      {active && (active.phase === "joining" || active.phase === "waiting") && <Card>
          <Txt kind="small" tone="soft">{sponsorLine(active)}</Txt>
          <Members c={active} entering={entered === active.id} onEntered={() => setEntered(null)} />
          {active.joined && <IconLine icon={CircleCheck} tone="success" text="صار إلكِ مكان معنا" strong />}
        </Card>}
      {cards.result && <ResultCard c={cards.result} hidden={hidden} />}
      {cards.past.length > 0 && <PastList items={cards.past} hidden={hidden} />}
      {joinChallengeOpen && (
        <JoinSheet c={joinChallengeOpen} now={now} hidden={hidden} busy={busy} problem={problem} closeRef={closeJoin}
          onConfirm={() => void join(joinChallengeOpen)} onClose={joinClosed} />
      )}
      {detailsChallenge && (
        <DetailsSheet c={detailsChallenge} now={now} hidden={hidden} busy={busy} problem={problem} closeRef={closeDetails}
          onJoin={() => { joinAfterDetails.current = detailsChallenge.id; closeDetails.current?.(); }}
          onLeave={() => void leave(detailsChallenge)} onClose={() => {
            const joining = joinAfterDetails.current;
            joinAfterDetails.current = null;
            setDetailsFor(null);
            setProblem(null);
            if (joining) openJoin(joining);
          }} />
      )}
      {scene && paidPart && (
        <Celebration visible={scene.visible} testID="challenge-payout" eyebrow="تحدّي الفريق" title="وصلت حصتكِ من الجائزة"
          body={maskMoney(`${paidPart.share ?? ""} أُضيفت إلى رصيدكِ من «${scene.challenge.title}».`, hidden)}
          note={maskMoney([`مساهمتكِ ${paidPart.contribution}`, paidPart.percent].filter(Boolean).join(" · "), hidden)}
          label={maskMoney(`وصلت حصتكِ من جائزة تحدّي الفريق: ${paidPart.share ?? ""} أُضيفت إلى رصيدكِ.`, hidden)}
          art={(state) => <PrizeArt state={state} />} pulse={scene.visible ? 1 : 0}
          primary={{ label: "تمام", onPress: () => setScene((current) => current && { ...current, visible: false }) }}
          onClose={() => setScene((current) => current && { ...current, visible: false })}
          onShown={() => { paidSeen.add(paidKey(owner, scene.challenge.id)); notify(true); sound("goal"); void vault.set(paidKey(owner, scene.challenge.id), true).catch(() => {}); }}
          onHidden={() => setScene(null)} />
      )}
    </>
  );
}

const PHASE_BADGE: Record<Challenge["phase"], { label: string; meaning: Meaning }> = {
  draft: { label: "مسودة", meaning: "info" },
  joining: { label: "الانضمام مفتوح", meaning: "info" },
  waiting: { label: "يبدأ قريباً", meaning: "info" },
  running: { label: "جارٍ الآن", meaning: "info" },
  closing: { label: "تُحسب النتيجة", meaning: "attention" },
  settling: { label: "بلغ الهدف", meaning: "done" },
  done: { label: "انتهى", meaning: "info" },
};

const canJoin = (c: Challenge) => c.state === "open" && c.phase === "joining" && !c.joined && c.can_join;

function teamPreview(c: Challenge, now: number, hidden: boolean): GoalPreview {
  const part = myPart(c);
  const clock = challengeClock(c, now);
  const phase = PHASE_BADGE[c.phase];
  const currency = c.metric === "sales_value";
  const count = currency ? formatMoney(c.total) : formatQty(c.total);
  const meter = teamGoalMeter(c, hidden);
  const unit = currency ? "قيمة مبيعات الفريق" : c.metric === "product_units" ? "قطع مسلَّمة للفريق" : "طلبات مسلَّمة للفريق";
  const left = Math.max(0, c.target - c.total);
  return {
    id: c.id, title: maskMoney(c.title, hidden), art: "team", state: !c.joined && !canJoin(c) ? "أُغلق الانضمام لهذا التحدّي" : phase.label, meaning: phase.meaning,
    progress: c.target > 0 ? maskMoney(`${count} من ${challengeAmount(c, c.target)} للفريق`, hidden) : null,
    progressDetail: meter ? { value: currency ? `${formatAmount(c.total)} من ${formatMoney(c.target)}` : `${count} من ${formatQty(c.target)}`, unit } : undefined,
    progressLabel: maskMoney(`مسار الفريق: ${trackLine(c)}`, hidden),
    fraction: c.target > 0 ? c.percent / 100 : null,
    meter,
    remaining: left > 0 ? maskMoney(`بقي ${challengeAmount(c, left)}`, hidden) : undefined,
    context: c.joined && part && c.my && c.my.contribution > 0 ? maskMoney(`مساهمتكِ ${part.contribution}`, hidden) : undefined,
    period: clock?.spoken,
    reward: c.joined || canJoin(c) ? maskMoney(`جائزة الفريق ${formatMoney(c.prize)}`, hidden) : undefined,
  };
}

/** Reaching the target, confirming the results and paying the shares are three states, each on its own row. */
function Reached({ c, now }: { c: Challenge; now: number }) {
  const clock = challengeClock(c, now);
  const due = c.settle_due_at ? damascusMoment(c.settle_due_at) : "";
  return (
    <View style={{ gap: space.sm }}>
      <IconLine icon={CircleCheck} tone="success" strong text={due ? `بلغ الفريق الهدف — تُعتمد النتائج ${due}` : "بلغ الفريق الهدف — تُعتمد النتائج أولاً"} />
      <Timeline label="من بلوغ الهدف إلى صرف الحصص" testID="challenge-stages" steps={[
        { key: "reached", label: "بلوغ الهدف", value: c.reached_at ? damascusMoment(c.reached_at) : "تمّ", state: "done" },
        { key: "confirm", label: "اعتماد النتائج", value: clock ? (clock.left ? `${clock.label} ${clock.left}` : clock.label) : "قيد الاعتماد",
          detail: due ? `${due} بتوقيت دمشق` : undefined, state: "current", tag: "قيد الاعتماد" },
        { key: "pay", label: "صرف الحصص", value: "بعد اعتماد النتائج", detail: "حصتكِ تبقى تقديرية حتى تُقيَّد في رصيدكِ", state: "next" },
      ]} />
    </View>
  );
}

/** How it ended. Settled with her part: a receipt. Not reached or stopped: one calm line, and nothing is celebrated. */
function ResultCard({ c, hidden }: { c: Challenge; hidden: boolean }) {
  const s = useStyles();
  const color = usePalette();
  const stacked = useStacked();
  const receipt = receiptLines(c);
  const outcome = outcomeLine(c);
  const part = myPart(c);
  return (
    <Card>
      <View testID={`challenge-${c.id}`} style={s.card}>
        <ChallengeHead c={c} end={<MeaningBadge label={c.state === "settled" ? "اعتُمدت النتائج" : "انتهى"} meaning={c.state === "settled" ? "done" : "info"} icon={c.state === "settled"} style={s.badge} />} />
        <GoalRow c={c} hidden={hidden} />
        {!!outcome && <Txt kind="small" tone="soft">{outcome}</Txt>}
        {receipt && (
          <View style={s.receipt} testID="challenge-receipt">
            <View style={s.receiptHead}>
              <ReceiptText size={18} color={color.brand} strokeWidth={1.8} aria-hidden />
              <Txt kind="small" tone="soft" accessibilityRole="header" style={[s.flex, s.bold]}>إيصال حصتكِ</Txt>
            </View>
            {receipt.rows.map(([label, value]) => <Fact key={label} label={label} value={maskMoney(value, hidden)} stacked={stacked} selectable />)}
            {receipt.amount ? (
              <View style={s.amount}>
                <Fact label={receipt.paid ? "حصتكِ" : "حصتكِ المحفوظة"} value={maskMoney(receipt.amount, hidden)} strong stacked={stacked} tone={receipt.paid ? "success" : "ink"} selectable />
                {!!receipt.note && <IconLine icon={receipt.paid ? CircleCheck : Hourglass} tone={receipt.paid ? "success" : "soft"} text={receipt.note} strong={receipt.paid} />}
                {receipt.paid && <Txt kind="caption" tone="soft">تجدينها في كشف رصيدكِ باسم «حصتكِ من جائزة تحدّي الفريق».</Txt>}
              </View>
            ) : !!receipt.note && <IconLine icon={Leaf} tone="soft" text={receipt.note} />}
          </View>
        )}
        {!receipt && c.state !== "settled" && part && part.contribution && c.total > 0 && (
          <Txt kind="small" tone="soft" style={tabular}>{maskMoney(`مجموع الفريق ${challengeAmount(c, c.total)}، ومساهمتكِ ${part.contribution}.`, hidden)}</Txt>
        )}
      </View>
    </Card>
  );
}

/** Older challenges, folded away: a row to open them and one short record each. */
function PastList({ items, hidden }: { items: Challenge[]; hidden: boolean }) {
  const s = useStyles();
  const color = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <View style={s.past}>
      <Pressable accessibilityRole="button" accessibilityLabel={`تحديات سابقة، ${items.length}`} accessibilityState={{ expanded: open }} aria-expanded={open}
        onPress={() => setOpen((value) => !value)} style={({ pressed }) => [s.pastHead, pressed && { opacity: 0.7 }]}>
        <Txt kind="small" style={[s.flex, s.bold]}>تحديات سابقة</Txt>
        <Txt kind="caption" tone="soft" style={tabular}>{items.length}</Txt>
        <AnimatedChevron open={open} color={color.inkSoft} />
      </Pressable>
      <Collapsible open={open}>
        {items.map((c) => {
          const receipt = receiptLines(c);
          return (
            <View key={c.id} style={s.pastRow}>
              <Txt kind="small" style={s.bold}>{c.title}</Txt>
              <Txt kind="caption" tone="soft">{[maskMoney(challengeGoalLine(c), hidden), c.closed_at ? damascusMoment(c.closed_at) : ""].filter(Boolean).join(" · ")}</Txt>
              <Txt kind="caption" tone="soft">{outcomeLine(c)}</Txt>
              {receipt?.amount && <Txt kind="caption" tone={receipt.paid ? "success" : "soft"} style={s.bold}>{maskMoney(`حصتكِ ${receipt.amount}`, hidden)} · {receipt.note}</Txt>}
            </View>
          );
        })}
      </Collapsible>
    </View>
  );
}

/** Before she joins: the goal, the three moments, from when her orders count, who is eligible and how the prize is
 * shared. Confirming asks the server; the sheet stays until it answers. */
function JoinSheet({ c, now, hidden, busy, problem, closeRef, onConfirm, onClose }: {
  c: Challenge; now: number; hidden: boolean; busy: boolean; problem: Problem | null; closeRef: React.MutableRefObject<(() => void) | null>;
  onConfirm: () => void; onClose: () => void;
}) {
  const refused = !!problem && !problem.connection;
  const footer = (
    <>
      {problem && (
        <Banner tone={refused ? "danger" : "warning"} animate={false}
          message={refused ? problem.message : `${problem.message} لم يُسجَّل انضمامكِ بعد، وإعادة المحاولة لا تسجّلكِ مرتين.`} />
      )}
      {refused || !c.can_join
        ? <Button title="حسناً" variant="secondary" onPress={() => closeRef.current?.()} />
        : <>
          <Button title={problem ? "إعادة محاولة الانضمام" : "تأكيد الانضمام"} loading={busy} onPress={onConfirm} />
          <Button title="ليس الآن" variant="ghost" small disabled={busy} onPress={() => closeRef.current?.()} />
        </>}
    </>
  );
  return (
    <Sheet title="انضمامكِ إلى التحدّي" busy={busy} onClose={onClose} closeRef={closeRef} footer={footer}>
      <View style={{ gap: space.xs }}>
        <Txt kind="heading">{c.title}</Txt>
        <GoalRow c={c} hidden={hidden} />
      </View>
      <PrizeBlock c={c} hidden={hidden} />
      <SheetHeading>ثلاثة مواعيد</SheetHeading>
      <Moments c={c} now={now} />
      <IconLine icon={Flag} strong text={`تُحتسب طلباتكِ الجديدة من ${damascusMoment(c.starts_at)} بتوقيت دمشق.`} />
      <SheetHeading>الأهلية وتوزيع الجائزة</SheetHeading>
      <TermsList lines={termsLines(c)} />
    </Sheet>
  );
}

/** The same summary once she follows the challenge: the moments, who joined (names only) and the terms; while joining
 * is still open, a quiet way out. */
function DetailsSheet({ c, now, hidden, busy, problem, closeRef, onJoin, onLeave, onClose }: {
  c: Challenge; now: number; hidden: boolean; busy: boolean; problem: Problem | null; closeRef: React.MutableRefObject<(() => void) | null>;
  onJoin: () => void; onLeave: () => void; onClose: () => void;
}) {
  const s = useStyles();
  const stacked = useStacked();
  const part = myPart(c);
  const clock = challengeClock(c, now);
  const [leaving, setLeaving] = useState(false);
  const names = c.members.map((m) => (m.me ? "أنتِ" : m.name)).filter(Boolean);
  const footer = c.can_leave ? (
    <>
      {problem && <Banner tone={problem.connection ? "warning" : "danger"} message={problem.message} animate={false} />}
      {leaving
        ? <>
          <Txt kind="small" tone="soft">الانسحاب يرفع اسمكِ من قائمة المشاركات. يمكنكِ العودة ما دام الانضمام مفتوحاً.</Txt>
          <Button title="تأكيد الانسحاب" variant="danger" loading={busy} onPress={onLeave} />
          <Button title="البقاء مع الفريق" variant="ghost" small disabled={busy} onPress={() => setLeaving(false)} />
        </>
        : <Button title="الانسحاب" variant="ghost" small onPress={() => setLeaving(true)} hint="يسألكِ قبل رفع اسمكِ من قائمة المشاركات" />}
    </>
  ) : canJoin(c) ? <Button title="أنا مع الفريق" onPress={onJoin} /> : undefined;
  return (
    <Sheet title="تفاصيل التحدّي" busy={busy} onClose={onClose} closeRef={closeRef} footer={footer}>
      <View style={{ gap: space.xs }}>
        <Txt kind="heading">{c.title}</Txt>
        <GoalRow c={c} hidden={hidden} />
      </View>
      <Txt kind="small" tone="soft">{sponsorLine(c)}</Txt>
      <PrizeBlock c={c} hidden={hidden} />
      {c.target > 0 && <TeamTrack c={c} hidden={hidden} />}
      {c.state === "reached" && <Reached c={c} now={now} />}
      {c.joined && part && <View style={s.panel} testID="challenge-my-part">
        <SheetHeading>مساهمتي وحصّتي</SheetHeading>
        <Fact label="مساهمتكِ" value={maskMoney(part.contribution, hidden)} stacked={stacked} />
        {part.percent && <Fact label="نسبتكِ الآن" value={part.percent} stacked={stacked} />}
        {part.share && <Fact label={part.paid ? "حصتكِ المصروفة" : "حصّتكِ"} value={maskMoney(part.share, hidden)} stacked={stacked} />}
        {part.note && <Txt kind="caption" tone="soft">{part.note}</Txt>}
      </View>}
      <SheetHeading>ثلاثة مواعيد</SheetHeading>
      <Moments c={c} now={now} />
      {clock && <ClockLine clock={clock} />}
      <SheetHeading>المشاركات</SheetHeading>
      <View style={s.names}>
        <Txt kind="small" style={s.bold}>{membersLine(c)}</Txt>
        {names.length > 0 && <Txt kind="small" tone="soft">{names.join("، ")}</Txt>}
        <Txt kind="caption" tone="soft">تظهر الأسماء فقط. مساهمة كل مسوّقة يراها صاحبتها والمشرفة.</Txt>
      </View>
      {c.joined && c.state === "open" && c.phase !== "joining" && c.phase !== "waiting" && (
        <Txt kind="caption" tone="soft">{ESTIMATE_NOTE}</Txt>
      )}
      <SheetHeading>الأهلية وتوزيع الجائزة</SheetHeading>
      <TermsList lines={termsLines(c)} />
    </Sheet>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  card: { gap: space.md },
  badge: { alignSelf: "flex-start" },
  panel: { gap: space.xs, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  receipt: { gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  receiptHead: { ...rtlRow, gap: space.sm },
  amount: { gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderStyle: "dashed", borderColor: c.lineStrong },
  past: { borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, paddingHorizontal: space.md },
  pastHead: { ...rtlRow, gap: space.sm, minHeight: touch + 8 },
  pastRow: { gap: 2, paddingVertical: space.sm, borderTopWidth: 1, borderColor: c.line },
  names: { gap: 2 },
}));
