export interface Release {
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  url: string;
  size: number;
  sha256: string;
  notes: string;
}
export function releaseFromManifest(
  raw: unknown,
  installed: number,
  sdk: number,
  origins: string[],
): Release | null {
  const m = raw as any,
    r = m?.apps?.captain;
  if (
    m?.schema !== 1 ||
    !/^[a-f0-9]{40}$/.test(m.sourceCommit || "") ||
    !r ||
    r.packageName !== "net.naturecare.delivery.captain" ||
    !/^\d{1,9}\.\d{1,9}(?:\.\d{1,9})?$/.test(r.versionName || "") ||
    !Number.isSafeInteger(r.versionCode) ||
    r.versionCode <= installed ||
    r.versionCode > 2147483647 ||
    !Number.isSafeInteger(r.minSdk) ||
    r.minSdk < 23 ||
    r.minSdk > sdk ||
    !Number.isSafeInteger(r.size) ||
    r.size <= 0 ||
    r.size > 100 * 1024 * 1024 ||
    !/^[a-f0-9]{64}$/.test(r.sha256 || "") ||
    typeof r.notes !== "string" ||
    r.notes.length > 2000
  )
    return null;
  try {
    const u = new URL(r.url);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      (u.port && u.port !== "443")
    )
      return null;
    const site =
      origins.includes(u.origin) &&
      u.pathname ===
        `/downloads/releases/${r.versionName}/${r.sha256}/delivery-captain.apk`;
    const github =
      u.hostname === "github.com" &&
      new RegExp(
        "^/louay1992/NatureCare/releases/download/[A-Za-z0-9._-]+/Delivery-Captain-" +
          r.versionName.replaceAll(".", "\\.") +
          "\\.apk$",
      ).test(u.pathname);
    return site || github ? r : null;
  } catch {
    return null;
  }
}

export async function checkReleaseFeeds(
  feeds: string[],
  installed: number,
  sdk: number,
  origins: string[],
  request = fetch,
): Promise<Release | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  let reached = false;
  const checks = feeds.map(async (feed) => {
    try {
      const response = await request(feed, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const body = await response.text();
      if (body.length > 65_536) return null;
      const release = releaseFromManifest(JSON.parse(body), 0, Infinity, origins);
      if (!release) return null;
      reached = true;
      return release.versionCode > installed && release.minSdk <= sdk
        ? release
        : null;
    } catch {
      return null;
    }
  });
  const firstUpdate = new Promise<Release>((resolve) => {
    for (const check of checks) {
      void check.then((release) => {
        if (release) resolve(release);
      });
    }
  });
  try {
    const release = await Promise.race([
      firstUpdate,
      Promise.all(checks).then(() => null),
    ]);
    if (release || reached) return release;
    throw Error("تعذّر البحث عن تحديث. تحقّق من اتصالك وحاول مجددًا.");
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

// ── What the captain reads of an update (design approved 29 December 2026): where it stands, and the one next step. ──
export interface UpdateNow {
  /** An Android phone with the published app. */ supported: boolean; version: string; release: Release | null;
  checking: boolean; downloading: boolean; installing: boolean; progress: number; isReady: boolean; problem: string;
  /** Which of the two did not work: bringing the file, or opening the phone's own window for it. */ failed: "" | "download" | "install";
  /** The last search did not reach the list of releases. */ unread: boolean;
}
export type UpdateMain = { does: "search" | "download" | "install" | "none"; label: string; kind?: "second"; icon?: string; busy?: boolean; disabled?: boolean };
export interface UpdateLook { icon: string; tone: "good" | "bad"; title: string; sub: string; main: UpdateMain; /** The file comes down. */ progress?: number; size?: string }

const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1048576))}\u00a0م.ب`;
export function updateLook(n: UpdateNow): UpdateLook {
  const r = n.release;
  if (!n.supported) return { icon: "refresh", tone: "good", title: `الإصدار ${n.version}`, sub: "تصل التحديثات إلى التطبيق على هاتف أندرويد", main: { does: "none", label: "" } };
  if (!r) {
    if (n.checking) return { icon: "refresh", tone: "good", title: "نبحث عن تحديث", sub: `الإصدار ${n.version}`, main: { does: "search", label: "نبحث الآن", kind: "second", busy: true } };
    if (n.unread) return { icon: "hourglass", tone: "good", title: "تعذّر البحث عن تحديث", sub: "افحص اتصالك ثم أعد المحاولة. تطبيقك يعمل كالمعتاد.", main: { does: "search", label: "ابحث من جديد", icon: "refresh" } };
    return { icon: "checkc", tone: "good", title: "أنت على آخر إصدار", sub: `الإصدار ${n.version}`, main: { does: "search", label: "ابحث عن تحديث", kind: "second", icon: "refresh" } };
  }
  const size = megabytes(r.size);
  if (n.isReady) return { icon: "checkc", tone: "good", title: `الإصدار ${r.versionName} جاهز للتثبيت`, sub: "تحقّقنا من سلامة الملف", main: { does: "install", label: n.installing ? "نفتح نافذة التثبيت" : "ثبّت التحديث", icon: "check", busy: n.installing } };
  if (n.downloading) return { icon: "inbound", tone: "good", title: `ننزّل الإصدار ${r.versionName}`, sub: "تابع عملك، لا يتوقف شيء", progress: n.progress, size, main: { does: "download", label: `جارٍ التنزيل \u2066${n.progress}%\u2069`, disabled: true } };
  if (/سلامة|صالح/.test(n.problem)) return { icon: "unavailable", tone: "bad", title: "الملف وصل ناقصاً", sub: "حذفناه ولم نثبّت شيئاً. نزّله من جديد.", main: { does: "download", label: "نزّله من جديد", icon: "inbound" } };
  // The file is still on the phone: taking it again only checks it.
  if (n.problem) return n.failed === "install"
    ? { icon: "shield", tone: "good", title: "لم تُفتح نافذة التثبيت", sub: "الملف محفوظ على هاتفك. تأكد من إذن تثبيت التحديثات، ثم أعد المحاولة.", main: { does: "download", label: "أعد المحاولة", icon: "refresh" } }
    : { icon: "replyWait", tone: "good", title: "توقّف التنزيل", sub: "لم يكتمل الملف ولم نثبّت شيئاً. نزّله من جديد حين يستقر اتصالك.", main: { does: "download", label: "نزّله من جديد", icon: "inbound" } };
  return { icon: "inbound", tone: "good", title: `الإصدار ${r.versionName} متاح`, sub: `الحالي ${n.version}`, size, main: { does: "download", label: `نزّل التحديث، ${size}`, icon: "inbound" } };
}

/** The notes of a release, a line for each change, without the marks they were written with. */
export const noteLines = (notes: string) => notes.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[•·*–-]|\d+[.)])\s+/, "").trim()).filter(Boolean);
