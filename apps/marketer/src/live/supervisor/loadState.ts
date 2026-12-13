// One server read on screen, as pure state (findings NC355-08): an answer belongs to the request it answers (`key#turn`)
// and its rows to that key's scope (the team, filter and period in `key`). A refresh of the same scope keeps the last
// rows on screen while it reads; a new scope shows nothing of the old one, its error included; a page that arrives for
// an earlier request is dropped instead of extending the list on screen.
export type LoadState<T> = { data?: T; dataFor?: string; error: string; errorFor?: string };

export const scopeOf = (wanted: string) => wanted.slice(0, wanted.lastIndexOf("#"));

export function loadResolved<T>(s: LoadState<T>, wanted: string, value: T): LoadState<T> {
  return { data: value, dataFor: wanted, error: "", errorFor: undefined };
}

export function loadFailed<T>(s: LoadState<T>, wanted: string, error: string): LoadState<T> {
  return { ...s, error, errorFor: wanted };
}

/** A further page for the list as last read by `wanted`; ignored when the list on screen is another read's. */
export function loadAppended<T>(s: LoadState<T>, wanted: string, extend: (data: T) => T): LoadState<T> {
  return s.dataFor === wanted && s.data !== undefined ? { ...s, data: extend(s.data) } : s;
}

/**
 * What the screen shows for `wanted`. `dataFor` names the read the rows on screen came from: a further page extends that
 * read (NC355-31), which is not `wanted` while a refresh is reading or after it failed.
 */
export function loadView<T>(s: LoadState<T>, wanted: string): { data?: T; dataFor?: string; error: string; loading: boolean } {
  const same = s.dataFor !== undefined && scopeOf(s.dataFor) === scopeOf(wanted);
  const error = s.errorFor === wanted ? s.error : "";
  const view = { data: same ? s.data : undefined, error, loading: s.dataFor !== wanted && s.errorFor !== wanted };
  return same ? { ...view, dataFor: s.dataFor } : view;
}

/** The name of one read in useLoad: its scope (`key`), then the turn of a reload and the refresh it answers. */
export function wantedOf(key: string, turn: number, refresh: number): string {
  return `${key}#${turn}.${refresh}`;
}

/**
 * Whether a list reads now: only while it is on screen (`enabled`), and once per read (`wanted`). A tab that is hidden
 * when its team, period or a change elsewhere moves its read on catches up when she opens it again, instead of every
 * visited tab reading at once behind the one she looks at.
 */
export function shouldRead(started: string | undefined, wanted: string, enabled: boolean): boolean {
  return enabled && started !== wanted;
}

/**
 * The read marked as done once `wanted` has answered (NC355-24): a failed read is not done, so it starts again when the
 * list comes back on screen; a newer read already started is kept.
 */
export function startedAfter(started: string | undefined, wanted: string, ok: boolean): string | undefined {
  return ok || started !== wanted ? started : undefined;
}
