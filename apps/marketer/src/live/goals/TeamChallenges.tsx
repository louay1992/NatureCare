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
import { ArrowLeftRight, CircleCheck, Flag, Hourglass, Leaf, ReceiptText } from "lucide-react-native";
import { Celebration, MeaningBadge, StatePanel, Timeline, useToast } from "@naturecare/ui";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { useSound } from "../../sound/SoundProvider";
import { useNotify } from "../../design/Feedback";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { AnimatedChevron, Collapsible, tabular } from "../storefront/ClubParts";
import { maskMoney } from "../storefront/club";
import { rtlRow, Sheet } from "../storefront/controls";
import { useCoversScene } from "../plus/ambience/screen";
import { vault } from "../vault";
import { joinChallenge, leaveChallenge, switchChallenge } from "./api";
import {
  challengeAmount, challengeClock, challengeGoalLine, challengeViewer, countingNow, countsFromLine, damascusMoment, ESTIMATE_NOTE, marketerCards,
  membersLine, MOVED_NOTE, joinedElsewhere, switchFrom, ANOTHER_CHALLENGE, myPart, outcomeLine, reachedLine, reachedStages, receiptLines, sponsorLine, termsLines,
  type Challenge, type ChallengesPage, type ChallengeViewer,
} from "./challenge";
import { PrizeArt } from "./ChallengeArt";
import {
  ChallengeHead, ClockLine, Fact, GoalRow, IconLine, loadChallengesPage, Members, Moments, PrizeBlock, problemOf, serverNow, SheetHeading, TeamTrack, TermsList,
  useStacked, type Problem,
} from "./ChallengeParts";
import { GoalDeck } from "./GoalDeck";
import { GoalGalleryWaiting } from "./GoalGalleryWaiting";
import type { GoalBrowse } from "./GoalsHome";
import { atChallengeTime } from "./challengeWindow";
import { useChallengeClock } from "./useChallengeClock";
import { canJoin, teamPreview } from "./teamPreview";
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

type JoinChoice = { id: string; previousId?: string };
type Membership = { next: Challenge; previous?: Challenge; remove?: string };

// Project both registration windows from the same clock, including on the final tap.
// A local join only replaces one card. Other invitations must never remain directly actionable.
function projectChallenges(page: ChallengesPage, now: number): ChallengesPage {
  return { ...page, challenges: page.challenges.map((c) => {
    const next = atChallengeTime(c, now);
    return next.can_join && joinedElsewhere(page, next) ? { ...next, can_join: false } : next;
  }) };
}

// A switch has one write and two receipts. A lost or incomplete reply is checked with a read only.
// A challenge from her former team disappears from her projection once she is no longer a participant.
async function confirmedSwitch(previousId: string, id: string, known: ChallengesPage, checkOnly: boolean): Promise<Membership | null> {
  const priorTeam = known.challenges.find((c) => c.id === previousId)?.team_id;
  const former = !!priorTeam && !!known.myTeamId && priorTeam !== known.myTeamId;
  if (!checkOnly) {
    try {
      const { previous, next } = await switchChallenge(previousId, id);
      if (previous.id === previousId && previous.joined === false && next.id === id && next.joined) {
        if (former) return { next, remove: previousId };
        if ("team_id" in previous && previous.team_id === known.myTeamId) return { previous, next };
      }
    } catch (e) {
      if (!problemOf(e).connection) throw e;
    }
  }
  const page = await loadChallengesPage().catch(() => null);
  const previous = page?.challenges.find((c) => c.id === previousId);
  const next = page?.challenges.find((c) => c.id === id);
  if (page?.enabled && page.myTeamId === known.myTeamId && next) {
    if (next.joined && former && !previous?.joined) return { next, remove: previousId };
    if (next.joined && previous && !previous.joined) return { previous, next };
    if (previous?.joined && !next.joined) return null;
  }
  throw Error("تعذّر التحقّق من التبديل.");
}

export function TeamChallenges({ owner, hidden, refreshKey, quiet, browse }: TeamChallengesProps) {
  const resource = useResource("challenges", owner, loadChallengesPage, refreshKey);
  const { data: page, accept, refresh } = resource;
  const now = useChallengeClock(page);
  const notify = useNotify();
  const sound = useSound();
  const palette = usePalette();
  const toast = useToast();
  const [joinFor, setJoinFor] = useState<JoinChoice | null>(null);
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
  const joined = useRef<Membership | null>(null);
  const closeJoin = useRef<(() => void) | null>(null);
  const closeDetails = useRef<(() => void) | null>(null);
  const joinAfterDetails = useRef<JoinChoice | null>(null);
  // The sheet to close once the write is no longer in flight (a busy sheet does not close under her finger).
  const closing = useRef<"join" | "details" | null>(null);
  useEffect(() => {
    if (busy || !closing.current) return;
    const which = closing.current;
    closing.current = null;
    (which === "join" ? closeJoin : closeDetails).current?.();
  }, [busy]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const replace = useCallback((next: Challenge, previous?: Challenge, remove?: string) => accept((current) => ({
    ...current,
    challenges: current.challenges.filter((c) => c.id !== remove).map((c) => c.id === next.id ? next : previous && c.id === previous.id ? previous : c),
  })), [accept]);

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
  const projected = projectChallenges(page, now);
  const cards = marketerCards(projected, now);
  if (!cards.any) return empty;
  const find = (id?: string | null) => (id ? projected.challenges.find((c) => c.id === id) : undefined);
  const joinChallengeOpen = find(joinFor?.id), detailsChallenge = find(detailsFor);
  const previous = joinChallengeOpen && switchFrom(projected, joinChallengeOpen);
  const detailsPrevious = detailsChallenge && switchFrom(projected, detailsChallenge);
  const blocked = resource.loading || resource.stale || !!resource.error;

  async function join(choice: JoinChoice) {
    if (running.current || !page) return;
    const { id, previousId } = choice;
    const checkOnly = !!(previousId && problem?.connection);
    const fresh = projectChallenges(page, serverNow());
    const target = fresh.challenges.find((c) => c.id === id);
    if (!checkOnly && (!target || (previousId ? blocked || switchFrom(fresh, target)?.id !== previousId : !canJoin(target)))) {
      setProblem({ message: previousId ? "لم يعد التبديل متاحاً. راجعي حالة التحدّيين." : "أُغلق الانضمام إلى هذا التحدّي.", connection: false });
      refresh();
      return;
    }
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const confirmed = previousId ? await confirmedSwitch(previousId, id, page, checkOnly) : { next: await joinChallenge(id) };
      if (!mounted.current) return;
      if (!confirmed) {
        setProblem({ message: "ما زلتِ مشاركة في التحدّي الحالي. لم يتأكّد التبديل.", connection: false });
        notify(false);
        refresh();
        return;
      }
      // The sheet leaves first. Both cards change together, then her chip enters the row.
      joined.current = confirmed;
      notify(true);
      closing.current = "join";
    } catch (e) {
      if (!mounted.current) return;
      const p = problemOf(e);
      setProblem(previousId && p.connection ? { connection: true, message: "لم يصل تأكيد التبديل. تحقّقي من حالة مشاركتكِ قبل أي محاولة جديدة." } : p);
      notify(false);
      // A refusal (joining closed meanwhile): the card behind is read again.
      if (!p.connection) refresh();
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function joinClosed() {
    const confirmed = joined.current;
    joined.current = null;
    setJoinFor(null);
    setProblem(null);
    if (confirmed) {
      const { next, previous, remove } = confirmed;
      replace(next, previous, remove);
      browse.onFocus(next.id);
      if (next.joined) setEntered(next.id);
      if (previous || remove) toast.show({ title: "تمّ تبديل التحدّي", message: maskMoney(`أنتِ الآن مع «${next.title}».`, hidden), meaning: "done" });
    } else if (joinFor?.previousId && problem?.connection) refresh();
  }
  async function leave(c: Challenge) {
    if (running.current) return;
    if (!atChallengeTime(c, serverNow()).can_leave) {refresh();return}
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const next = await leaveChallenge(c.id);
      if (!mounted.current) return;
      replace(next);
      if (projected.challenges.some(x => x.id !== c.id && x.state === "open")) refresh();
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
  const openJoin = (choice: JoinChoice) => { setProblem(null); setJoinFor(choice); };
  const active = cards.live.find((c) => c.id === browse.focus) ?? cards.live[0];
  const paidPart = scene ? myPart(scene.challenge) : null;
  return (
    <>
      {!!resource.error && (
        <Banner tone="warning" message={`${resource.error} تُعرض آخر نسخة وصلت في هذه الجلسة، وقد لا تكون محدّثة.`}
          action={{ title: "إعادة تحميل التحديات", onPress: refresh }} />
      )}
      <GoalDeck items={cards.live.map((c) => {
        const from = switchFrom(projected, c);
        return {
          ...teamPreview(projected, c, now, hidden),
          claim: from || canJoin(c) ? {
            team: true, switching: !!from, label: from ? "تبديل التحدّي" : "أنا مع الفريق",
            disabled: busy || (!!from && blocked), done: false,
            onPress: () => openJoin({ id: c.id, previousId: from?.id }),
          } : undefined,
        };
      })} {...browse} onOpen={openDetails} testID="team-goals-gallery" dialogOpen={!!detailsChallenge || !!joinChallengeOpen} openLabel="تفاصيل التحدّي" />
      {active && (active.phase === "joining" || active.phase === "waiting") && <Card>
          <Txt kind="small" tone="soft">{sponsorLine(active, challengeViewer(page, active))}</Txt>
          <Members c={active} entering={entered === active.id} onEntered={() => setEntered(null)} />
          {active.joined && <IconLine icon={CircleCheck} tone="success" text="صار إلكِ مكان معنا" strong />}
        </Card>}
      {cards.result && <ResultCard c={cards.result} hidden={hidden} />}
      {cards.past.length > 0 && <PastList items={cards.past} hidden={hidden} />}
      {joinFor && joinChallengeOpen && (
        <JoinSheet elsewhere={joinedElsewhere(projected, joinChallengeOpen)} switching={!!joinFor.previousId}
          previous={previous && previous.id === joinFor.previousId && !blocked ? previous : undefined}
          c={joinChallengeOpen} now={now} hidden={hidden} busy={busy} problem={problem} closeRef={closeJoin}
          onConfirm={() => void join(joinFor)} onClose={joinClosed} />
      )}
      {detailsChallenge && (
        <DetailsSheet previous={detailsPrevious} switchDisabled={blocked} elsewhere={joinedElsewhere(projected, detailsChallenge)} c={detailsChallenge} viewer={challengeViewer(page, detailsChallenge)} now={now} hidden={hidden} busy={busy} problem={problem} closeRef={closeDetails}
          onJoin={() => { joinAfterDetails.current = { id: detailsChallenge.id, previousId: detailsPrevious?.id }; closeDetails.current?.(); }}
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

/** Reaching the target, checking the orders again and paying the shares are three states, each on its own row. */
function Reached({ c, now }: { c: Challenge; now: number }) {
  return (
    <View style={{ gap: space.sm }}>
      <IconLine icon={CircleCheck} tone="success" strong text={reachedLine(c)} />
      <Timeline label="من بلوغ الهدف إلى صرف الحصص" testID="challenge-stages" steps={reachedStages(c, now)} />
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
              <Txt kind="small" style={s.bold}>{maskMoney(c.title, hidden)}</Txt>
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
function JoinSheet({ c, elsewhere, switching, previous, now, hidden, busy, problem, closeRef, onConfirm, onClose }: {
  elsewhere: boolean; switching: boolean; previous?: Challenge;
  c: Challenge; now: number; hidden: boolean; busy: boolean; problem: Problem | null; closeRef: React.MutableRefObject<(() => void) | null>;
  onConfirm: () => void; onClose: () => void;
}) {
  const s = useStyles();
  const refused = !!problem && !problem.connection;
  const checkOnly = switching && problem?.connection;
  const allowed = switching ? !!previous : canJoin(c);
  const footer = (
    <>
      {problem && (
        <Banner tone={refused ? "danger" : "warning"} animate={false}
          message={refused || switching ? maskMoney(problem.message, hidden) : `${problem.message} لم يصل تأكيد انضمامكِ بعد، وإعادة المحاولة لا تسجّلكِ مرتين.`} />
      )}
      {!problem && !allowed && <Banner tone="warning" message={elsewhere ? ANOTHER_CHALLENGE : switching ? "لم يعد التبديل متاحاً." : "أُغلق الانضمام إلى هذا التحدّي."} />}
      {refused || (!allowed && !checkOnly)
        ? <Button title="حسناً" variant="secondary" disabled={busy} onPress={() => closeRef.current?.()} />
        : switching ? <>
          <Button testID="team-switch-confirm" title={checkOnly ? "التحقّق من التبديل" : "تأكيد التبديل"} icon={ArrowLeftRight}
            loading={busy} disabled={busy} onPress={onConfirm} />
          <Button testID="team-switch-cancel" title={checkOnly ? "إغلاق" : "إلغاء التبديل"} variant="ghost" small disabled={busy} onPress={() => closeRef.current?.()} />
        </> : <>
          <Button title={problem ? "إعادة محاولة الانضمام" : "تأكيد الانضمام"} loading={busy} onPress={onConfirm} />
          <Button title="ليس الآن" variant="ghost" small disabled={busy} onPress={() => closeRef.current?.()} />
        </>}
    </>
  );
  return (
    <Sheet title={switching ? "تبديل التحدّي" : "انضمامكِ إلى التحدّي"} busy={busy} onClose={onClose} closeRef={closeRef} footer={footer}>
      {previous && !refused && !checkOnly && <View style={s.panel} testID="team-switch-terms">
        <IconLine icon={ArrowLeftRight} strong text={maskMoney(`تحدّيكِ الحالي «${previous.title}»`, hidden)} />
        <Txt kind="small">عند تأكيد التبديل تنتهي مشاركتكِ في التحدّي الحالي. تُحذف مساهمتكِ من مجموعه ولا تنتقل إلى التحدّي الجديد.</Txt>
        <Txt kind="small" tone="soft">يبدأ احتساب طلباتكِ الجديدة من لحظة التبديل أو من بداية التحدّي الجديد، أيهما أحدث.</Txt>
      </View>}
      <View style={{ gap: space.xs }}>
        {switching && <Txt kind="caption" tone="brand">التحدّي الجديد</Txt>}
        <Txt kind="heading">{maskMoney(c.title, hidden)}</Txt>
        <GoalRow c={c} hidden={hidden} />
      </View>
      <PrizeBlock c={c} hidden={hidden} />
      <SheetHeading>ثلاثة مواعيد</SheetHeading>
      <Moments c={c} now={now} />
      {!switching && canJoin(c) && <IconLine icon={Flag} strong text={countsFromLine(c, now)} />}
      <SheetHeading>الأهلية وتوزيع الجائزة</SheetHeading>
      <TermsList lines={termsLines(c)} />
    </Sheet>
  );
}

/** The same summary once she follows the challenge: the moments, who joined (names only) and the terms; while joining
 * is still open, a quiet way out. */
function DetailsSheet({ c, elsewhere, previous, switchDisabled, viewer, now, hidden, busy, problem, closeRef, onJoin, onLeave, onClose }: {
  elsewhere: boolean; previous?: Challenge; switchDisabled: boolean; c: Challenge; viewer: ChallengeViewer; now: number; hidden: boolean; busy: boolean; problem: Problem | null; closeRef: React.MutableRefObject<(() => void) | null>;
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
  ) : previous ? <Button testID="team-switch-details" title="تبديل التحدّي" icon={ArrowLeftRight} disabled={busy || switchDisabled} onPress={onJoin} />
    : canJoin(c) ? <Button title="أنا مع الفريق" onPress={onJoin} /> : undefined;
  return (
    <Sheet title="تفاصيل التحدّي" busy={busy} onClose={onClose} closeRef={closeRef} footer={footer}>
      <View style={{ gap: space.xs }}>
        <Txt kind="heading">{maskMoney(c.title, hidden)}</Txt>
        <GoalRow c={c} hidden={hidden} />
      </View>
      <Txt kind="small" tone="soft">{sponsorLine(c, viewer)}</Txt>
      {previous ? <IconLine icon={ArrowLeftRight} strong
        text={maskMoney(`تشاركين في «${previous.title}». يمكنكِ الانسحاب منه والانضمام لهذا التحدّي بعد مراجعة الشروط والتأكيد.`, hidden)} />
        : elsewhere && <IconLine icon={Hourglass} tone="soft" text={ANOTHER_CHALLENGE} />}
      {viewer === "former_team" && <IconLine icon={ArrowLeftRight} tone="soft" text={MOVED_NOTE} />}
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
      {c.joined && c.state === "open" && countingNow(c, now) && (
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
