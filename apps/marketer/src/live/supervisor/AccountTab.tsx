// Team management lives beside her shop account. The selected team scopes earnings, vouchers, pricing and invitations.
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Award, ChevronLeft, Trophy, KeyRound, PenLine, ReceiptText, Ticket, UsersRound, Wallet } from "lucide-react-native";
import { PartsBar, Segmented, ScreenTransition } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { supervisor, type SupervisorTeam } from "./data";
import { Updated } from "./TeamRecords";
import { useLoad } from "./useLoad";
import { VoucherLog } from "./VoucherLog";
import { periods } from "./tabs";
import { accountReads, earningsHeading } from "./accountReads";
import { draftFor, joinCodeView, normalizeJoinCode, recordJoinCodeChange, recordJoinCodeUnsure, type TeamDraft } from "./joinCode";
import { InviteCode, useTeamCodes } from "./TeamCodes";
import { TeamActions, Tool } from "./TeamActions";
import { rtlRow, Sheet } from "../storefront/controls";
import { TeamHeading, ListCard, Line, Loading, Problem, StaleProblem, message, money } from "./parts";
import type { Period } from "./tabs";

export function AccountTab({ chooseRecipient, name, team, sessionRead, period, hidden, setPeriod, openLeader, openEarnings, openStatement, openPoints, onTeamChanged, active = true, refreshKey = 0 }: {
  chooseRecipient: () => void; active?: boolean; refreshKey?: number; openEarnings: () => void; openStatement: () => void; openPoints: () => void;
  /** The session as last read (its teams array): a new value is a read made after every save before it (joinCode.ts). */
  sessionRead: unknown;
  name: string; team: SupervisorTeam; period: Period; hidden: boolean; setPeriod: (period: Period) => void;
  openLeader: () => void; onTeamChanged: () => void;
}) {
  const palette = usePalette();
  const [section, select] = useState<"settings" | "finance">("settings");
  const [edit, setEdit] = useState<{ team: string; field: "code" | "rename" }>();
  const editing = edit?.team === team.id ? edit.field : undefined;
  const reads = accountReads({ team: team.id, period, refreshKey, active, section });
  const earnings = useLoad(() => supervisor.teamEarnings(team.id, period), reads.earnings.key, reads.earnings.refresh, reads.earnings.enabled);
  // Drafts, notes and the last code change belong to the team they were made on (NC355-18): switching teams never
  // carries a draft into another team's check or change, and the code the server returned shows and shares at once,
  // whether the session refresh that follows is slow, fails or succeeds.
  const [codeDraft, setCodeDraft] = useState<TeamDraft>();
  const [renameDraft, setRenameDraft] = useState<TeamDraft>();
  const [busy, setBusy] = useState<"code" | "rename" | null>(null);
  const [note, setNote] = useState<{ team: string; field: "code" | "rename"; ok: boolean; text: string }>();
  const { setChanged, setSaving, settled } = useTeamCodes();
  const confirmed = joinCodeView(team, settled);
  // The read on screen when a save answers (not when it was pressed: a read can land while the request is out).
  const latestRead = useRef(sessionRead);
  useEffect(() => { latestRead.current = sessionRead; }, [sessionRead]);
  const code = draftFor(codeDraft, team.id);
  const rename = draftFor(renameDraft, team.id);
  const normalized = normalizeJoinCode(code);
  const shownNote = note?.team === team.id ? note : undefined;
  const act = async (field: "code" | "rename", work: (id: string) => Promise<unknown>, done: string) => {
    if (busy) return;
    const id = team.id;
    setBusy(field); setNote(undefined);
    if (field === "code") setSaving(true);
    try {
      await work(id);
      setNote({ team: id, field, ok: true, text: done });
      setEdit(current => current?.team === id ? undefined : current);
      const clear = field === "code" ? setCodeDraft : setRenameDraft;
      clear((d) => (d?.team === id ? undefined : d));
      onTeamChanged();
    } catch (problem) { setNote({ team: id, field, ok: false, text: message(problem) }); }
    finally { setBusy(null); if (field === "code") setSaving(false); }
  };
  const e = earnings.data?.totals;
  const toggle = (field: "rename" | "code") => {
    setNote(undefined);
    setEdit(editing === field ? undefined : { team: team.id, field });
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
        <Segmented label="أقسام الإدارة" value={section} onChange={select} disabled={!!busy}
          options={[
            { key: "settings", label: "الفريق", testID: "manage-team" },
            { key: "finance", label: "المالية", testID: "manage-finance" },
          ]} />
      </View>
      <ScreenTransition kind="fade" initial={false} transitionKey={section}>
        <ScrollView key={section + team.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl }}>
          {section === "settings" && <>
            <ListCard testID="team-card">
              <View style={[rtlRow, { gap: space.sm }]}>
                <UsersRound size={23} color={palette.brand} aria-hidden />
                <View style={{ flex: 1 }}>
                  <Txt kind="heading" tone="brand">{team.name}</Txt>
                  <Txt kind="small" tone="soft">{[name, team.manager_name && "مديرة المبيعات " + team.manager_name].filter(Boolean).join(" · ")}</Txt>
                </View>
              </View>
              <InviteCode team={team} testID="team-code-share" onRetry={onTeamChanged} />
              <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]}>
                <View style={{ flexGrow: 1, flexBasis: 115 }}>
                  <Button small variant="secondary" title="تعديل الكود" icon={KeyRound}
                    disabled={!!busy || !confirmed.shareable} testID="edit-code" onPress={() => toggle("code")} />
                </View>
                <View style={{ flexGrow: 1, flexBasis: 115 }}>
                  <Button small variant="secondary" title="تعديل الاسم" icon={PenLine}
                    disabled={!!busy} testID="edit-name" onPress={() => toggle("rename")} />
                </View>
              </View>
              {shownNote?.ok && <Banner tone="success" message={shownNote.text} />}
            </ListCard>
            {active && editing && <Sheet title={editing === "code" ? "تعديل كود الفريق" : "تعديل اسم الفريق"} busy={!!busy} onClose={() => setEdit(undefined)}>
              <View style={{gap:space.md}}>
                <Txt kind="small" tone="soft">{team.name}</Txt>
                {editing === "code" ? <>
                  <Line label="الكود الحالي" value={confirmed.shareable && confirmed.code ? confirmed.code : "بانتظار التحديث"} strong />
                  <Field label="كود جديد للفريق" icon={KeyRound} value={code} editable={!busy}
                    hint="أدخلي 6 أرقام. يتوقف الكود القديم للتسجيلات الجديدة بعد التأكيد."
                    error={code && !/^[0-9]{6}$/.test(normalized) ? "أدخلي 6 أرقام." : undefined} keyboardType="number-pad"
                    onChangeText={(value) => { setCodeDraft({ team: team.id, value }); setNote(undefined); }} testID="team-code" ltr />
                  {/^[0-9]{6}$/.test(normalized) && (confirmed.code === normalized
                    ? <Txt tone="warning">هذا هو الكود الحالي. اختاري كوداً مختلفاً.</Txt>
                    : <Line label="الكود بعد التغيير" value={normalized} strong />)}
                  {shownNote?.field === "code" && <Banner tone={shownNote.ok ? "success" : "danger"} message={shownNote.text} />}
                  <Button title="تأكيد تغيير الكود" loading={busy === "code"} disabled={!!busy || !confirmed.shareable || normalized === confirmed.code || !/^[0-9]{6}$/.test(normalized)} testID="team-code-save"
                    onPress={() => { const value = normalized; void act("code", async (id) => {
                      const check = await supervisor.codeCheck(id, value) as { ok?: boolean; error?: string; suggestion?: string };
                      if (!check.ok) throw Error(check.error ? check.error + (check.suggestion ? ` — جرّبي ${check.suggestion}` : "") : "الكود غير متاح");
                      let result: unknown;
                      // A lost reply may or may not have committed: the save stays unresolved (not shared) and the session is read.
                      try { result = await supervisor.codeChange(id, value); }
                      catch (problem) { setChanged((c) => recordJoinCodeUnsure(c, id, latestRead.current, value)); onTeamChanged(); throw problem; }
                      setChanged((c) => recordJoinCodeChange(c, id, result, latestRead.current));
                    }, "تغيّر كود الانضمام. الكود القديم لم يعد يعمل."); }} />
                </> : <>
                  <Field label="اسم جديد للفريق" icon={PenLine} value={rename} maxLength={120} editable={!busy}
                    error={rename && rename.trim().length < 2 ? "أدخلي حرفين على الأقل." : undefined}
                    onChangeText={(value) => { setRenameDraft({ team: team.id, value }); setNote(undefined); }} testID="team-rename" />
                  {shownNote?.field === "rename" && <Banner tone={shownNote.ok ? "success" : "danger"} message={shownNote.text} />}
                  <Button title="تأكيد تغيير الاسم" loading={busy === "rename"}
                    disabled={!!busy || rename.trim().length < 2 || rename.trim() === team.name} testID="team-rename-save"
                    onPress={() => { const value = rename.trim(); void act("rename", (id) => supervisor.rename(id, value), "تغيّر اسم الفريق."); }} />
                </>}
                <Button title="إلغاء" variant="ghost" disabled={!!busy} onPress={() => setEdit(undefined)} />
              </View>
            </Sheet>}
            <TeamActions key={team.id} team={team} hidden={hidden} active={active} onTeamChanged={onTeamChanged} />
            <Tool title="تحدياتي وأهدافي ومشترياتي" caption="إدارة التحديات ومتابعة أهدافكِ وخدماتكِ" icon={Trophy}
              testID="leader-entry" onPress={openLeader} />
          </>}
          {section === "finance" && <>
            <TeamHeading icon={Wallet} title={team.name} />
            <Segmented dense label="فترة الأرباح" value={String(period) as "7" | "30" | "90"} options={periods}
              onChange={(value) => setPeriod(Number(value) as Period)} />
            <Txt kind="body" accessibilityRole="header" style={{ fontFamily: font.bold }}>{earningsHeading(period)}</Txt>
            {earnings.error && !e ? <Problem message={earnings.error} retry={earnings.reload} /> : !e ? <Loading label="جارٍ تحميل الأرباح" count={2} /> : (
              <>
              <Updated at={earnings.updatedAt} />
          {!!earnings.error && <StaleProblem message={earnings.error} retry={earnings.reload} testID="earnings-stale" />}
              <ListCard testID="earnings">
                <Line label="أُضيف إلى رصيدي" value={hidden ? "••••" : money(e.net.credited)} strong tone="success" />
                <Line label="بانتظار التسليم أو التحصيل" value={hidden ? "••••" : money(e.net.expected)} />
                <Line label="رُدّ مع المرتجعات" value={hidden ? "••••" : money(e.net.reversed)} tone={Number(e.net.reversed) ? "danger" : undefined} />
                {Number(e.deputy.credited) + Number(e.deputy.expected) > 0 && <Line label="أُضيف للنائبة" value={hidden ? "••••" : money(e.deputy.credited)} />}
                {/* Like with like: both shares as credited in the period, before returns. */}
                {!hidden && Number(e.net.credited) + Number(e.deputy.credited) > 0 && Number(e.deputy.credited) > 0 && (
                  <PartsBar testID="earnings-split" label={`أُضيف من الإشراف ${money(e.gross.credited)}`} parts={[
                    { key: "me", label: "حصتي", value: Number(e.net.credited), text: money(e.net.credited), tone: "paid" },
                    { key: "deputy", label: "النائبة", value: Number(e.deputy.credited), text: money(e.deputy.credited), tone: "held" },
                  ]} />
                )}
                <Button small variant="ghost" title="التفاصيل حسب المسوّقة والطلب" icon={ChevronLeft} onPress={openEarnings} testID="earnings-open" />
              </ListCard>
              </>
            )}

            <Tool title="كشفي" caption="حركات رصيدي قبل كل عملية وبعدها" icon={ReceiptText} onPress={openStatement} testID="statement-open" />
            <Tool title="نقاطي ومستواي" caption="نقاط مبيعاتكِ الشخصية" icon={Award} onPress={openPoints} testID="points-entry" />
            <TeamHeading icon={Ticket} title="مكافآت الفريق" />
            <Button title="إرسال مكافأة" testID="reward-recipient" onPress={chooseRecipient} />
            <VoucherLog team={team.id} hidden={hidden} read={reads.vouchers} />
          </>}
        </ScrollView>
      </ScreenTransition>
    </View>
  );
}
