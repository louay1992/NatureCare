// Never derive a download from a path, a referrer, a stored role or a user selection.
// Mirrors staff_my_profile (20261218010000_sales_identity) and checks current assignment.
export type Destination = "marketer" | "supervisor" | null;
interface ServerProfile {
  role: string; membership: string | null; must_change_password?: boolean;
  sales_title?: unknown;
  supervision?: { state: string; teams?: readonly { id: string }[] };
}
export function destination(profile: ServerProfile): Destination {
  // Roles outside this pair, additional sales titles and incomplete responses stay in the existing workspace.
  if (profile.must_change_password !== false || profile.sales_title !== null) return null;
  if (profile.role === "marketer") return profile.membership === "approved" ? "marketer" : null;
  if (profile.role !== "supervisor" || profile.supervision?.state !== "active"
      || !Array.isArray(profile.supervision.teams) || !profile.supervision.teams.some(t => typeof t?.id === "string" && t.id.trim())) return null;
  return "supervisor";
}

// Clamp components to the format used by the project's published Android versions.
export function versionCode(value: string) {
  const ascii = value.trim().replace(/[٠-٩۰-۹]/g, n => String(n.charCodeAt(0) % 16)).replace(/[٫،,]/g, ".");
  const m = /^([1-9]\d{0,4})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(ascii);
  return m ? Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]) : null;
}

// A web-only request can fall back to these previously checked releases when the registry is offline.
// A rollout may only advance past them, and can never alter the certificate for an application.
export const release = {
  marketer: {
    name: "المسوّقة", label: "Marketer", version: "1.9.3", code: 10903, bytes: 93211050, assetId: 880069948,
    package: "net.naturecare.marketer", publishedAt: "2026-12-14T14:26:44Z",
    certificate: "f719c7c445aa07dd4845fc074eb197abb93e8bf527aebcc2b092ff41774f5b66", sha256: "c41354e6659daeb5126c166ffd6d6565a2fb19ccbc823cabec77f175407434d6",
  },
  supervisor: {
    name: "المشرفة", label: "Supervisor", version: "1.1.2", code: 10102, bytes: 92867050, assetId: 880018436,
    package: "net.naturecare.supervisor", publishedAt: "2026-12-14T14:14:53Z",
    certificate: "949e144dfc1db432e2a8658234bf8b3a1d2cd9be78f43ff23e76b53c9f6be1bd", sha256: "feec04092758d6e77c476d28ef0800e61e41207b17b219a6a54f64141f6ae3cf",
  },
} as const;
export type AppRole = keyof typeof release;
export interface ApprovedBuild {
  version: string; code: number; bytes: number; package: string; assetId: number;
  publishedAt: string; certificate: string; sha256: string;
}
function record(input: unknown): input is Record<string,unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input);
}
export function advances(next: ApprovedBuild, prior: ApprovedBuild) {
  return next.code === prior.code
    ? next.assetId === prior.assetId && next.sha256 === prior.sha256 && next.bytes === prior.bytes &&
      next.publishedAt === prior.publishedAt
    : next.code > prior.code && next.assetId !== prior.assetId && next.sha256 !== prior.sha256 &&
      next.publishedAt >= prior.publishedAt;
}
export function verifiedBuild(role: AppRole, raw: unknown): ApprovedBuild | null {
  if (!record(raw)) return null;
  const { version, code, bytes, sha256, certificate, assetId, package: pkg, publishedAt } = raw;
  const pin = release[role];
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version) ||
      typeof code !== "number" || code !== versionCode(version) ||
      pkg !== pin.package || certificate !== pin.certificate ||
      typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 256 * 1024 * 1024 ||
      typeof assetId !== "number" || !Number.isSafeInteger(assetId) || assetId <= 0 ||
      typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256) ||
      typeof publishedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(publishedAt) ||
      !Number.isFinite(Date.parse(publishedAt)) || new Date(publishedAt).toISOString().replace(".000Z","Z") !== publishedAt) return null;
  const build = { version, code, bytes, sha256, certificate: pin.certificate, assetId, package: pin.package, publishedAt };
  return advances(build,pin) ? build : null;
}

export function distribution(role: AppRole, payload: unknown) {
  // The public endpoint serves a sparse object ({} for the original page), never a draft,
  // error envelope or other API response. Only a missing optional setting has a default.
  const invalid = Error("Invalid distribution policy");
  if (!record(payload) || ["live", "draft", "error", "message", "status", "ok"].some(key => key in payload))
    throw invalid;
  const { distribution: settings = {} } = payload;
  if (!record(settings) || Object.keys(settings).some(key => key !== "marketer" && key !== "supervisor"))
    throw invalid;
  const flags = settings[role] === undefined ? {} : settings[role];
  if (!record(flags) || Object.keys(flags).some(key => !["paused","reason","notes"].includes(key)))
    throw invalid;
  const { paused = false, reason = "", notes = "" } = flags;
  if (typeof paused !== "boolean" || typeof reason !== "string" || typeof notes !== "string") throw invalid;
  return { paused, reason: reason.trim(), notes: notes.trim() };
}

export function artifact(role: AppRole, build: ApprovedBuild = release[role]) {
  const app = release[role];
  const fallback = encodeURIComponent("https://web.nature-care.net/?download=account&launch=help");
  return {
    name: app.name, version: build.version, bytes: build.bytes,
    intent: "intent://home#Intent;scheme=naturecare-" + role + ";package=net.naturecare." + role + ";S.browser_fallback_url=" + fallback + ";end",
  };
}

// The authenticated profile and the live distribution must still agree immediately before handoff.
// Neither the feed nor any locally stored value supplies a URL, file name, app label or role.
export function assignedFile(expected: AppRole, current: ServerProfile | null, approval: {
  build: ApprovedBuild; paused: boolean;
}) {
  const assigned = current && destination(current);
  if (!assigned || assigned !== expected || approval.paused !== false) return null;
  const checked = verifiedBuild(assigned, approval.build);
  if (!checked) return null;
  const name = "NatureCare-" + release[assigned].label + "-" + checked.version + ".apk";
  return { name, url: "https://github.com/louay1992/NatureCare/releases/download/" + assigned + "-v" + checked.version + "/" + name };
}
