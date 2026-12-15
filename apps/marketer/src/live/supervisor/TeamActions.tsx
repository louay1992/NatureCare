// Both tools open from the active team's settings. Nothing is loaded on hidden
// tabs. Changing team unmounts the form and its review together.
import React, { useRef, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { ChevronLeft, Clock3, KeyRound, PenLine, Tickets, UsersRound, type LucideIcon } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { useNotify } from "../../design/Feedback";
import { useCorners, usePalette } from "../../design/Theme";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { rpc } from "../api";
import { StateBadge } from "../parts";
import { Sheet, rtlRow } from "../storefront/controls";
import { dayTime, type SupervisorTeam, type TeamRequest } from "./data";
import { normalizeJoinCode } from "./joinCode";
import { Line, ListCard, Loading, Problem, TeamHeading, message } from "./parts";
import { PricingSheet } from "./PricingSheet";
import { additionalTeam, teamSettings, type TeamDraft } from "./teamSettings";
import { MarginField } from "./MarginField";
import { useLoad } from "./useLoad";

const settings = teamSettings(rpc);

export function Tool({ title, caption, icon: Icon, onPress, testID }: {
  title: string; caption: string; icon: LucideIcon; onPress: () => void; testID: string;
}) {
  const c = usePalette();
  const corners = useCorners();
  return (
    <ListCard onPress={onPress} label={title + "، " + caption} testID={testID}>
      <View style={[rtlRow, { gap: space.md }]}>
        <View style={{ padding: space.md, borderRadius: corners.md, backgroundColor: c.brandSoft }}>
          <Icon color={c.brand} size={22} aria-hidden />
        </View>
        <View style={{ flex: 1 }}>
          <Txt style={{ fontFamily: font.bold }}>{title}</Txt>
          <Txt tone="soft" kind="small">{caption}</Txt>
        </View>
        <ChevronLeft size={20} color={c.inkSoft} aria-hidden />
      </View>
    </ListCard>
  );
}

export function TeamActions({ team, active, hidden, onTeamChanged }: {
  team: SupervisorTeam; active: boolean; hidden: boolean; onTeamChanged: () => void;
}) {
  const [tool, open] = useState<"prices" | "teams" | null>(null);
  const close = () => open(null);
  return (
    <>
      <Tool title="تسعير المنتجات" caption={`هامش الفريق ${team.margin}% · تعديل أسعار المسوّقات`} icon={Tickets}
        onPress={() => open("prices")} testID="team-pricing-open" />
      <Tool title="طلب فريق إضافي" caption="إرسال طلب للإدارة ومتابعة قراراتها" icon={UsersRound}
        onPress={() => open("teams")} testID="team-request-open" />
      {active && tool === "prices" && <PricingSheet team={team.id} hidden={hidden} onClose={close} onChanged={onTeamChanged} />}
      {active && tool === "teams" && <RequestSheet team={team.id} onClose={close} onChanged={onTeamChanged} />}
    </>
  );
}

function RequestRow({ request }: { request: TeamRequest }) {
  const { status, join_code, name, created_at, note } = request;
  return (
    <ListCard testID={"team-request-" + request.id}>
      <View style={[rtlRow, { justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" }]}>
        <Txt style={{ flexShrink: 1, fontFamily: font.bold }}>{name}</Txt>
        <StateBadge label={status === "pending" ? "بانتظار الإدارة" : status === "approved" ? "مقبول" : "مرفوض"}
          meaning={status === "pending" ? "attention" : status === "approved" ? "done" : "problem"} align="auto" />
      </View>
      <Line label="الكود المقترح" value={join_code} />
      <Txt kind="small" tone="soft">{dayTime(created_at)}</Txt>
      {!!note && <Txt kind="small">ملاحظة الإدارة · {note}</Txt>}
    </ListCard>
  );
}

function RequestSheet({ team, onClose, onChanged }: { team: string; onClose: () => void; onChanged: () => void }) {
  const read = useLoad(() => settings.requests(team), team);
  const data = read.data;
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [rate, setRate] = useState("");
  const [review, setReview] = useState<{ id: string; draft: TeamDraft }>();
  const [receipt, setReceipt] = useState<TeamRequest>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const close = useRef<(() => void) | null>(null);
  const notify = useNotify();
  const draft = data && additionalTeam(name, code, rate, data.limits);
  const edit = () => { setReview(undefined); setError(""); };

  const next = async () => {
    if (lock.current || !draft) return;
    lock.current = true;
    setBusy(true); setError("");
    try {
      if (review) {
        // Retry the same request if its response was lost. Re-checking the code
        // first would wrongly reject our own reservation in that case.
        const result = await settings.submit(review.id, review.draft);
        setReceipt(result); notify(result.status !== "rejected"); onChanged();
      } else {
        await settings.checkCode(team, draft.code);
        setReview({ id: randomUUID(), draft });
      }
    } catch (problem) {
      notify(false); setError(message(problem));
    } finally { lock.current = false; setBusy(false); }
  };

  const step = receipt ? "receipt" : review ? "review" : "form";
  return (
    <Sheet title={receipt ? "حالة الطلب" : review ? "مراجعة طلب الفريق" : "طلب فريق إضافي"} closeRef={close}
      onClose={onClose} busy={busy} focusKey={step} resetStepScroll
      holdClose={(via) => { if (via !== "back" || !review || receipt) return false; edit(); return true; }}
      footer={receipt ? <Button title="تم" onPress={() => close.current?.()} testID="team-request-done" />
        : !!data && <View style={{ gap: space.sm }}>
          {!!error && <Banner tone="danger" message={error} />}
          <Button title={review ? "إرسال الطلب للإدارة" : "مراجعة الطلب"} testID={review ? "team-request-submit" : "team-request-review"}
            disabled={!draft} loading={busy} send={!!review} onPress={next} />
          {!!review && <Button title="تعديل البيانات" variant="ghost" disabled={busy} onPress={edit} />}
        </View>}>
      {read.error ? <Problem message={read.error} retry={read.reload} />
        : !data ? <Loading label="جارٍ تحميل طلباتكِ" count={2} />
        : <ScreenTransition kind={receipt ? "pop" : review ? "forward" : "back"} initial={false}
            transitionKey={step} fill={false} style={{ gap: space.md }}>
          {receipt ? <>
            <Banner tone={receipt.status === "rejected" ? "warning" : "success"} announce message={receipt.status === "pending"
              ? "وصل طلبكِ إلى الإدارة. يَعمل الكود بعد الموافقة." : "أصدرت الإدارة قرارها في هذا الطلب."} />
            <RequestRow request={receipt} />
          </> : review ? <>
            <ListCard>
              <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>2 من 2 · مراجعة البيانات</Txt>
              <Txt kind="heading">{review.draft.name}</Txt>
              <Line label="كود الانضمام" value={review.draft.code} strong />
              <Line label="الهامش الافتراضي" value={review.draft.margin + "%"} strong />
            </ListCard>
            <Txt tone="soft">يتبع الفريق الجديد قيادة فريقكِ الأساسي ونسب حصصها. لا يُفعّل الفريق أو الكود حتى توافق الإدارة.</Txt>
          </> : <>
            <View style={{ gap: space.xs }}>
              <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>1 من 2 · بيانات الفريق</Txt>
              <Txt kind="small" tone="soft">بعد الموافقة، يتبع الفريق الجديد إدارة فريقكِ الأساسي.</Txt>
            </View>
            <Field label="اسم الفريق الجديد" icon={PenLine} value={name} maxLength={120} editable={!busy} testID="team-request-name"
              error={name && name.trim().length < 2 ? "أدخلي حرفين على الأقل." : undefined}
              onChangeText={v => { setName(v); setError(""); }} />
            <Field label="كود الانضمام" icon={KeyRound} value={code} keyboardType="number-pad" ltr hint="اختاري 6 أرقام، حتى لو بدأ الكود بصفر."
              editable={!busy} testID="team-request-code" error={code && !/^\d{6}$/.test(normalizeJoinCode(code)) ? "يلزم 6 أرقام." : undefined}
              onChangeText={v => { setCode(v); setError(""); }} />
            <MarginField label="الهامش الافتراضي" value={rate} limits={data.limits} disabled={busy} testID="team-request-rate"
              onChange={v => { setRate(v); setError(""); }} />
            {!!data.requests.length && <>
              <TeamHeading title="طلباتي السابقة" icon={Clock3} count={data.requests.length} />
              <Txt kind="small" tone="soft">الطلبات المعلّقة وقرارات آخر 30 يوماً.</Txt>
              {data.requests.map(r => <RequestRow key={r.id} request={r} />)}
            </>}
          </>}
        </ScreenTransition>}
    </Sheet>
  );
}
