// The settings kept in his account and not on the phone: the two messages he sends from WhatsApp, how often the app reminds him of a postponed
// order, and his hours. They are one draft with the phone's own settings, reviewed and saved with them. Pure.
import type { Change } from "../../../../packages/naturecare-ui/src/draft.ts";
import type { CaptainSettings } from "./operations34.ts";
import { defaultTemplates, fill } from "./whatsapp.ts";

export type AccountSettings = Required<Pick<CaptainSettings, "wa_no_answer" | "wa_phone_off" | "followup_mode" | "work_start" | "work_end" | "summary_time">>;
export type AccountKey = keyof AccountSettings;
export const modeNames: Record<AccountSettings["followup_mode"], string> = { quiet: "هادئ", balanced: "متوازن", intense: "مكثّف" };
const own: Record<"wa_no_answer" | "wa_phone_off", string> = { wa_no_answer: defaultTemplates.no_answer, wa_phone_off: defaultTemplates.phone_off };
const names: Record<AccountKey, string> = {
  wa_no_answer: "رسالة «لم يرد»", wa_phone_off: "رسالة «هاتفه مغلق»", followup_mode: "كم مرة أذكّرك بالمؤجل", work_start: "بداية العمل", work_end: "نهاية العمل", summary_time: "الملخص اليومي",
};
const keys = Object.keys(names) as AccountKey[], isText = (key: AccountKey): key is keyof typeof own => key in own;

export const accountOf = (s: CaptainSettings): AccountSettings => ({
  wa_no_answer: s.wa_no_answer || own.wa_no_answer, wa_phone_off: s.wa_phone_off || own.wa_phone_off, followup_mode: s.followup_mode || "balanced",
  work_start: s.work_start || "09:00", work_end: s.work_end || "21:00", summary_time: s.summary_time || "08:30",
});
export const isOriginal = (key: keyof typeof own, text: string) => text.trim() === own[key];
export const originalOf = (key: keyof typeof own) => own[key];

const minutes = (time: string) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };
/** "08:30" as he reads a clock. */
export function clockOf(time: string) {
  const at = minutes(time), h = Math.floor(at / 60);
  return `${h % 12 || 12}:${String(at % 60).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}
export function stepTime(time: string, by: number) {
  const at = Math.max(0, Math.min(1410, minutes(time) + by));
  return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
}

const same = (key: AccountKey, a: AccountSettings, b: AccountSettings) => (isText(key) ? a[key].trim() === b[key].trim() : a[key] === b[key]);
const show = (key: AccountKey, v: AccountSettings) => (isText(key) ? (isOriginal(key, v[key]) ? "النص الأصلي" : "نصّك") : key === "followup_mode" ? modeNames[v.followup_mode] : clockOf(v[key]));
export function accountChanges(applied: AccountSettings, draft: AccountSettings): Change[] {
  return keys.filter((key) => !same(key, applied, draft)).map((key) => {
    const before = show(key, applied), after = show(key, draft);
    return { key, label: names[key], ...(before === after ? { before: "نصّك السابق", after: "نصّك الجديد" } : { before, after }) };
  });
}
export const isAccountKey = (key: string): key is AccountKey => key in names;
export const undoAccount = (draft: AccountSettings, applied: AccountSettings, key: AccountKey): AccountSettings => ({ ...draft, [key]: applied[key] });

/** What `captain_save_settings` takes: only what changed; the original words go back as the default of the server. */
export function accountPatch(applied: AccountSettings, draft: AccountSettings): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of keys) if (!same(key, applied, draft)) { if (isText(key) && isOriginal(key, draft[key])) patch[key + "_default"] = true; else patch[key] = draft[key]; }
  return patch;
}

/** The first thing that keeps it from being saved, and where it stands. */
export function accountProblem(draft: AccountSettings): { key: AccountKey; name: string; text: string } | null {
  for (const key of ["wa_no_answer", "wa_phone_off"] as const) {
    if (!draft[key].trim()) return { key, name: names[key], text: "اكتب نص الرسالة أو أعد النص الأصلي." };
    const strange = fill(draft[key], { customer: "سارة", captain: "سامر", orderNo: 1 }).match(/\{[^}\s]+\}/)?.[0];
    if (strange) return { key, name: names[key], text: `«${strange}» غير معروف. احذفه واستخدم الأزرار.` };
  }
  return minutes(draft.work_end) <= minutes(draft.work_start) ? { key: "work_end", name: "أوقات العمل", text: "نهاية العمل قبل بدايته. غيّر إحداهما." } : null;
}
/** One line under the section's name. */
export const accountNow = (v: AccountSettings) => `التذكير ${modeNames[v.followup_mode]}، ${isOriginal("wa_no_answer", v.wa_no_answer) && isOriginal("wa_phone_off", v.wa_phone_off) ? "الرسائل الأصلية" : "رسائل بنصّك"}`;
