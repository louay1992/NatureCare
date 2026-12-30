// «الرسائل والمتابعة», kept in his account and not on the phone: the two messages he sends from WhatsApp, how often the app reminds him of a
// postponed order, and his hours. They are written in the draft of the settings and saved with the rest (domain/accountSettings).
import React, { useRef } from "react";
import { TextInput, View } from "react-native";
import { Chip, Field, Ground, L, Landing, LeafButton, Note, RoundButton, Segments, leaf, useLeaf } from "@naturecare/ui";
import { accountProblem, clockOf, isOriginal, modeNames, originalOf, stepTime, type AccountSettings } from "../domain/accountSettings";
import { fill, variables } from "../domain/whatsapp";
import { Block, line, useDesk, type Message } from "./SettingDesk";

const kindOf: Record<Message, string> = { wa_no_answer: "no_answer", wa_phone_off: "phone_off" };
const titles: Record<Message, string> = { wa_no_answer: "رسالة «لم يرد»", wa_phone_off: "رسالة «هاتفه مغلق»" };

/** A message, the names he puts in it, and how it reaches the customer. */
export function TemplatesBlock() {
  const desk = useDesk(), { account, message, openMessage } = desk;
  if (!account) return null;
  return (
    <Block title="رسائل واتساب الجاهزة" keys={["wa_no_answer", "wa_phone_off"]} note="تُفتح في واتساب جاهزة، والإرسال منك." testID="message-templates">
      <Segments role="radio" label="أي رسالة" value={message} onChange={openMessage} items={[
        { key: "wa_no_answer", label: "لم يرد", name: titles.wa_no_answer, testID: "template-row-no_answer" }, { key: "wa_phone_off", label: "هاتفه مغلق", name: titles.wa_phone_off, testID: "template-row-phone_off" }]} />
      <Landing key={message} ms={160} gentle><Written id={message} text={account.draft[message]} captain={account.captain} onChange={(text) => account.set({ [message]: text } as Partial<AccountSettings>)} /></Landing>
    </Block>
  );
}
function Written({ id, text, captain, onChange }: { id: Message; text: string; captain: string; onChange: (text: string) => void }) {
  const c = useLeaf(), { account } = useDesk(), input = useRef<React.ElementRef<typeof TextInput>>(null), at = useRef({ start: text.length, end: text.length });
  const problem = account ? accountProblem(account.draft) : null, wrong = problem?.key === id ? problem.text : undefined;
  const put = (word: string) => {
    const { start, end } = at.current;
    onChange(text.slice(0, start) + word + text.slice(end));
    at.current = { start: start + word.length, end: start + word.length };
    input.current?.focus();
  };
  return (
    <View testID={"template-" + kindOf[id]} style={{ gap: 10, marginTop: 12 }}>
      <Field ref={input} name={titles[id]} multiline numberOfLines={6} maxLength={1000} value={text} onChangeText={onChange} error={wrong} onSelectionChange={(event) => { at.current = event.nativeEvent.selection; }} />
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {variables.map(([word, label]) => <Chip key={word} icon="plus" label={label} name={"أضف " + label} onPress={() => put(word)} />)}
      </View>
      <View style={[{ backgroundColor: c.greenFill, paddingHorizontal: 16, paddingVertical: 12, gap: 4 }, leaf("body")]}>
        <L size={13} color={c.muted}>كما تصل إلى سارة</L>
        <L>{fill(text, { customer: "سارة", captain, orderNo: 1042 })}</L>
      </View>
      {!isOriginal(id, text) && <LeafButton kind="text" size="small" icon="undo" label="أعد النص الأصلي" onPress={() => onChange(originalOf(id))} />}
    </View>
  );
}

/** How often he is reminded, seen on one order whose time is four o'clock. */
export function LevelBlock() {
  const { account } = useDesk(), c = useLeaf();
  if (!account) return null;
  const mode = account.draft.followup_mode, steps = [
    { at: "16:00", text: "موعد الاتصال", on: true }, { at: "16:30", text: "متابعة ثانية، إن لم تتصل بعد", on: mode !== "quiet" }, { at: "17:00", text: "بداية التوصيل", on: mode === "intense" },
    { at: account.draft.summary_time, text: "الملخص، صباح كل يوم", on: true }].filter((step) => step.on);
  return (
    <Block title="كم مرة أذكّرك بالمؤجل" keys={["followup_mode"]} note="مثال لطلب مؤجل موعده الرابعة. المستحق يبقى ظاهراً في الطلبات مهما اخترت." testID="followup-prefs">
      <Segments role="radio" label="كم مرة أذكّرك بالمؤجل" value={mode} onChange={(followup_mode) => account.set({ followup_mode })} items={(["quiet", "balanced", "intense"] as const).map((key) => ({ key, label: modeNames[key] }))} />
      <View style={{ marginTop: 14 }}>
        {steps.map((step, i) => (
          <Landing key={step.text} ms={180} gentle style={[line, { minHeight: 44, gap: 12 }]}>
            <View style={{ width: 16, alignSelf: "stretch", alignItems: "center", justifyContent: "center" }}>
              {steps.length > 1 && <View style={{ position: "absolute", width: 2, top: i ? 0 : "50%", bottom: i < steps.length - 1 ? 0 : "50%", backgroundColor: c.rule }} />}
              <View style={{ width: 13, height: 12, borderRadius: 6, borderBottomLeftRadius: 2, backgroundColor: c.action }} />
            </View>
            <L weight={700} style={{ minWidth: 72 }}>{clockOf(step.at)}</L>
            <L style={{ flex: 1 }}>{step.text}</L>
          </Landing>
        ))}
      </View>
    </Block>
  );
}

/** His hours, half an hour at a time. */
export function HoursBlock() {
  const { account } = useDesk();
  if (!account) return null;
  const { draft, set } = account, problem = accountProblem(draft);
  const row = (key: "work_start" | "work_end" | "summary_time", label: string) => (
    <View key={key} style={[line, { minHeight: 60, gap: 6, paddingHorizontal: 14, flexWrap: "wrap" }]}>
      <L weight={600} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 90 }}>{label}</L>
      <View style={[line, { gap: 6 }]}>
        <RoundButton icon="plus" label={label + " أبعد"} disabled={draft[key] === stepTime(draft[key], 30)} onPress={() => set({ [key]: stepTime(draft[key], 30) } as Partial<AccountSettings>)} />
        <L weight={700} center accessibilityLiveRegion="polite" style={{ minWidth: 78 }}>{clockOf(draft[key])}</L>
        <RoundButton icon="minus" label={label + " أبكر"} disabled={draft[key] === stepTime(draft[key], -30)} onPress={() => set({ [key]: stepTime(draft[key], -30) } as Partial<AccountSettings>)} />
      </View>
    </View>
  );
  return (
    <Block title="أوقات عملك والملخص اليومي" keys={["work_start", "work_end", "summary_time"]} note="تحدد الأوقات المقترحة عند التأجيل." testID="work-hours">
      <Ground style={{ paddingVertical: 5 }}>{row("work_start", "بداية العمل")}{row("work_end", "نهاية العمل")}{row("summary_time", "الملخص اليومي")}</Ground>
      {problem?.key === "work_end" && <Note icon="unavailable" tone="bad" alert style={{ marginTop: 8 }}>{problem.text}</Note>}
    </Block>
  );
}
