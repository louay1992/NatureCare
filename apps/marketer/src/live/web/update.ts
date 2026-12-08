// «تحديث الآن» on the marketer web (web.nature-care.net). The page offers the update as soon as /marketer/build.json
// changes, while the browser is usually still installing the new service worker (it keeps the new build, a few MB).
// The tap waits for that install (bounded), asks the new worker to take over, and the page then reloads with a mark
// (?nc-update=) that the worker answers from the network however slow it is, never with the kept page of the build she
// is leaving (apps/marketer/web/sw.js). Pure (no React Native), so tests/web-update.test.ts drives it.

export const UPDATE_MARK = "nc-update";
export const ACTIVATE_MESSAGE = { type: "naturecare:activate-update" } as const;

type WorkerLike = Pick<ServiceWorker, "state" | "postMessage" | "addEventListener" | "removeEventListener">;
type RegistrationLike = { installing: WorkerLike | null; waiting: WorkerLike | null; update?: () => Promise<unknown> };
type ContainerLike = Pick<ServiceWorkerContainer, "addEventListener" | "removeEventListener">;

/** Waits until the installing worker is installed (or fails), at most `ms`. */
function installed(worker: WorkerLike, ms: number) {
  return new Promise<"done" | "timeout">((resolve) => {
    if (worker.state !== "installing") { resolve("done"); return; }
    const finish = (result: "done" | "timeout") => { clearTimeout(timer); worker.removeEventListener("statechange", change); resolve(result); };
    const change = () => { if (worker.state !== "installing") finish("done"); };
    const timer = setTimeout(() => finish("timeout"), ms);
    worker.addEventListener("statechange", change);
  });
}

/**
 * Hands the page to the new worker: "activated" when it took over, "none" when there is no new worker (no worker at all,
 * or its install failed), "timeout" when the install or the hand-over took too long. The page reloads in every case.
 */
export async function activateUpdate(registration: RegistrationLike | null, container: ContainerLike | null,
  { installWait = 45000, activateWait = 5000 }: { installWait?: number; activateWait?: number } = {}): Promise<"activated" | "none" | "timeout"> {
  if (!registration || !container) return "none";
  const installing = registration.installing;
  if (installing && (await installed(installing, installWait)) === "timeout") return "timeout";
  const waiting = registration.waiting;
  if (!waiting) return "none";
  return new Promise((resolve) => {
    const finish = (result: "activated" | "timeout") => { clearTimeout(timer); container.removeEventListener("controllerchange", change); resolve(result); };
    const change = () => finish("activated");
    const timer = setTimeout(() => finish("timeout"), activateWait);
    container.addEventListener("controllerchange", change);
    waiting.postMessage(ACTIVATE_MESSAGE);
  });
}

/** The address the update reloads to: this screen's own, with the update mark (replacing an earlier one). */
export function updateAddress(location: { pathname: string; search: string; hash: string }, stamp: number) {
  const rest = location.search.replace(/^\?/, "").split("&").filter((part) => part && !part.startsWith(UPDATE_MARK + "="));
  return `${location.pathname}?${[...rest, `${UPDATE_MARK}=${stamp}`].join("&")}${location.hash}`;
}
