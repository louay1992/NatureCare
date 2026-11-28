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
