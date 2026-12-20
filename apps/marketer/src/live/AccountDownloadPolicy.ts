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

export const release = {
  marketer: { name: "المسوّقة", label: "Marketer", version: "1.9.3", bytes: 93211050 },
  supervisor: { name: "المشرفة", label: "Supervisor", version: "1.1.2", bytes: 92867050 },
} as const;
export type AppRole = keyof typeof release;
export function artifact(role: AppRole) {
  const app = release[role];
  const fallback = encodeURIComponent("https://web.nature-care.net/?download=account&launch=help");
  return {
    ...app,
    intent: "intent://home#Intent;scheme=naturecare-" + role + ";package=net.naturecare." + role + ";S.browser_fallback_url=" + fallback + ";end",
  };
}

// Existing signed releases are public. Only the current server assignment selects a file in the UI.
// No URL, file name or role is read from a deep link, form, preference or local catalogue.
export function assignedFile(expected: AppRole, current: ServerProfile | null) {
  const assigned = current && destination(current);
  if (!assigned || assigned !== expected) return null;
  const { version, label } = release[assigned];
  const name = "NatureCare-" + label + "-" + version + ".apk";
  return { name, url: "https://github.com/louay1992/NatureCare/releases/download/" + assigned + "-v" + version + "/" + name };
}
