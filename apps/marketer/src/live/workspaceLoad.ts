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
