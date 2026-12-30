// «تفضيلات متابعة الطلبات» and «رسائل واتساب» (3.4): saved per captain account on the server and restored at sign-in.
// The template editor has a live preview, variable buttons, save, discard and «استعادة الرسالة الافتراضية».
// Since 2 December 2026 they sit in the «الطلبات» section of the preferences as two shared-kit groups: these choices save
// at once on the server (they are not part of the device draft), and each message opens only when the captain edits it.
import React, { useEffect, useState } from "react";
import { Animated, Easing, Pressable, TextInput, View } from "react-native";
import { landRun, PrefGroup, PrefRow } from "@naturecare/ui";
import { Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { StateButton } from "./StateButton";
import { usePendingChange } from "./PendingChanges";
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
  const fallback = defaultTemplates[kind];
  // Typing the default text back (or «استعادة الرسالة الافتراضية») saves as «الافتراضية» on the server.
  const save = async () => {
    setError("");
    try { onSaved(await api.saveSettings(text.trim() === fallback ? { [key + "_default"]: true } : { [key]: text })); }
    catch (e) { setError((e as Error).message); throw e; }
  };
  const problem = !text.trim() ? "اكتب نص الرسالة قبل الاعتماد." : unresolved(preview) ? "في الرسالة متغير غير معروف؛ استخدم الأزرار." : null;
  // In the preferences the screen's bar approves it; elsewhere it keeps its own buttons.
  const pooled = usePendingChange("followup-" + kind, { count: dirty ? 1 : 0, apply: save, discard: () => setText(base), problem, section: "orders" });
  return (
    <View style={{ gap: 8 }} testID={"template-" + kind}>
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
      {!pooled ? (
        <View style={[s.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><StateButton label="حفظ" disabled={!dirty || !!problem} doneLabel="حُفظت" onPress={save} /></View>
          <View style={{ flex: 1 }}><StateButton outline label="إلغاء التغييرات" disabled={!dirty} onPress={async () => setText(base)} /></View>
        </View>
      ) : null}
      {pooled ? (
        // Brings the default text back into the editor; the bar approves it like any other change.
        <StateButton outline label="استعادة الرسالة الافتراضية" disabled={text === fallback} onPress={async () => setText(fallback)} />
      ) : (
        <StateButton outline label="استعادة الرسالة الافتراضية" disabled={!saved} doneLabel="استُعيدت" onPress={async () => {
          try { const next = await api.saveSettings({ [key + "_default"]: true }); setText(fallback); onSaved(next); } catch (e) { setError((e as Error).message); throw e; }
        }} />
      )}
    </View>
  );
}

/** One message as a row that opens its editor: the preview of the current text, a chevron that turns when open. */
function TemplateRow({ kind, saved, captain, onSaved }: { kind: MessageKind; saved?: string; captain: string; onSaved: (s: CaptainSettings) => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [open, setOpen] = useState(false);
  const turn = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: motion ? 200 : 0, easing: Easing.bezier(0.77, 0, 0.175, 1), useNativeDriver: true }).start();
  }, [open, motion, turn]);
  const title = kind === "no_answer" ? "رسالة عدم الرد" : "رسالة الهاتف المغلق";
  const current = fill(saved || defaultTemplates[kind], { customer: "سارة", captain, orderNo: 1042 });
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} accessibilityHint={open ? "يطوي المحرر" : "يفتح محرر الرسالة"}
        onPress={() => setOpen(!open)} testID={"template-row-" + kind}
        style={({ pressed }) => [s.row, { gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: pressed ? colors.soft : "transparent" }]}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
          <Icon name={kind === "no_answer" ? "wa" : "phoneoff"} size={18} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontWeight: "700" }}>{title}{saved ? "" : " · الافتراضية"}</Text>
          {!open && <Text numberOfLines={1} style={[s.muted, { fontSize: 13 }]}>{current}</Text>}
        </View>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["90deg", "180deg"] }) }] }}>
          <Icon name="chev" size={18} color={colors.muted} />
        </Animated.View>
      </Pressable>
      {/* The editor stays mounted when folded, so an unapproved edit is kept (and counted by the bar) until approved or dropped. */}
      <View style={open ? null : { display: "none" }}>
        <Rise motion={motion} play={open}><View style={{ paddingHorizontal: 14, paddingBottom: 14 }}><Template kind={kind} saved={saved} captain={captain} onSaved={onSaved} /></View></Rise>
      </View>
    </View>
  );
}

/** Rises into place each time `play` turns on (the editor stays mounted while folded, so it replays on every opening). */
function Rise({ motion, play = true, children }: { motion: boolean; play?: boolean; children: React.ReactNode }) {
  const a = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) { a.setValue(1); return; }
    if (!play) return;
    a.setValue(0);
    return landRun(Animated.timing(a, { toValue: 1, duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }), () => a.setValue(1), 220);
  }, [a, motion, play]);
  return <Animated.View style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }] }}>{children}</Animated.View>;
}

export function FollowupPreferences({ settings, captain, onSaved, order = 0 }: { settings: CaptainSettings; captain: string; onSaved: (s: CaptainSettings) => void; order?: number }) {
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
    <View style={{ gap: 20 }} testID="followup-prefs">
      <PrefGroup order={order} title="متابعة الطلبات المؤجلة" caption="تُحفظ في حسابك فور اختيارها، وتعود عند تسجيل الدخول.">
        <View accessibilityRole="radiogroup" accessibilityLabel="شدة المتابعة" style={{ gap: 8, padding: 12 }}>
          {modes.map(([k, label, hint]) => (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: mode === k }} onPress={() => void save({ followup_mode: k })}
              style={({ pressed }) => [s.row, { gap: 10, minHeight: 56, borderRadius: 14, paddingHorizontal: 12, borderWidth: mode === k ? 2 : 1, borderColor: mode === k ? colors.primary : colors.border,
                backgroundColor: mode === k ? colors.soft : colors.paper, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
              <Icon name={mode === k ? "checkc" : "hourglass"} size={18} color={mode === k ? colors.primary : colors.muted} />
              <View style={{ flex: 1 }}><Text style={{ fontWeight: "700" }}>{label}{k === "balanced" ? " · الافتراضي" : ""}</Text><Text style={[s.muted, { fontSize: 12 }]}>{hint}</Text></View>
            </Pressable>
          ))}
        </View>
        {([["work_start", "بداية العمل", "09:00"], ["work_end", "نهاية العمل", "21:00"], ["summary_time", "وقت الملخص اليومي", "08:30"]] as const).map(([k, label, d]) => (
          <PrefRow key={k} icon={<Icon name="hourglass" size={18} />} title={label} detail={k === "summary_time" ? undefined : "تضبط الخيارات السريعة للتأجيل"}>
            <Pressable accessibilityRole="button" accessibilityLabel={label + " أبكر"} onPress={() => step(k, -30, d)} style={[s.iconButton, { backgroundColor: colors.paper }]}><Icon name="minus" size={16} /></Pressable>
            <Text style={{ fontWeight: "700", minWidth: 52, textAlign: "center", fontVariant: ["tabular-nums"] }}>{hours(settings[k], d)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={label + " أبعد"} onPress={() => step(k, 30, d)} style={[s.iconButton, { backgroundColor: colors.paper }]}><Icon name="plus" size={16} /></Pressable>
          </PrefRow>
        ))}
        <View style={{ padding: 14, gap: 6 }}>
          <Text style={[s.muted, { fontSize: 12 }]}>الطلبات المستحقة تبقى ظاهرة في التطبيق ولوحة الإدارة مهما كانت إعدادات الهاتف.</Text>
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
        </View>
      </PrefGroup>
      <PrefGroup order={order + 1} title="رسائل واتساب" caption="تُرسل عند عدم الرد أو إغلاق الهاتف. افتح الرسالة لتعديلها ومعاينتها.">
        <TemplateRow kind="no_answer" saved={settings.wa_no_answer} captain={captain} onSaved={onSaved} />
        <TemplateRow kind="phone_off" saved={settings.wa_phone_off} captain={captain} onSaved={onSaved} />
      </PrefGroup>
    </View>
  );
}
