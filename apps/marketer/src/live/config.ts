// Which NatureCare server the app talks to. Production is the default and needs no setting.
// An acceptance build sets both EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY at build time.
export type Server = {
  url: string;
  key: string;
  production: boolean;
  label: string;
  sessionKey: string;
};
const PRODUCTION = {
  url: "https://kppfaheorfkpifihjcpw.supabase.co",
  key: "sb_publishable_BbaCFpoD3OVVLAdjRlJiNQ_PW23Pr8_",
};
const MARKETER_SESSION_KEY = "naturecare-marketer-session";
// The supervisor's app keeps its own session, so signing in on one app never signs in or out on the other.
const SUPERVISOR_SESSION_KEY = "naturecare-supervisor-session";
export function resolveServer(env: {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_KEY?: string;
  EXPO_PUBLIC_ACCEPTANCE_LOCAL?: string;
  EXPO_PUBLIC_MARKETER_PREVIEW?: string;
  EXPO_PUBLIC_APP_VARIANT?: string;
  EXPO_PUBLIC_SUPERVISOR_CHANNEL?: string;
}): Server {
  const SESSION_KEY = env.EXPO_PUBLIC_APP_VARIANT === "supervisor" ? SUPERVISOR_SESSION_KEY : MARKETER_SESSION_KEY;
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.EXPO_PUBLIC_SUPABASE_KEY?.trim();
  const channel = env.EXPO_PUBLIC_SUPERVISOR_CHANNEL;
  if (channel && (env.EXPO_PUBLIC_APP_VARIANT !== "supervisor" ||
      env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" || env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" ||
      (channel !== "supervisor-preview" && channel !== "supervisor-production") ||
      (channel === "supervisor-production" && (url || key))))
    throw Error("إعدادات التحديث لا تطابق تطبيق المشرفة.");
  const preview = env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" || channel === "supervisor-preview";
  if (preview && (!url || !key || url === PRODUCTION.url || env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1"))
    throw Error("نسخة المعاينة تحتاج بيئة اختبار مستقلة؛ الاتصال ببيانات التشغيل غير مسموح.");
  // An isolated acceptance stack started by the Supabase CLI on the build machine (reached from the Android
  // emulator at 10.0.2.2). Only an explicitly flagged acceptance build accepts it; a release build never does.
  if (env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1") {
    if (!url || !/^http:\/\/(10\.0\.2\.2|127\.0\.0\.1|localhost):54321$/.test(url) || !key || !/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key))
      throw Error("بيئة القبول المحلية تحتاج عنوان المحاكي ومفتاحها العام.");
    return { url, key, production: false, label: "بيئة قبول محلية — بيانات اختبار فقط", sessionKey: SESSION_KEY + "-local-acceptance" };
  }
  if (!url && !key)
    return {
      ...PRODUCTION,
      production: true,
      label: "",
      sessionKey: SESSION_KEY,
    };
  if (!url || !key)
    throw Error("حدّد عنوان الخادم ومفتاحه العام معًا، أو اتركهما فارغين.");
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(url)?.[1];
  if (!ref) throw Error("عنوان الخادم يجب أن يكون مشروع Supabase بصيغة https.");
  // Only the public (publishable) key may ship inside an app; a secret or service key would expose the database.
  if (!/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key))
    throw Error("المفتاح يجب أن يكون المفتاح العام sb_publishable فقط.");
  if (url === PRODUCTION.url) {
    if (key !== PRODUCTION.key)
      throw Error("مفتاح الإنتاج لا يطابق عنوان الإنتاج.");
    return {
      ...PRODUCTION,
      production: true,
      label: "",
      sessionKey: SESSION_KEY,
    };
  }
  // Another server never reuses a session stored for production.
  return {
    url,
    key,
    production: false,
    label: preview ? "نسخة معاينة — بيانات اختبار فقط" : "بيئة قبول — لا تستخدمي بيانات حقيقية",
    sessionKey: SESSION_KEY + (preview ? "-preview-" : "-") + ref,
  };
}

// Restrict the offline image store to this build's public catalogue bucket.
export const catalogueOrigin = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "") || PRODUCTION.url;
