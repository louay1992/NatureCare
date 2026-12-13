// «حسابي»: her earnings from the team by period (the split of her supervision; «التفاصيل» opens the full screen, and
// «كشفي» her statement), her vouchers to the team, her teams (code and name), her notices, the leader sections she
// already had (challenges, purchases, ads, investment: passed in from App as `extras`), and sign-out.
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, Share, View } from "react-native";
import { Award, Bell, Eye, EyeOff, KeyRound, ReceiptText } from "lucide-react-native";
import { CopyCode, PartsBar, StatePanel, WalletEntry } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { supervisor, type SupervisorTeam } from "./data";
import { useLoad } from "./useLoad";
import { VoucherLog } from "./VoucherLog";
import { GoogleAccount } from "../screens/GoogleAccount";
import { accountReads, earningsHeading } from "./accountReads";
import { draftFor, joinCodeView, recordJoinCodeChange, recordJoinCodeUnsure, settleJoinCodes, type JoinCodeChanges, type TeamDraft } from "./joinCode";
import { ListCard, Line, Loading, Problem, StaleProblem, message, money } from "./parts";
import type { Period } from "./tabs";

export function AccountTab({ name, team, sessionRead, period, hidden, setHidden, openLeader, openEarnings, openStatement, openPoints, logout, onTeamChanged, active = true, refreshKey = 0 }: {
  active?: boolean; refreshKey?: number; openEarnings: () => void; openStatement: () => void; openPoints: () => void;
  /** The session as last read (its teams array): a new value is a read made after every save before it (joinCode.ts). */
  sessionRead: unknown;
  name: string; team: SupervisorTeam; period: Period; hidden: boolean; setHidden: (v: boolean) => void;
  openLeader: () => void; logout: () => void; onTeamChanged: () => void;
}) {
  const palette = usePalette();
  const reads = accountReads({ team: team.id, period, refreshKey, active });
  const earnings = useLoad(() => supervisor.teamEarnings(team.id, period), reads.earnings.key, reads.earnings.refresh, reads.earnings.enabled);
  const notices = useLoad(() => supervisor.notices(), reads.notices.key, reads.notices.refresh, reads.notices.enabled);
  // Drafts, notes and the last code change belong to the team they were made on (NC355-18): switching teams never
  // carries a draft into another team's check or change, and the code the server returned shows and shares at once,
  // whether the session refresh that follows is slow, fails or succeeds.
  const [codeDraft, setCodeDraft] = useState<TeamDraft>();
  const [renameDraft, setRenameDraft] = useState<TeamDraft>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ team: string; ok: boolean; text: string }>();
  // Per team, the code each save returned, until the session is read again after it: that read settles every team.
  const [changed, setChanged] = useState<JoinCodeChanges>({});
  const settled = settleJoinCodes(changed, sessionRead);
  if (settled !== changed) setChanged(settled);
  // The read on screen when a save answers (not when it was pressed: a read can land while the request is out).
  const latestRead = useRef(sessionRead);
  useEffect(() => { latestRead.current = sessionRead; }, [sessionRead]);
  const code = draftFor(codeDraft, team.id);
  const rename = draftFor(renameDraft, team.id);
  const joinCode = joinCodeView(team, settled);
  const shownNote = note?.team === team.id ? note : undefined;
  const act = async (work: (id: string) => Promise<unknown>, done: string) => {
    if (busy) return;
    const id = team.id;
    setBusy(true); setNote(undefined);
    try {
      await work(id);
      setNote({ team: id, ok: true, text: done });
      setCodeDraft((d) => (d?.team === id ? undefined : d)); setRenameDraft((d) => (d?.team === id ? undefined : d));
      onTeamChanged();
    } catch (problem) { setNote({ team: id, ok: false, text: message(problem) }); } finally { setBusy(false); }
  };
  const e = earnings.data?.totals;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
        <View>
          <Txt kind="title" accessibilityRole="header">{name}</Txt>
          <Txt kind="small" tone="soft">{`مشرفة ${team.name}${team.manager_name ? " · خط " + team.manager_name : ""}`}</Txt>
        </View>
        <Button small variant="ghost" title={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} icon={hidden ? Eye : EyeOff} onPress={() => setHidden(!hidden)} testID="toggle-amounts" />
      </View>

      <Txt kind="heading">{earningsHeading(period)}</Txt>
      {earnings.error && !e ? <Problem message={earnings.error} retry={earnings.reload} /> : !e ? <Loading label="جارٍ تحميل الأرباح" count={2} /> : (
        <>
        {!!earnings.error && <StaleProblem message={earnings.error} retry={earnings.reload} testID="earnings-stale" />}
        <ListCard testID="earnings" onPress={openEarnings} label="أرباحي من الفريق: التفاصيل حسب المسوّقة والطلب">
          <Line label="أُضيف إلى رصيدي" value={hidden ? "••••" : money(e.net.credited)} strong tone="success" />
          <Line label="متوقَّع عند التسليم أو مبلغ الشحن" value={hidden ? "••••" : money(e.net.expected)} />
          <Line label="رُدّ مع المرتجعات" value={hidden ? "••••" : money(e.net.reversed)} tone={Number(e.net.reversed) ? "danger" : undefined} />
          {Number(e.deputy.credited) + Number(e.deputy.expected) > 0 && <Line label="ذهب إلى نائبة الفريق" value={hidden ? "••••" : money(e.deputy.credited)} />}
          {/* Like with like: both shares as credited in the period, before returns. */}
          {!hidden && Number(e.net.credited) + Number(e.deputy.credited) > 0 && Number(e.deputy.credited) > 0 && (
            <PartsBar testID="earnings-split" label={`أُضيف من الإشراف ${money(e.gross.credited)}`} parts={[
              { key: "me", label: "حصتي", value: Number(e.net.credited), text: money(e.net.credited), tone: "paid" },
              { key: "deputy", label: "النائبة", value: Number(e.deputy.credited), text: money(e.deputy.credited), tone: "held" },
            ]} />
          )}
          <Button small variant="ghost" title="التفاصيل حسب المسوّقة والطلب" onPress={openEarnings} testID="earnings-open" />
        </ListCard>
        <WalletEntry title="كشفي" caption="كل ما دخل رصيدكِ وما خرج منه، مع الرصيد قبل كل حركة وبعدها"
          icon={(color) => <ReceiptText size={22} color={color} aria-hidden />} onPress={openStatement} testID="statement-open" />
        </>
      )}

      {/* Her own points and level (NC355-13): outside the earnings read, so a failed earnings read never hides them. */}
      <WalletEntry title="نقاطي ومستواي" caption="نقاط مبيعاتكِ باسمكِ ومستواكِ في النادي"
        icon={(color) => <Award size={22} color={color} aria-hidden />} onPress={openPoints} testID="points-entry" />

      <Txt kind="heading">قسائمي للفريق</Txt>
      <VoucherLog team={team.id} hidden={hidden} read={reads.vouchers} />

      <Txt kind="heading">فريقي</Txt>
      {shownNote && <Banner tone={shownNote.ok ? "success" : "danger"} message={shownNote.text} />}
      <ListCard testID="team-card">
        <Line label="الاسم" value={team.name} strong />
        <Line label="هامش الفريق" value={`${team.margin}%`} />
        {/* Full width, with its own label: in a row with no width its code text collapsed to nothing (run 49071709427). */}
        {joinCode.shareable ? (
          <CopyCode code={joinCode.code} label="كود الانضمام" mode="share" testID="team-code-share"
            onCopy={(value) => Share.share({ message: `انضمّي إلى فريقي في NatureCare بالكود ${value}` }).then(() => true, () => false)} />
        ) : (
          // A save whose reply was lost, or a code another team just took: nothing is shared until the session is read.
          <View testID="team-code-unsure" style={{ gap: space.xs }}>
            <Txt kind="small" tone="soft">كود الانضمام</Txt>
            <Txt kind="small" tone="warning">لم نتأكد بعد من كود هذا الفريق بعد آخر تغيير، فالمشاركة متوقفة حتى نقرأه من جديد.</Txt>
            <Button small variant="ghost" title="التحقق الآن" onPress={onTeamChanged} testID="team-code-recheck" />
          </View>
        )}
        <Field label="كود جديد للفريق" icon={KeyRound} autoCapitalize="characters" value={code} onChangeText={(value) => setCodeDraft({ team: team.id, value })} testID="team-code" ltr />
        <Button variant="secondary" title="تغيير الكود" loading={busy} disabled={code.trim().length < 4} testID="team-code-save"
          onPress={() => { const value = code.trim(); void act(async (id) => {
            const check = await supervisor.codeCheck(id, value) as { ok?: boolean; error?: string; suggestion?: string };
            if (!check.ok) throw Error(check.error ? check.error + (check.suggestion ? ` — جرّبي ${check.suggestion}` : "") : "الكود غير متاح");
            let result: unknown;
            // A lost reply may or may not have committed: the save stays unresolved (not shared) and the session is read.
            try { result = await supervisor.codeChange(id, value); }
            catch (problem) { setChanged((c) => recordJoinCodeUnsure(c, id, latestRead.current, value)); onTeamChanged(); throw problem; }
            setChanged((c) => recordJoinCodeChange(c, id, result, latestRead.current));
          }, "تغيّر كود الانضمام. الكود القديم لم يعد يعمل."); }} />
        <Field label="اسم جديد للفريق" value={rename} onChangeText={(value) => setRenameDraft({ team: team.id, value })} testID="team-rename" />
        <Button variant="secondary" title="تغيير الاسم" loading={busy} disabled={rename.trim().length < 2} testID="team-rename-save"
          onPress={() => { const value = rename.trim(); void act((id) => supervisor.rename(id, value), "تغيّر اسم الفريق."); }} />
      </ListCard>

      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        <Bell size={20} color={palette.brand} aria-hidden />
        <Txt kind="heading">إشعاراتي</Txt>
        {!!notices.data?.unread && <Txt kind="small" tone="gold">{`${notices.data.unread} جديدة`}</Txt>}
      </View>
      {notices.error && !notices.data ? <Problem message={notices.error} retry={notices.reload} />
        : !notices.data ? <Loading label="جارٍ تحميل الإشعارات" count={2} />
        : notices.data.items.length === 0 ? <StatePanel title="لا إشعارات" body="قرارات الإدارة وطلبات الانضمام وتغييرات النيابة تصلكِ هنا." />
        : notices.data.items.slice(0, 15).map((n) => (
          <ListCard key={n.id} testID="notice" onPress={n.read ? undefined : () => { void supervisor.noticeRead(n.id).then(notices.reload).catch(() => {}); }} label={n.title}>
            <Txt kind="body" style={{ fontWeight: n.read ? "400" : "700" }}>{n.title}</Txt>
            {!!n.body && <Txt kind="small" tone="soft">{n.body}</Txt>}
            <Txt kind="caption" tone="faint">{formatDate(n.created_at)}</Txt>
          </ListCard>
        ))}

      <ListCard testID="leader-entry" label="تحدياتي وأهدافي ومشترياتي" onPress={openLeader}>
        <Txt kind="body" style={{ fontWeight: "700" }}>تحدياتي وأهدافي ومشترياتي</Txt>
        <Txt kind="small" tone="soft">تحدّي الفريق، وأهدافكِ الشخصية، والشراء من رصيدكِ، والإعلانات والاستثمار حين تفتحها الإدارة لكِ.</Txt>
      </ListCard>
      <GoogleAccount />
      <Button title="تسجيل الخروج" variant="ghost" onPress={logout} testID="supervisor-logout" />
    </ScrollView>
  );
}
