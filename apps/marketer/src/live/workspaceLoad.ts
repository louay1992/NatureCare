import { Buffer } from "buffer";

// The workspace loads in stages (skeleton loading, 7 December 2026): the shell opens as soon as her profile is known,
// and the catalogue and the orders arrive on their own, each region showing its template until its own part lands.
// Opened with the copy kept on the phone, the data is shown at once with a light refresh indicator instead.

export type WorkspacePart = "catalog" | "orders";
export type PartState = { loading: boolean; error?: string };
/** `refreshing`: the parts on screen from the copy kept on the phone that the server has not confirmed yet. */
export type WorkspaceParts = { catalog: PartState; orders: PartState; refreshing: WorkspacePart[] };

export const idleParts: WorkspaceParts = { catalog: { loading: false }, orders: { loading: false }, refreshing: [] };

/** `light`: a background sync of a workspace already on screen (workspaceSync.ts planWorkspaceRead): the catalogue only
 *  when due, the first page of orders merged by id. `catalogue`: read the catalogue in that sync (an offer boundary).
 *  `order`: an order notification's order, read in full history when the first page does not hold it (readWorkspace). */
/** `waitRetry`: a wide event's wait retry (App's wait timer, catalogueSync/sync.ts `wait`): the catalogue sync alone, from
 *  the state held for her, run beside the loads (createWorkspaceRequests `side`); no session check, profile or orders. */
export type WorkspaceReloadOptions = { keepSnapshot?: boolean; background?: boolean; light?: boolean; catalogue?: boolean; order?: string; waitRetry?: boolean };

function cancelledLoad() {
  const error = Error("Workspace load cancelled");
  error.name = "AbortError";
  return error;
}

/** Automatic reloads share the active request. An explicit reload can require data newer than that request. */
export function createWorkspaceRequests() {
  type Request = { controller: AbortController; promise: Promise<void>; replacement?: Promise<void> };
  let active: Request | undefined;
  let beside: AbortController | undefined;
  return {
    run(load: (signal: AbortSignal) => Promise<void>, background = false): Promise<void> {
      if (background && active) return active.promise;
      // A load reads the catalogue too: a wait retry running beside it is no longer needed.
      beside?.abort();
      beside = undefined;
      const previous = active;
      const controller = new AbortController();
      const { signal } = controller;
      const promise = Promise.resolve().then(async () => {
        if (signal.aborted) throw cancelledLoad();
        await load(signal);
        if (signal.aborted) throw cancelledLoad();
      }).catch((error: unknown) => {
        if (signal.aborted) {
          if (request.replacement) return request.replacement;
          throw cancelledLoad();
        }
        throw error;
      }).finally(() => {
        if (active?.controller === controller) active = undefined;
      });
      const request: Request = { controller, promise };
      active = request;
      if (previous) {
        previous.replacement = promise;
        previous.controller.abort();
      }
      return promise;
    },
    /** Whether a load is in flight (a background reload now would join it). */
    busy: () => !!active,
    /** A wait retry (App): it joins a load in flight, which reads the catalogue too; alone it runs on its own signal and
     *  never becomes the active load, so an automatic reload meanwhile is not joined to it (it would lose its session,
     *  profile and orders reads) but starts in full and cancels it. A sign-out (cancel) stops it too. */
    side(load: (signal: AbortSignal) => Promise<void>): Promise<void> {
      if (active) return active.promise;
      beside?.abort();
      const controller = new AbortController();
      beside = controller;
      return Promise.resolve().then(async () => {
        if (controller.signal.aborted) throw cancelledLoad();
        await load(controller.signal);
        if (controller.signal.aborted) throw cancelledLoad();
      }).finally(() => { if (beside === controller) beside = undefined; });
    },
    cancel() {
      active?.controller.abort();
      active = undefined;
      beside?.abort();
      beside = undefined;
    },
  };
}

/** The one ask that follows the copy of several pages (App keepCopy). A first download or a store-wide event writes most
 *  of her catalogue again, seconds on a weak phone, and the sync that follows those pages is asked at once, never held
 *  for the copy: a change made after it was read, while the copy was still written, would wait for the next event. So a
 *  copy of several pages that ends asks once more, unless a sync that starts after it does already. Only that copy
 *  counts, once: the small ones that syncs of one page write ask for nothing. Nor does any after the asks that follow
 *  one another spent their budget (`spent`): the copy would start them again for as long as the store changes. */
export function createCopyFollowUp() {
  let over = false;
  let pages = false;
  let late = false;
  let out = 0;
  return {
    /** A catalogue sync starts: it reads everything committed until now. */
    started() { late = false; over = false; out++; },
    /** It was answered (`several`: a complete answer of several pages); whether a copy of several pages ended meanwhile. */
    landed(several: boolean) {
      out--;
      pages ||= several;
      const owed = late;
      late = false;
      return owed;
    },
    failed() { out--; },
    /** The last ask was several pages again and no budget is left (sync.ts nextWaitPlan): the next event asks. */
    spent() { over = true; },
    /** A copy starts: whether it is the one of several pages, for `ended`. */
    writing() { const own = pages; pages = false; return own; },
    /** Those pages needed no new copy. */
    unchanged() { pages = false; },
    /** The copy ended, written or refused: whether to ask now; a sync that is out plans it as it lands. */
    ended(several: boolean) {
      if (!several || over) return false;
      if (out > 0) late = true;
      return out <= 0;
    },
  };
}

export type WaitTimers = { set(run: () => void, ms: number): unknown; clear(timer: unknown): void };
/** A wide event's wait retries (catalogueSync/sync.ts `wait`, App): each catalogue sync's outcome calls `plan` with the
 *  next try's delay, or null to end the waits; the timer then runs one retry (`retry`, the catalogue sync alone) through
 *  the workspace requests' `side`, only while `active` (the foreground). `pause` and `resume` follow the app's state,
 *  `stop` ends the waits (a sign-out, another account).
 *  A retry that joined a load in flight is not the try it was meant to be when that load's catalogue answer had already
 *  landed (or the load read none): once the load ends with no outcome planned meanwhile, the retry runs at once. A retry
 *  cancelled by a load that read no catalogue is armed again after its delay. An outcome planned meanwhile (the joined
 *  load's own answer) is the try, so a load is never doubled; and the chain never stalls until the safety check
 *  (review of the app, acceptance round 5: one retry in 60 s instead of 25 when the orders read outlasted the delay). */
export function createWaitRetries(deps: {
  requests: { busy(): boolean; side(load: (signal: AbortSignal) => Promise<void>): Promise<void> };
  retry: (signal: AbortSignal) => Promise<void>;
  active: () => boolean;
  timers?: WaitTimers;
}) {
  const timers: WaitTimers = deps.timers ?? { set: (run, ms) => setTimeout(run, ms), clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) };
  /** The planned delay (null: no wait), the delay of the next arming, and each outcome's turn. */
  let delay: number | null = null;
  let next = 0;
  let turn = 0;
  let timer: { id: unknown } | null = null;
  let running: object | null = null;
  const disarm = () => { if (timer) { timers.clear(timer.id); timer = null; } };
  const arm = () => {
    if (delay === null || running || timer || !deps.active()) return;
    const own: { id: unknown } = { id: undefined };
    timer = own;
    own.id = timers.set(() => { if (timer === own) { timer = null; fire(); } }, next);
  };
  const fire = () => {
    if (delay === null) return;
    const token = {};
    running = token;
    const seen = turn;
    const joined = deps.requests.busy();
    void deps.requests.side(deps.retry).catch(() => {}).then(() => {
      if (running !== token) return;
      running = null;
      // An outcome came meanwhile: `plan` armed what follows (or ended the waits).
      if (seen !== turn || delay === null) return;
      next = joined ? 0 : delay;
      arm();
    });
  };
  return {
    plan(ms: number | null) {
      turn++;
      disarm();
      running = null;
      delay = ms;
      next = ms ?? 0;
      arm();
    },
    pause: disarm,
    resume: arm,
    stop() {
      turn++;
      disarm();
      running = null;
      delay = null;
    },
  };
}

/** A load starting. A part already on screen keeps its data (a refresh never brings its template back); a part with no
 *  data waits in its template, and a retry clears its earlier message. `fromCache`: the data shown is the copy kept on
 *  the phone, being checked against the server. */
export function startParts(shown: Record<WorkspacePart, boolean>, fromCache = false): WorkspaceParts {
  return {
    catalog: { loading: !shown.catalog }, orders: { loading: !shown.orders },
    refreshing: fromCache ? (["catalog", "orders"] as const).filter((part) => shown[part]) : [],
  };
}

/** A part answered. Its data landed, or, for a part that was waiting in its template, its message is kept for its own
 *  region; a part already on screen keeps its data and the shell reports the failed refresh beside it. */
export function finishPart(parts: WorkspaceParts, part: WorkspacePart, error?: string): WorkspaceParts {
  const waited = parts[part].loading;
  return { ...parts, [part]: error && waited ? { loading: false, error } : { loading: false }, refreshing: parts.refreshing.filter((p) => p !== part) };
}

/** The copy kept on the phone, read after the load started: it takes the place of each part the server has not answered
 *  (`shown` false). One still on its way is then refreshed; one that failed shows the copy without its message. */
export function fillParts(parts: WorkspaceParts, shown: Record<WorkspacePart, boolean>): WorkspaceParts {
  const late = (["catalog", "orders"] as const).filter((part) => !shown[part]);
  const filled = { ...parts, refreshing: [...parts.refreshing, ...late.filter((part) => parts[part].loading)] };
  for (const part of late) filled[part] = { loading: false };
  return filled;
}

type KeptWorkspace = { at: number; sessionId?: string; supervisorSale?: boolean; snapshot: { profile: { role?: string; membership?: string | null; must_change_password?: boolean | null } } };

/** Only compare sessions already received from Auth. This claim is never used to authenticate a request. */
export function workspaceSessionId(token?: string) {
  const payload = token?.split(".")[1];
  if (!payload) return undefined;
  try {
    const { session_id } = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
    return typeof session_id === "string" && session_id ? session_id : undefined;
  } catch {
    return undefined;
  }
}

/** The copy kept on the phone may open the workspace before the server answers only for an approved account whose
 *  session is still valid: the same rule as the offline copy. */
export function cachedWorkspaceUsable(kept: KeptWorkspace | null | undefined,
  session: { expiresAt?: number; id?: string; verified: boolean; supervisorBuild?: boolean }, now: number) {
  return !!kept && (session.supervisorBuild
    ? kept.supervisorSale === true && kept.snapshot.profile.role === "supervisor"
    : !kept.supervisorSale && kept.snapshot.profile.membership === "approved") && !kept.snapshot.profile.must_change_password
    && (session.expiresAt ?? 0) * 1000 > now
    && (session.verified || (!!session.id && kept.sessionId === session.id));
}

/** The role the server confirmed in this run, per account. The copy kept on the phone may name an older role (a
 *  supervisor made a manager since), so a section a role opens asks the server only once that role is confirmed. */
export type ConfirmedRole = { owner: string; role: string };

export function roleConfirmed(confirmed: ConfirmedRole | undefined, owner: string, role: string) {
  return !!confirmed && confirmed.owner === owner && confirmed.role === role;
}
