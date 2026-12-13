type App = "marketer" | "supervisor";
const releasesPath = "louay1992/NatureCare/releases";
export const releaseFeed = `https://api.github.com/repos/${releasesPath}?per_page=30`;
const maxSize = 220 * 1024 * 1024;

export type MarketerRelease = { version: string; code: number; size: number; sha256: string; notes?: string };

const object = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null ? value as Record<string, unknown> : null;

export function newerRelease(value: unknown, installed: number, app: App = "marketer"): MarketerRelease | null {
  if (!Array.isArray(value)) throw Error("Unexpected release feed");
  let best: MarketerRelease | null = null;
  for (const item of value) {
    const release = object(item);
    if (release?.draft !== false || release.prerelease !== false || typeof release.tag_name !== "string") continue;
    const match = /^(marketer|supervisor)-v([1-9]\d{0,4})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(release.tag_name);
    if (!match || match[1] !== app) continue;
    const [, , major, minor, patch] = match;
    const version = `${major}.${minor}.${patch}`;
    const code = Number(major) * 10000 + Number(minor) * 100 + Number(patch);
    if (code <= installed || (best && code <= best.code) || !Array.isArray(release.assets)) continue;
    const filename = `NatureCare-${app === "supervisor" ? "Supervisor" : "Marketer"}-${version}.apk`;
    const url = `https://github.com/${releasesPath}/download/${release.tag_name}/${filename}`;
    const assets = release.assets.map(object).filter((asset) => asset?.name === filename);
    if (assets.length !== 1) continue;
    const asset = assets[0];
    if (!asset || asset.state !== "uploaded" || asset.browser_download_url !== url ||
      typeof asset.size !== "number" || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > maxSize ||
      typeof asset.digest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) continue;
    const notes = typeof release.body === "string" ? release.body.replace(/\r/g, "").trim().slice(0, 1200) : "";
    best = { version, code, size: asset.size, sha256: asset.digest.slice(7), ...(notes ? { notes } : {}) };
  }
  return best;
}

export async function checkRelease(installed: number, request = fetch, app: App = "marketer"): Promise<MarketerRelease | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  try {
    const response = await request(releaseFeed, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    });
    if (!response.ok || response.url && response.url !== releaseFeed) throw Error("Release feed unavailable");
    const payload = await response.text();
    if (payload.length > 2_000_000) throw Error("Release feed too large");
    return newerRelease(JSON.parse(payload), installed, app);
  } finally {
    clearTimeout(timeout);
  }
}
