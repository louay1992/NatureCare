import { advances, distribution, release, verifiedBuild, type AppRole, type ApprovedBuild } from "./AccountDownloadPolicy.ts";

const feed = "https://raw.githubusercontent.com/louay1992/NatureCare/approved-downloads/downloads.json";
const published = (production: boolean) =>
  production ? "https://dashboard.nature-care.net/api/download-page" : "/api/download-page";
const latest: Partial<Record<AppRole, ApprovedBuild>> = {};

async function readText(url: string, signal: AbortSignal, timeout: number) {
  if (signal.aborted) throw Error("Cancelled");
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeout);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const response = await fetch(url, {
      signal: controller.signal, credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw Error("Unavailable");
    return await response.text();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

export async function downloadOffer(role: AppRole, signal: AbortSignal, production: boolean) {
  // Some mobile networks cannot reach the raw GitHub host. Keep preview reads
  // separate. Parse and validate outside the retry so a bad registry fails closed.
  const direct = () => readText(feed, signal, 3500).catch(() => null);
  const text = production
    ? await readText(published(true) + "?releases=1", signal, 4500).catch(direct)
    : await direct();
  if (signal.aborted) throw Error("Cancelled");
  const registry = text === null ? null : JSON.parse(text);
  // Only a network failure can use the last in-memory approval or the reviewed pin. An invalid
  // registry, stale replica, or replacement of a previously accepted file must fail closed.
  const build = text === null ? latest[role] ?? release[role]
    : registry?.schema === 1 ? verifiedBuild(role, registry.apps?.[role]) : null;
  if (!build) throw Error("No verified release");
  // Read last, immediately before use. A failed or malformed distribution response has no fallback.
  const live = await readText(published(production) + "?live=1", signal, 8000);
  const policy = distribution(role, JSON.parse(live));
  if (signal.aborted) throw Error("Cancelled");
  // A persisted high-water mark can veto a rollback, never select a download. Storage is optional.
  const key = "naturecare.approved-download.v1." + role;
  let previous: ApprovedBuild | null = null;
  try { previous = verifiedBuild(role, JSON.parse(localStorage.getItem(key) ?? "null")); } catch {}
  if (!advances(build, latest[role] ?? release[role]) || (previous && !advances(build, previous)))
    throw Error("Release changed");
  latest[role] = build;
  try { localStorage.setItem(key, JSON.stringify(build)); } catch {}
  return { role, build, ...policy, fallback: text === null };
}
export type DownloadOffer = Awaited<ReturnType<typeof downloadOffer>>;

// Counts a browser handoff, not a completed installation. No profile, device ID or source URL in the event.
export async function reportHandoff(production: boolean, token: string, role: AppRole) {
  if (production && location.origin !== "https://web.nature-care.net") return;
  await fetch(published(production), {
    method: "POST", keepalive: true, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    mode: production ? "cors" : "same-origin",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ event: "download", device: "android", role, id: crypto.randomUUID() }),
  });
}
