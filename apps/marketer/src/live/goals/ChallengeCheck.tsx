// «تحدّي الفريق» · the check before announcing. The server says what announcing would do: her available balance, the
// prize that would be held and what stays available after it, whether the product can cover the target, how the prize
// would be shared, every rule of the challenge in words (what counts and from when, how it closes and pays, what a return
// after the payout or a transfer does), and everything that stops the announcement. Announcing is one deliberate gesture
// (the kit's slide to confirm); the server announces and holds the prize in one step, and announcing the same
// challenge again changes nothing there, so a lost reply is checked, never guessed (motion map rows 11 and 20).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { CircleAlert, CircleCheck, LockKeyhole, PackageCheck, PackageX, Pin } from "lucide-react-native";
import { Landing, SkeletonBlock, SlideToConfirm } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { formatMoney } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, shadow, space } from "../../design/tokens";
import { confirmOnDevice } from "../authProtection";
import { maskMoney } from "../storefront/club";
import { rtlRow, Sheet } from "../storefront/controls";
import { checkChallenge, loadChallenges, publishChallenge } from "./api";
import { sharingLines, stockLine, withPolicies, type Challenge, type ChallengeCheck, type ChallengesPage } from "./challenge";
import { reviewSchedule } from "./challengeWindow";
import { ChallengeEligibility } from "./ChallengeEligibility";
import { eligibilityIssue } from "./teamEligibility";
import { serverNow, Fact, GoalRow, IconLine, Moments, PrizeBlock, problemOf, SheetHeading, TermsList, useStacked, type Problem } from "./ChallengeParts";
import { GOALS_MOTION } from "./motion";

/** What is fixed once the challenge is announced. */
const AFTER_ANNOUNCING = [
  "الهدف والجائزة والمنتج والمواعيد تثبت عند الإعلان ولا تُعدَّل بعده.",
  "تُحجز الجائزة كاملة من رصيدكِ المتاح فوراً، وتبقى خارج طلبات القبض حتى ينتهي التحدّي.",
  "التراجع ممكن ما دامت لم تنضم أي مسوّقة. بعد أول انضمام يصير الإلغاء من الإدارة فقط.",
  "إن لم يبلغ الفريق الهدف في المدة تعود الجائزة كاملة إلى رصيدكِ.",
];

export function ChallengeCheckSheet({ challenge, page, now, walletLock, requireVerification, hideAmounts = false, onAnnounced, onEdit, onPage, onClose }: {
  challenge: Challenge; page: ChallengesPage; now: number; walletLock: boolean; requireVerification: boolean; hideAmounts?: boolean;
  /** The server announced it and held the prize. */
  onAnnounced: (challenge: Challenge) => void; onEdit: () => void;
  /** A page read again while checking an announcement whose reply was lost. */
  onPage: (page: ChallengesPage) => void; onClose: () => void;
}) {
  const s = useStyles();
  const color = usePalette();
  const stacked = useStacked();
  const notify = useNotify();
  const haptic = useKitHaptics();
  const [check, setCheck] = useState<{ data?: ChallengeCheck; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const [unlocked, setUnlocked] = useState(!walletLock && !hideAmounts);
  useEffect(() => {
    if (!walletLock && !hideAmounts) return;
    const sub = AppState.addEventListener("change", (state) => { if (state === "background") setUnlocked(false); });
    return () => sub.remove();
  }, [walletLock, hideAmounts]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Challenge | null>(challenge.state === "open" || challenge.state === "reached" ? challenge : null);
  // The slide itself announced it (it then shows its own completed state above «تمام»).
  const [announcedHere, setAnnouncedHere] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // The reply to an announcement was lost: the next step is to ask the server what happened, not to announce again.
  const [unsure, setUnsure] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [note, setNote] = useState("");
  const running = useRef(false);
  const mounted = useRef(true);
  const close = useRef<(() => void) | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (done) return;
    let current = true;
    void checkChallenge(challenge.id).then((data) => { if (current) setCheck({ data }); })
      .catch((e: Error) => { if (current) setCheck({ error: problemOf(e).message }); });
    return () => { current = false; };
    // `done` ends the checks; it is not a reason to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge.id, attempt]);
  const recheck = useCallback(() => { setCheck({}); setAttempt((n) => n + 1); }, []);

  const data = check.data;
  const hidden = !unlocked;
  const shown = withPolicies(data?.challenge.id ? data.challenge : challenge, page.policies);
  const teamName = shown.team || page.teams.find((team) => team.id === shown.team_id)?.name;
  const stock = data ? stockLine(data.stock) : null;

  const dateIssue = data?.canPublish ? reviewSchedule(shown, now, page.policies.max_days) : null;
  const memberIssue = data ? eligibilityIssue(data) : null;
  const blockedByMembers = data?.blockers.some((b) => b.code === "all_busy" || b.code === "no_marketers");

  async function announce() {
    if (running.current || done || unsure || !data?.canPublish || dateIssue || memberIssue || blockedByMembers) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    setNote("");
    try {
      // The verification dialog may remain open across a schedule boundary.
      if (requireVerification && !(await confirmOnDevice("تأكيد حجز الجائزة من رصيدكِ").catch(() => false))) {
        if (mounted.current) setProblem({ message: "أُلغي التحقق على الجهاز، ولم يُعلن التحدّي ولم يُحجز أي مبلغ.", connection: false });
        return;
      }
      if (!mounted.current) return;
      const invalid = reviewSchedule(shown, serverNow(), page.policies.max_days);
      if (invalid) {
        setProblem({ message: invalid, connection: false });
        recheck();
        return;
      }
      const next = await publishChallenge(challenge.id, data.revision);
      if (!mounted.current) return;
      setDone(next);
      setAnnouncedHere(true);
      setUnsure(false);
      notify(true);
      onAnnounced(next);
    } catch (e) {
      if (!mounted.current) return;
      const p = problemOf(e);
      setProblem(p);
      notify(false);
      if (p.connection) setUnsure(true);
      // A refusal: the blockers are read again, so the sheet shows what stops it now.
      else recheck();
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  /** After a lost reply: the page says whether the challenge was announced. */
  async function verify() {
    if (running.current) return;
    running.current = true;
    setVerifying(true);
    try {
      const next = await loadChallenges();
      if (!mounted.current) return;
      const found = next?.challenges.find((c) => c.id === challenge.id);
      if (next) onPage(next);
      if (found && (found.state === "open" || found.state === "reached")) {
        setDone(found); setProblem(null); setUnsure(false); notify(true); onAnnounced(found);
      } else {
        setUnsure(false); setProblem(null);
        setNote("لم يُعلن التحدّي بعد، ولم يُحجز أي مبلغ. يمكنكِ الإعلان الآن.");
        recheck();
      }
    } catch {
      if (mounted.current) setProblem({ message: "تعذّر التحقق الآن. لا تعيدي الإعلان قبل أن تتحققي: أعيدي التحقق حين يعود الاتصال.", connection: true });
    } finally {
      running.current = false;
      if (mounted.current) setVerifying(false);
    }
  }

  const slide = (
    <View style={s.slide}>
      <SlideToConfirm label="اسحبي لإعلان التحدّي وحجز الجائزة" armedLabel="أفلتي للإعلان" tappedLabel="اضغطي مرة أخرى للإعلان"
        busyLabel="جارٍ الإعلان وحجز الجائزة…" doneLabel="أُعلن التحدّي" failedLabel="تعذّر الإعلان، اسحبي مرة أخرى"
        accessibilityLabel="إعلان التحدّي وحجز الجائزة" accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للإعلان"
        busy={busy} done={!!done} onConfirm={announce} onHaptic={haptic} testID="challenge-announce" thumbTestID="challenge-announce-thumb" style={shadow.raised} />
    </View>
  );
  const footer = done ? (
    <>
      {announcedHere && slide}
      <Button title="تمام" variant={announcedHere ? "secondary" : "primary"} onPress={() => close.current?.()} />
    </>
  ) : unsure ? (
    <>
      {problem && <Banner tone="warning" animate={false} message={`${problem.message} قد يكون الإعلان وصل إلى النظام: تحققي قبل أي محاولة جديدة.`} />}
      <Button title="التحقق من الإعلان" loading={verifying} onPress={() => void verify()} />
    </>
  ) : data?.canPublish && !dateIssue && !memberIssue && !blockedByMembers ? (
    <>
      {problem && <Banner tone="danger" animate={false} message={problem.message} />}
      {!!note && <Banner tone="info" animate={false} message={note} />}
      {slide}
      <Txt kind="caption" tone="soft" style={s.center}>{maskMoney(`يُحجز ${formatMoney(data.balance.prize)} من رصيدكِ فور الإعلان.`, hidden)}</Txt>
    </>
  ) : data ? (
    <>
      {problem && <Banner tone="danger" animate={false} message={problem.message} />}
      {!!dateIssue && <Banner tone="warning" message={dateIssue} />}
      {!!memberIssue && !blockedByMembers && <Banner tone="warning" message={memberIssue} />}
      <Button title="تعديل المسودة" onPress={() => { onEdit(); close.current?.(); }} />
      <Button title="إعادة الفحص" variant="ghost" small onPress={recheck} />
    </>
  ) : check.error ? (
    <Button title="إعادة الفحص" onPress={recheck} />
  ) : undefined;

  return (
    <Sheet title={done ? "أُعلن التحدّي" : "مراجعة قبل الإعلان"} expanded busy={busy || verifying} onClose={onClose} closeRef={close} footer={footer}>
      {done ? (
        <Landing ms={GOALS_MOTION.swap} style={s.done} testID="challenge-announced">
          <View style={s.doneTile}><LockKeyhole size={28} color={color.goldInk} strokeWidth={1.8} aria-hidden /></View>
          <Txt kind="title" accessibilityRole="header" style={s.center}>الجائزة محجوزة من رصيدكِ</Txt>
          <Txt kind="body" tone="soft" style={s.center}>
            {maskMoney(`حُجزت ${formatMoney(done.prize)} لتحدّي «${done.title}»، وصار التحدّي ظاهراً لمسوّقات فريقكِ.`, hidden)}
          </Txt>
          <View style={s.next}>
            <IconLine icon={CircleCheck} tone="success" text="تتابعين من انضمّ وتقدّم الفريق من بطاقة التحدّي." />
            <IconLine icon={Pin} tone="soft" text="شروط التحدّي ثابتة الآن. التراجع ممكن ما دامت لم تنضم أي مسوّقة." />
          </View>
        </Landing>
      ) : (
        <>
          <View style={{ gap: space.xs }}>
            <Txt kind="heading">{maskMoney(shown.title, hidden)}</Txt>
            {!!teamName && <Txt kind="small" tone="brand" testID="challenge-review-team">{`فريق التحدّي · ${teamName}`}</Txt>}
            <GoalRow c={shown} hidden={hidden} />
          </View>
          <PrizeBlock c={shown} hidden={hidden} />

          {!!data?.eligibility && <ChallengeEligibility key={shown.team_id} eligibility={data.eligibility} />}

          <SheetHeading>رصيدكِ والحجز</SheetHeading>
          {data ? (
            <View style={s.panel} testID="challenge-balance">
              <Fact label="رصيدكِ المتاح الآن" value={maskMoney(formatMoney(data.balance.available), hidden)} stacked={stacked} />
              <Fact label="تُحجز للجائزة" value={maskMoney(formatMoney(data.balance.prize), hidden)} stacked={stacked} tone="gold" />
              <View style={s.rule} />
              <Fact label="المتاح بعد الإعلان" value={maskMoney(formatMoney(data.balance.after), hidden)} strong stacked={stacked} />
              {!data.balance.enough && <IconLine icon={CircleAlert} tone="soft" text="رصيدكِ المتاح أقل من الجائزة، فلا يُحجز شيء ولا يُعلن التحدّي." />}
              {hidden && <Button title="إظهار أرقام الرصيد" variant="ghost" small onPress={() => {
                if (!walletLock) { setUnlocked(true); return; }
                void confirmOnDevice("إظهار الرصيد").then((ok) => {
                  if (ok && mounted.current && AppState.currentState !== "background") setUnlocked(true);
                }).catch(() => {});
              }} />}
            </View>
          ) : check.error ? (
            <Banner tone="warning" animate={false} message={`${check.error} لم يُحجز أي مبلغ.`} />
          ) : (
            <View style={s.panel} accessible accessibilityLabel="يُفحص رصيدكِ والمخزون الآن">
              <SkeletonBlock height={22} /><SkeletonBlock height={22} width="80%" /><SkeletonBlock height={28} width="90%" />
            </View>
          )}

          {stock && (
            <>
              <SheetHeading>توفر المنتج</SheetHeading>
              <IconLine icon={stock.ok ? PackageCheck : PackageX} tone={stock.ok ? "success" : "soft"} text={stock.text} />
            </>
          )}

          {data && data.blockers.length > 0 && (
            <View style={s.blockers} accessibilityLiveRegion="polite" testID="challenge-blockers">
              <Txt kind="body" accessibilityRole="header" style={s.bold}>ما يمنع الإعلان الآن</Txt>
              {data.blockers.map((b) => (
                <View key={b.code + b.message} style={s.blocker}>
                  <CircleAlert size={18} color={color.danger} strokeWidth={2} aria-hidden />
                  <Txt kind="small" style={s.flex}>{maskMoney(b.message, hidden)}</Txt>
                </View>
              ))}
              <Txt kind="caption" tone="soft">لم يُحجز أي مبلغ. عالجي ما سبق ثم أعيدي الفحص.</Txt>
            </View>
          )}

          {data && !memberIssue && !blockedByMembers && (
            <>
              <SheetHeading>توزيع الجائزة</SheetHeading>
              <TermsList lines={sharingLines(data.sharing).map((line) => maskMoney(line, hidden))} />
            </>
          )}

          <SheetHeading>ثلاثة مواعيد</SheetHeading>
          <Moments c={shown} now={now} />

          {data && data.rules.length > 0 && (
            <View testID="challenge-rules" style={{ gap: space.sm }}>
              <SheetHeading>قواعد التحدّي كما تُعلن</SheetHeading>
              <TermsList lines={data.rules.map((rule) => maskMoney(rule.code === "join" && !data.revision && shown.terms.version === 2 ? "الانضمام مجاني واختياري حتى الموعد المحدّد أعلاه أو بلوغ الهدف. يبدأ احتساب كل مسوّقة من بداية التحدّي أو لحظة انضمامها، أيهما أحدث." : rule.text, hidden))} />
            </View>
          )}

          <SheetHeading>ما يثبت بعد الإعلان</SheetHeading>
          <TermsList lines={AFTER_ANNOUNCING} />
        </>
      )}
    </Sheet>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  center: { textAlign: "center" },
  panel: { gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  rule: { height: 1, backgroundColor: c.lineStrong },
  blockers: { gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.dangerSoft },
  blocker: { ...rtlRow, alignItems: "flex-start", gap: space.sm },
  slide: { paddingTop: space.xs },
  done: { alignItems: "center", gap: space.md, paddingVertical: space.lg },
  doneTile: { width: 64, height: 64, borderRadius: corners.lg, borderCurve: "continuous", backgroundColor: c.goldSoft, alignItems: "center", justifyContent: "center" },
  next: { alignSelf: "stretch", gap: space.sm, padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
}));
