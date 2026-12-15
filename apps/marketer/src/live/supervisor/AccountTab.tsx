// Team management lives beside her shop account. The selected team scopes earnings, pricing and invitations.
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Award, KeyRound, PenLine, ReceiptText } from "lucide-react-native";
import { Segmented, ScreenTransition } from "@naturecare/ui";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { supervisor, type SupervisorTeam } from "./data";
import { Updated } from "./TeamRecords";
import { useLoad } from "./useLoad";
import { FinanceCard, IdentityCard } from "./ManagementCards";
import { periods } from "./tabs";
import { accountReads } from "./accountReads";
import { draftFor, joinCodeView, normalizeJoinCode, recordJoinCodeChange, recordJoinCodeUnsure, type TeamDraft } from "./joinCode";
import { useTeamCodes } from "./TeamCodes";
import { TeamActions, Tool } from "./TeamActions";
import { Sheet } from "../storefront/controls";
import { Line, Loading, Problem, StaleProblem, message } from "./parts";
import type { Period } from "./tabs";

export function AccountTab({ initialFinance, name, team, sessionRead, period, hidden, setPeriod, openEarnings, openStatement, openPoints, onTeamChanged, active = true, refreshKey = 0 }: {
  initialFinance?: boolean; active?: boolean; refreshKey?: number; openEarnings: () => void; openStatement: () => void; openPoints: () => void;
  /** The session as last read (its teams array): a new value is a read made after every save before it (joinCode.ts). */
  sessionRead: unknown;
  name: string; team: SupervisorTeam; period: Period; hidden: boolean; setPeriod: (period: Period) => void;
  onTeamChanged: () => void;
}) {
  const [section, select] = useState<"settings" | "finance">(initialFinance ? "finance" : "settings");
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
      <ScreenTransition kind="fade" initial={false} transitionKey={section + team.id}>
        <ScrollView key={section + team.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl }}>
          {section === "settings" && <>
            <IdentityCard team={team} name={name} busy={!!busy} canEditCode={confirmed.shareable}
              edit={toggle} retry={onTeamChanged} />
            {shownNote?.ok && <Banner tone="success" message={shownNote.text} />}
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
          </>}
          {section === "finance" && <>
            <Segmented dense label="فترة الأرباح" value={String(period) as "7" | "30" | "90"} options={periods}
              onChange={(value) => setPeriod(Number(value) as Period)} />
            {earnings.error && !e ? <Problem message={earnings.error} retry={earnings.reload} /> : !e ?
              <Loading label="جارٍ تحميل الأرباح" count={2} /> : <>
              {!!earnings.error && <StaleProblem message={earnings.error} retry={earnings.reload} testID="earnings-stale" />}
              <ScreenTransition kind="riseIn" fill={false} transitionKey={team.id + period}>
                <FinanceCard team={team.name} split={e} period={period} hidden={hidden}
                  details={openEarnings} statement={openStatement} />
              </ScreenTransition>
              <Updated at={earnings.updatedAt} compact />
            </>}
            {!e && <Tool title="كشف حسابي" caption="حركات رصيدي قبل كل عملية وبعدها" icon={ReceiptText}
              onPress={openStatement} testID="statement-open" />}
            <Tool title="نقاطي ومستواي" caption="نقاط مبيعاتكِ الشخصية" icon={Award} onPress={openPoints} testID="points-entry" />
          </>}
        </ScrollView>
      </ScreenTransition>
    </View>
  );
}
