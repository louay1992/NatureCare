// What an installation reports to the console's device panel (marketer_report_installation). Android keeps the call its
// released versions make; the web reports its platform and the source commit of its deploy, with the build derived from
// the version (supabase/migrations/20261207170000_marketer_web_installations.sql).
type Config = { version?: string; android?: { versionCode?: number }; extra?: { sourceCommit?: string | null } } | null | undefined;

const versionCode = (version: string) => {
  const match = /^([1-9]\d{0,3})\.(\d{1,2})\.(\d{1,2})$/.exec(version);
  return match ? Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]) : null;
};

export function installationReport(platform: string, config: Config, commit?: string | null) {
  const version = config?.version;
  if (!version) return null;
  if (platform === "android") {
    const build = config?.android?.versionCode;
    return build ? { rpc: "marketer_report_installation", params: { p_version: version, p_build: build } } : null;
  }
  if (platform !== "web") return null;
  const build = versionCode(version);
  if (!build) return null;
  const source = commit ?? config?.extra?.sourceCommit ?? null;
  return { rpc: "marketer_report_installation",
    params: { p_version: version, p_build: build, p_platform: "web", p_commit: source && /^[0-9a-f]{7,40}$/.test(source) ? source : null } };
}

// A coarse system and browser for web diagnostics: enough to group problems, never the full user agent.
export function webDeviceInfo(userAgent: string, standalone: boolean) {
  const ua = userAgent || "";
  const ios = /\b(iPhone|iPad|iPod)\b.*? OS (\d+)[_.](\d+)/.exec(ua);
  const android = /\bAndroid (\d+(?:\.\d+)?)/.exec(ua);
  const os = ios ? `ios-${ios[2]}.${ios[3]}` : android ? `android-${android[1]}` : /Windows/.test(ua) ? "windows"
    : /Mac OS X/.test(ua) ? "macos" : /Linux/.test(ua) ? "linux" : "web";
  const browser = /Edg\//.test(ua) ? "edge" : /SamsungBrowser/.test(ua) ? "samsung" : /CriOS|Chrome\//.test(ua) ? "chrome"
    : /FxiOS|Firefox\//.test(ua) ? "firefox" : /Safari\//.test(ua) ? "safari" : "";
  const kind = ios ? ios[1].toLowerCase() : android ? "android" : os === "web" ? "web" : "desktop";
  return { os, model: `${kind}-${browser || "browser"}${standalone ? "-standalone" : ""}` };
}
