// «تحدّي الفريق» · the supervisor's studio: live challenges and their prizes, her drafts, and the
// ones that ended. From here she writes a draft (ChallengeEditor), reads the check and announces (ChallengeCheck),
// follows who joined and what each added, and takes back a challenge nobody joined. Money moves only on the server:
// every figure here is what it answered (motion map rows 10, 11, 13, 14, 16, 18 and 20).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { CircleCheck, Eye, Info, Trophy, UsersRound } from "lucide-react-native";
import { MeaningBadge, PartsBar, RefreshControl, SkeletonBlock, StatePanel, useToast } from "@naturecare/ui";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { formatMoney } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { AnimatedChevron, Collapsible, tabular } from "../storefront/ClubParts";
import { rtlRow, Sheet } from "../storefront/controls";
import { maskMoney } from "../storefront/club";
import { useCoversScene } from "../plus/ambience/screen";
import { GoalDeck } from "./GoalDeck";
import type { GoalBrowse } from "./GoalsHome";
import { atChallengeTime } from "./challengeWindow";
import { useChallengeClock } from "./useChallengeClock";
import { PHASE_MEANING, teamPreview } from "./teamPreview";
import { WebRefreshButton } from "../storefront/WebRefresh";
import { cancelChallenge } from "./api";
import {
  challengeAmount, challengeClock, challengeGoalLine, challengeGroups, countingNow, damascusMoment, ESTIMATE_NOTE, fundingNotice, holdParts, INHERITED_NOTE,
  membersLine, phaseLabel, reachedLine, rowShare, sponsorOutcome, type Challenge, type ChallengesPage,
} from "./challenge";
import { ChallengeCheckSheet } from "./ChallengeCheck";
import { ChallengeEditor } from "./ChallengeEditor";
import { ChallengeHead, ClockLine, GoalRow, IconLine, Members, Moments, PrizeBlock, problemOf, serverNow, SheetHeading, TeamTrack, useStacked, type Problem } from "./ChallengeParts";
import type { Resource } from "./useResource";

/** The explanation under the server's refusal to cancel: why, and what she can do. */
const CANCEL_HELP = "بعد أول انضمام يثبت التحدّي لصالح المنضمات، فلا يُلغى من التطبيق. إن كان هناك سبب لإيقافه راسلي الإدارة: هي توقفه وتعيد الجائزة إلى رصيدكِ.";

/** Where the prize is: held now, paid to marketers, back with her. */
function PrizeParts({ c }: { c: Challenge }) {
  const parts = holdParts(c);
  if (!parts) return null;
  return <PartsBar testID="challenge-hold" label={`جائزة التحدّي ${formatMoney(parts.total)}`} parts={[
    { key: "still", label: "محجوز الآن", value: parts.still, text: formatMoney(parts.still), tone: "held" },
    { key: "paid", label: "صُرف للمسوّقات", value: parts.paid, text: formatMoney(parts.paid), tone: "paid" },
    { key: "released", label: "عاد إلى رصيدكِ", value: parts.released, text: formatMoney(parts.released), tone: "returned" },
  ]} />;
}

export function ChallengeStudio({ resource, walletLock, requireVerification, hidden = walletLock, browse, onFundsChanged }: {
  resource: Resource<ChallengesPage>; walletLock: boolean; requireVerification: boolean; hidden?: boolean;
  /** In Plus the surrounding page already scrolls. Its gallery remembers the chosen challenge and layout. */
  browse?: GoalBrowse; onFundsChanged?: () => void;
}) {
  const s = useStyles();
  const color = usePalette();
  const toast = useToast();
  const notify = useNotify();
  const now = useChallengeClock(resource.data);
  const { data: page, accept, refresh } = resource;
  const [editor, setEditor] = useState<{ existing: Challenge | null } | null>(null);
  const [checkFor, setCheckFor] = useState<string | null>(null);
  const [followFor, setFollowFor] = useState<string | null>(null);
  const [discard, setDiscard] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  const closeFollow = useRef<(() => void) | null>(null);
  // «تعديل المسودة» in the check sheet: the editor rises once the check sheet has finished leaving (as MyGoals does).
  const editAfter = useRef<Challenge | null>(null);
  const closing = useRef(false);
  useCoversScene(!!browse && !!(editor || checkFor || followFor));
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (!busy && closing.current) { closing.current = false; closeFollow.current?.(); } }, [busy]);
  const upsert = useCallback((next: Challenge) => accept((current) => ({ ...current,
    challenges: current.challenges.some((c) => c.id === next.id) ? current.challenges.map((c) => (c.id === next.id ? next : c)) : [next, ...current.challenges] })), [accept]);

  if (!page) return null;
  const projected = { ...page, challenges: page.challenges.map(c => atChallengeTime(c, now)) };
  const groups = challengeGroups(projected);
  const past = groups.past.filter((c) => c.close_reason !== "draft_discarded");
  const notice = fundingNotice(page);
  const find = (id: string | null) => (id ? projected.challenges.find((c) => c.id === id) : undefined);
  const checking = find(checkFor), following = find(followFor);
  const empty = !groups.live.length && !groups.drafts.length && !past.length;

  /** Takes back a draft, or an announced challenge nobody joined. The server decides; its refusal is shown as it is. */
  async function cancel(c: Challenge) {
    if (running.current) return;
    if (c.state === "open" && atChallengeTime(c, serverNow()).phase !== "joining") {refresh();return}
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const next = await cancelChallenge(c.id);
      if (!mounted.current) return;
      notify(true);
      if (c.state === "draft") {
        accept((current) => ({ ...current, challenges: current.challenges.filter((x) => x.id !== c.id) }));
        setDiscard(null);
        toast.show({ title: "حُذفت المسودة", message: "لم يكن قد حُجز لها أي مبلغ.", meaning: "info" });
      } else {
        upsert(next);
        onFundsChanged?.();
        closing.current = true;
        toast.show({ title: "تراجعتِ عن التحدّي", message: "عادت الجائزة كاملة إلى رصيدكِ.", meaning: "done" });
      }
    } catch (e) {
      if (!mounted.current) return;
      const p = problemOf(e);
      setProblem(p);
      notify(false);
      // A refusal means the challenge changed (someone joined): the card behind is read again.
      if (!p.connection) refresh();
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const follow = (id: string) => { setProblem(null); setFollowFor(id); };
  const pageBody = (
    <>
      <View style={s.head}>
        <View style={s.flex}>
          <Txt kind="title" accessibilityRole="header">تحدّي الفريق</Txt>
          <Txt kind="small" tone="soft">يمكنكِ إعلان أكثر من تحدٍّ لفريقكِ. تشارك كل مسوّقة في تحدٍّ واحد في الوقت نفسه.</Txt>
        </View>
        {!empty && <Button title="تحدٍّ جديد" small variant="secondary" onPress={() => setEditor({ existing: null })} />}
        <WebRefreshButton refreshing={resource.loading && resource.fresh > 0} onRefresh={refresh} />
      </View>
      {!!resource.error && (
        <Banner tone="warning" message={`${resource.error} تُعرض آخر نسخة وصلت في هذه الجلسة، وقد لا تكون محدّثة.`} action={{ title: "إعادة تحميل التحديات", onPress: refresh }} />
      )}
      {!!notice && <View style={s.notice}><IconLine icon={Info} tone="soft" text={notice} /></View>}

      {empty && (
        <StatePanel testID="challenge-empty" tone="gold" icon={<Trophy size={28} color={color.goldInk} strokeWidth={1.8} />}
          title="لا تحدٍّ لفريقكِ بعد" body="اكتبي هدفاً يجمع الفريق وجائزة تدفعينها من رصيدكِ. تجهيز المسودة لا يحجز أي مبلغ: الحجز عند الإعلان فقط."
          action={<Button title="تحدٍّ جديد" onPress={() => setEditor({ existing: null })} style={s.stretch} />} />
      )}

      {groups.live.length > 0 && <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>المعلَن الآن</Txt>}
      {browse ? <GoalDeck items={groups.live.map((c) => teamPreview(page, c, now, hidden))} {...browse}
        onOpen={follow} testID="team-goals-gallery" dialogOpen={!!following} openLabel="متابعة التحدّي"
        action={(item) => <Button small title="متابعة التحدّي" variant="secondary" onPress={() => follow(item.id)} />} />
        : groups.live.map((c) => <SponsorCard key={c.id} c={c} now={now} hidden={hidden} onFollow={() => follow(c.id)} />)}

      {groups.drafts.length > 0 && <Txt kind="small" tone="soft" accessibilityRole="header" style={s.bold}>مسوداتكِ</Txt>}
      {groups.drafts.map((c) => (
        <DraftCard key={c.id} now={now} c={c} hidden={hidden} busy={busy} problem={discard === c.id ? problem : null} confirming={discard === c.id}
          onCheck={() => { setProblem(null); setCheckFor(c.id); }} onEdit={() => setEditor({ existing: c })}
          onAskDiscard={() => { setProblem(null); setDiscard(c.id); }} onKeep={() => { setDiscard(null); setProblem(null); }} onDiscard={() => void cancel(c)} />
      ))}

      {past.length > 0 && <PastChallenges items={past} hidden={hidden} />}
    </>
  );

  return (
    <>
      {browse ? <View style={s.card} testID="supervisor-challenges">{pageBody}</View> :
        <ScrollView style={s.flex} contentContainerStyle={s.page} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={resource.loading && resource.fresh > 0} onRefresh={refresh} tintColor={color.brand} colors={[color.brand]} />}>
          {pageBody}
        </ScrollView>}

      {editor && <ChallengeEditor page={page} existing={editor.existing} now={now} onSaved={upsert} onClose={() => setEditor(null)} />}
      {checking && (
        <ChallengeCheckSheet challenge={checking} page={page} now={now} walletLock={walletLock} requireVerification={requireVerification} hideAmounts={hidden}
          onAnnounced={(next) => { upsert(next); onFundsChanged?.(); }} onPage={(next) => accept(next)} onEdit={() => { editAfter.current = checking; }}
          onClose={() => { setCheckFor(null); const next = editAfter.current; editAfter.current = null; if (next) setEditor({ existing: next }); }} />
      )}
      {following && (
        <FollowSheet c={following} now={now} hidden={hidden} busy={busy} problem={problem} closeRef={closeFollow} onCancel={() => void cancel(following)}
          onClose={() => { setFollowFor(null); setProblem(null); }} />
      )}
    </>
  );
}

/** A live challenge of her team: what it asks, the prize held, the one clock of the phase, and the team so far. Her own
 * shows where its prize is; one her predecessor announced before she took the team over is hers to follow, not to change. */
function SponsorCard({ c, now, onFollow, hidden }: { c: Challenge; now: number; onFollow: () => void; hidden: boolean }) {
  const s = useStyles();
  const clock = challengeClock(c, now);
  const meaning = PHASE_MEANING[c.phase];
  const counting = countingNow(c, now);
  return (
    <Card>
      <View testID={`challenge-${c.id}`} style={s.card}>
        <ChallengeHead c={c} hidden={hidden} team viewer={c.mine ? "team" : "previous_supervisor"}
          end={<MeaningBadge label={phaseLabel(c, now)} meaning={meaning} icon={meaning === "done"} style={s.badge} />} />
        {!c.mine && <View style={s.notice} testID="challenge-inherited"><IconLine icon={Eye} tone="soft" text={INHERITED_NOTE} /></View>}
        <GoalRow c={c} hidden={hidden} />
        <PrizeBlock c={c} hidden={hidden} />
        {c.state === "reached" && <IconLine icon={CircleCheck} tone="success" strong text={reachedLine(c)} />}
        {counting && <TeamTrack c={c} hidden={hidden} />}
        {!counting && <Members c={c} />}
        {clock && <ClockLine clock={clock} />}
        <Button title="متابعة التحدّي" variant="secondary" small onPress={onFollow}
          hint={c.mine ? "يفتح المنضمات ومساهماتهن ومكان الجائزة" : "يفتح تقدّم الفريق ومن انضمّ ومواعيد التحدّي"} />
      </View>
    </Card>
  );
}

/** A draft: nothing is held for it. The next step is the check before announcing. */
function DraftCard({ c, now, hidden, busy, problem, confirming, onCheck, onEdit, onAskDiscard, onKeep, onDiscard }: {
  c: Challenge; now: number; hidden: boolean; busy: boolean; problem: Problem | null; confirming: boolean; onCheck: () => void; onEdit: () => void; onAskDiscard: () => void; onKeep: () => void; onDiscard: () => void;
}) {
  const s = useStyles();
  return (
    <Card>
      <View testID={`challenge-${c.id}`} style={s.card}>
        <ChallengeHead c={c} hidden={hidden} team end={<MeaningBadge label="مسودة" meaning="info" style={s.badge} />} />
        <GoalRow c={c} hidden={hidden} />
        <IconLine icon={Trophy} text={maskMoney(`الجائزة ${formatMoney(c.prize)} — لم يُحجز شيء بعد`, hidden)} />
        <Moments c={c} now={now} compact />
        {confirming ? (
          <View style={s.confirm}>
            <Txt kind="small">تُحذف هذه المسودة نهائياً. لم يُحجز لها أي مبلغ.</Txt>
            {problem && <Banner tone={problem.connection ? "warning" : "danger"} animate={false} message={problem.message} />}
            <Button title="تأكيد حذف المسودة" variant="danger" small loading={busy} onPress={onDiscard} />
            <Button title="إبقاء المسودة" variant="ghost" small disabled={busy} onPress={onKeep} />
          </View>
        ) : (
          <>
            <Button title="مراجعة قبل الإعلان" onPress={onCheck} hint="يفحص المتاحات للمشاركة ورصيدكِ والمخزون قبل أي حجز" />
            <View style={s.actions}>
              <Button title="تعديل المسودة" variant="secondary" small onPress={onEdit} style={s.action} />
              <Button title="حذف المسودة" variant="ghost" small onPress={onAskDiscard} style={s.action} />
            </View>
          </>
        )}
      </View>
    </Card>
  );
}

/** The ones that ended: folded away, each with how it ended and where its prize went. */
function PastChallenges({ items, hidden }: { items: Challenge[]; hidden: boolean }) {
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
        {items.map((c) => (
          <View key={c.id} style={s.pastRow}>
            <Txt kind="small" style={s.bold}>{maskMoney(c.title, hidden)}</Txt>
            <Txt kind="caption" tone="soft">{maskMoney([challengeGoalLine(c), `الجائزة ${formatMoney(c.prize)}`, c.closed_at ? damascusMoment(c.closed_at) : ""].filter(Boolean).join(" · "), hidden)}</Txt>
            <Txt kind="caption" tone="soft">{maskMoney(sponsorOutcome(c) ?? "", hidden)}</Txt>
            {!hidden && <PrizeParts c={c} />}
          </View>
        ))}
      </Collapsible>
    </View>
  );
}

/** Following her challenge: who joined and what each added, the shares as estimates until the ledger holds them, where
 * the prize is, the three moments, and the way back while nobody has joined. */
function FollowSheet({ c, now, hidden, busy, problem, closeRef, onCancel, onClose }: {
  c: Challenge; now: number; hidden: boolean; busy: boolean; problem: Problem | null; closeRef: React.MutableRefObject<(() => void) | null>; onCancel: () => void; onClose: () => void;
}) {
  const s = useStyles();
  const stacked = useStacked();
  const [asking, setAsking] = useState(false);
  const rows = c.rows ?? [];
  const live = c.state === "open" || c.state === "reached";
  // Only the one who announced it can take it back; a challenge she took over with the team is hers to follow.
  const canCancel = c.mine && c.state === "open" && c.phase === "joining" && c.members.length === 0 && rows.length === 0;
  const refused = !!problem && !problem.connection;
  const counting = countingNow(c, now);
  const footer = !live ? undefined : refused ? (
    <>
      <Banner tone="danger" animate={false} message={problem.message} />
      <Txt kind="small" tone="soft">{CANCEL_HELP}</Txt>
      <Button title="حسناً" variant="secondary" onPress={() => closeRef.current?.()} />
    </>
  ) : canCancel ? (
    <>
      {problem && <Banner tone="warning" animate={false} message={`${problem.message} لم يتغيّر شيء، وإعادة المحاولة آمنة.`} />}
      {asking ? (
        <>
          <Txt kind="small">يُسحب التحدّي من فريقكِ وتعود الجائزة كاملة إلى رصيدكِ. لا يُستعاد بعد التراجع.</Txt>
          <Button title="تأكيد التراجع" variant="danger" loading={busy} onPress={onCancel} />
          <Button title="إبقاء التحدّي" variant="ghost" small disabled={busy} onPress={() => setAsking(false)} />
        </>
      ) : <Button title="التراجع عن التحدّي" variant="ghost" small onPress={() => setAsking(true)} hint="متاح ما دامت لم تنضم أي مسوّقة" />}
    </>
  ) : undefined;
  return (
    <Sheet title="متابعة التحدّي" expanded busy={busy} onClose={onClose} closeRef={closeRef} footer={footer}>
      <View style={{ gap: space.xs }}>
        <Txt kind="heading">{maskMoney(c.title, hidden)}</Txt>
        {!!c.team && <Txt kind="small" tone="brand">{c.team}</Txt>}
        <GoalRow c={c} hidden={hidden} />
      </View>
      {!c.mine && <IconLine icon={Eye} tone="soft" text={INHERITED_NOTE} />}
      {counting ? <TeamTrack c={c} hidden={hidden} /> : <IconLine icon={UsersRound} tone="soft" text="يبدأ المسار مع بداية الاحتساب. حتى ذلك الحين تتابعين من انضمّ." />}

      <SheetHeading>{c.mine ? "المنضمات ومساهماتهن" : "المنضمات"}</SheetHeading>
      {!c.mine ? (
        <Members c={c} />
      ) : rows.length === 0 ? (
        <Txt kind="small" tone="soft">{membersLine(c)}. تظهر كل مسوّقة هنا فور انضمامها.</Txt>
      ) : (
        <View style={s.rows} accessibilityRole="list" testID="challenge-rows">
          {rows.map((row) => {
            const raw = rowShare(c, row);
            const part = { ...raw, contribution: maskMoney(raw.contribution, hidden), share: raw.share && maskMoney(raw.share, hidden) };
            return (
              <View key={row.member_id} style={s.row} accessible accessibilityRole="text"
                accessibilityLabel={[row.name, `المساهمة ${part.contribution}`, part.share ? `${part.note}: ${part.share}` : ""].filter(Boolean).join("، ")}>
                <View style={stacked ? s.rowStack : s.rowLine}>
                  <Txt kind="body" style={[s.bold, !stacked && s.flex]}>{row.name}</Txt>
                  <Txt kind="small" tone="soft" style={tabular}>{part.contribution}</Txt>
                </View>
                {part.share && (
                  <View style={stacked ? s.rowStack : s.rowLine}>
                    <Txt kind="caption" tone="soft" style={!stacked && s.flex}>{part.note}</Txt>
                    <Txt kind="small" style={[s.bold, tabular]}>{part.share}</Txt>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
      {c.state === "open" && counting && rows.some((row) => row.contribution > 0) && <Txt kind="caption" tone="soft">{ESTIMATE_NOTE.replace("نصيب تقديري", "الحصص تقديرية")}</Txt>}
      {c.state === "reached" && <Txt kind="caption" tone="soft">{maskMoney(`مجموع الفريق ${challengeAmount(c, c.total)}. تبقى الحصص تقديرية حتى تُعتمد النتائج وتُقيَّد في الأرصدة.`, hidden)}</Txt>}

      {c.hold && !hidden && (
        <>
          <SheetHeading>أين الجائزة الآن؟</SheetHeading>
          <PrizeParts c={c} />
        </>
      )}

      <SheetHeading>ثلاثة مواعيد</SheetHeading>
      <Moments c={c} now={now} />
      {live && c.mine && !canCancel && !refused && <Txt kind="caption" tone="soft">انضمّت مسوّقات إلى التحدّي أو أُغلق الانضمام: الإلغاء الآن من الإدارة فقط.</Txt>}
    </Sheet>
  );
}

/** The first read of the studio. */
export function StudioSkeleton() {
  const s = useStyles();
  return (
    <View style={s.page} accessible accessibilityLabel="تُحمَّل تحديات الفريق">
      <SkeletonBlock height={30} width="50%" />
      <SkeletonBlock height={220} radius={20} />
      <SkeletonBlock height={120} radius={20} />
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  stretch: { alignSelf: "stretch" },
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  head: { ...rtlRow, alignItems: "flex-start", gap: space.md, flexWrap: "wrap" },
  notice: { padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  card: { gap: space.md },
  badge: { alignSelf: "flex-start" },
  confirm: { gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderColor: c.line },
  actions: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  action: { flexGrow: 1, flexBasis: 130 },
  past: { borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, paddingHorizontal: space.md },
  pastHead: { ...rtlRow, gap: space.sm, minHeight: touch + 8 },
  pastRow: { gap: space.xs, paddingVertical: space.md, borderTopWidth: 1, borderColor: c.line },
  rows: { gap: space.sm },
  row: { gap: 2, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  rowLine: { ...rtlRow, alignItems: "baseline", gap: space.md },
  rowStack: { gap: 2 },
}));
