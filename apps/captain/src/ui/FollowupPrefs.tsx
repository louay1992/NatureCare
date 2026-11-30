// «تفضيلات متابعة الطلبات» and «رسائل واتساب» (3.4): saved per captain account on the server and restored at sign-in.
// The template editor has a live preview, variable buttons, save, discard and «استعادة الرسالة الافتراضية».
import React, { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Card, Icon, Text, useTheme } from "./primitives";
import { StateButton } from "./StateButton";
import { api } from "../services/api";
import type { CaptainSettings } from "../domain/operations34";
import { defaultTemplates, fill, unresolved, variables, type MessageKind } from "../domain/whatsapp";

const modes: [NonNullable<CaptainSettings["followup_mode"]>, string, string][] = [
  ["quiet", "هادئ", "التذكير الذي تختاره وملخص يومي"],
  ["balanced", "متوازن", "التذكير، ومتابعة واحدة بعد 30 دقيقة إن بقي مستحقاً، وملخص يومي"],
  ["intense", "مكثف", "المتوازن وتنبيه عند بداية فترة التوصيل إن بقي الطلب مؤجلاً"],
];

function Template({ kind, saved, captain, onSaved }: { kind: MessageKind; saved?: string; captain: string; onSaved: (s: CaptainSettings) => void }) {
  const { colors, s } = useTheme();
  const base = saved || defaultTemplates[kind];
  const [text, setText] = useState(base), [sel, setSel] = useState<{ start: number; end: number }>({ start: base.length, end: base.length }), [error, setError] = useState("");
  const dirty = text !== base;
  const preview = fill(text, { customer: "سارة", captain, orderNo: 1042 });
  const key = kind === "no_answer" ? "wa_no_answer" : "wa_phone_off";
  return (
    <View style={{ gap: 8 }} testID={"template-" + kind}>
      <Text style={{ fontWeight: "700" }}>{kind === "no_answer" ? "رسالة عدم الرد" : "رسالة الهاتف المغلق"}</Text>
      <TextInput accessibilityLabel={kind === "no_answer" ? "نص رسالة عدم الرد" : "نص رسالة الهاتف المغلق"} multiline value={text} maxLength={1000}
        onChangeText={setText} onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
        style={[s.input, { minHeight: 150, textAlignVertical: "top", lineHeight: 24, paddingTop: 10 }]} />
      <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
        {variables.map(([v, label]) => (
          <Pressable key={v} accessibilityRole="button" accessibilityLabel={"إدراج " + label} onPress={() => setText((t) => t.slice(0, sel.start) + v + t.slice(sel.end))}
            style={[s.chip, { minHeight: 40, backgroundColor: colors.soft }]}>
            <Icon name="plus" size={14} color={colors.primary} />
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.primary }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ gap: 4, padding: 10, borderRadius: 14, backgroundColor: colors.soft }}>
        <Text style={[s.muted, { fontSize: 12 }]}>معاينة (زبون: سارة، طلب 1042)</Text>
        <Text style={{ fontSize: 14, lineHeight: 23 }}>{preview}</Text>
        {unresolved(preview) && <Text style={{ color: colors.red, fontSize: 12 }}>في النص متغير غير معروف؛ استخدم الأزرار أعلاه.</Text>}
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ flex: 1 }}><StateButton label="حفظ" disabled={!dirty || !text.trim() || unresolved(preview)} doneLabel="حُفظت" onPress={async () => {
          try { onSaved(await api.saveSettings({ [key]: text })); } catch (e) { setError((e as Error).message); throw e; }
        }} /></View>
        <View style={{ flex: 1 }}><StateButton outline label="إلغاء التغييرات" disabled={!dirty} onPress={async () => setText(base)} /></View>
      </View>
      <StateButton outline label="استعادة الرسالة الافتراضية" disabled={!saved} doneLabel="استُعيدت" onPress={async () => {
        try { const next = await api.saveSettings({ [key + "_default"]: true }); setText(defaultTemplates[kind]); onSaved(next); } catch (e) { setError((e as Error).message); throw e; }
      }} />
    </View>
  );
}

export function FollowupPreferences({ settings, captain, onSaved }: { settings: CaptainSettings; captain: string; onSaved: (s: CaptainSettings) => void }) {
  const { colors, s } = useTheme();
  const [error, setError] = useState("");
  const save = async (patch: Record<string, unknown>) => {
    setError("");
    try { onSaved(await api.saveSettings(patch)); } catch (e) { setError((e as Error).message); }
  };
  const mode = settings.followup_mode || "balanced";
  const hours = (v: string | undefined, d: string) => v || d;
  const step = (key: "work_start" | "work_end" | "summary_time", by: number, d: string) => {
    const [h, m] = hours(settings[key], d).split(":").map(Number);
    const total = (((h * 60 + m + by) % 1440) + 1440) % 1440;
    void save({ [key]: `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}` });
  };
  return (
    <View style={{ gap: 12 }} testID="followup-prefs">
      <Card style={{ gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17 }}>متابعة الطلبات المؤجلة</Text>
        {modes.map(([k, label, hint]) => (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: mode === k }} onPress={() => void save({ followup_mode: k })}
            style={[s.row, { gap: 10, minHeight: 56, borderRadius: 14, paddingHorizontal: 12, borderWidth: mode === k ? 2 : 1, borderColor: mode === k ? colors.primary : colors.border, backgroundColor: mode === k ? colors.soft : colors.card }]}>
            <Icon name={mode === k ? "checkc" : "hourglass"} size={18} color={mode === k ? colors.primary : colors.muted} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>{label}{k === "balanced" ? " · الافتراضي" : ""}</Text><Text style={[s.muted, { fontSize: 12 }]}>{hint}</Text></View>
          </Pressable>
        ))}
        {([["work_start", "بداية العمل", "09:00"], ["work_end", "نهاية العمل", "21:00"], ["summary_time", "وقت الملخص اليومي", "08:30"]] as const).map(([k, label, d]) => (
          <View key={k} style={[s.row, { gap: 8 }]}>
            <Text style={{ flex: 1 }}>{label}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={label + " أبكر"} onPress={() => step(k, -30, d)} style={s.iconButton}><Icon name="minus" size={16} /></Pressable>
            <Text style={{ fontWeight: "700", minWidth: 56, textAlign: "center", fontVariant: ["tabular-nums"] }}>{hours(settings[k], d)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={label + " أبعد"} onPress={() => step(k, 30, d)} style={s.iconButton}><Icon name="plus" size={16} /></Pressable>
          </View>
        ))}
        <Text style={[s.muted, { fontSize: 12 }]}>ساعات العمل تضبط الخيارات السريعة للتأجيل. الطلبات المستحقة تبقى ظاهرة في التطبيق ولوحة الإدارة مهما كانت إعدادات الهاتف.</Text>
        {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
      </Card>
      <Card style={{ gap: 14 }}>
        <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17 }}>رسائل واتساب</Text>
        <Template kind="no_answer" saved={settings.wa_no_answer} captain={captain} onSaved={onSaved} />
        <Template kind="phone_off" saved={settings.wa_phone_off} captain={captain} onSaved={onSaved} />
      </Card>
    </View>
  );
}
