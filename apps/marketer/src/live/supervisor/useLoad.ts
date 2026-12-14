import { useCallback, useEffect, useRef, useState } from "react";
import { message } from "./parts";
import { loadAppended, loadFailed, loadResolved, loadView, shouldRead, startedAfter, wantedOf, type LoadState } from "./loadState";

/**
 * One server read on screen. A refresh of the same `key` keeps the last good answer while it reads, so it never blanks
 * the list; a new `key` (another team, filter or period) shows nothing of the old one (loadState.ts). `page` names the
 * list on screen: a further page is added with `append(page, …)`, and is dropped if another answer replaced it meanwhile.
 * `refresh` reads again in the same scope, as a pull to refresh does. `enabled` false (a hidden tab) defers the read until
 * the list is on screen again (shouldRead).
 */
export function useLoad<T>(load: () => Promise<T>, key: string, refresh = 0, enabled = true) {
  const [state, setState] = useState<LoadState<T> & { updatedAt?: string }>({ error: "" });
  const [turn, setTurn] = useState(0);
  // `refresh` (a change elsewhere, such as a decision on a member) reads again like a pull to refresh: same scope.
  const wanted = wantedOf(key, turn, refresh);
  const loader = useRef(load);
  useEffect(() => { loader.current = load; });
  const started = useRef<string>(undefined);
  useEffect(() => {
    if (!shouldRead(started.current, wanted, enabled)) return;
    started.current = wanted;
    let current = true;
    let done = false;
    loader.current().then((value) => { done = true; if (current) {
      const updatedAt = new Date().toISOString();
      setState((s) => ({ ...loadResolved(s, wanted, value), updatedAt }));
    } })
      .catch((problem: unknown) => {
        done = true;
        // A failed read is tried again when the list is back on screen (NC355-24); her «إعادة المحاولة» retries now.
        started.current = startedAfter(started.current, wanted, false);
        if (current) setState((s) => loadFailed(s, wanted, message(problem)));
      });
    // Hidden or replaced before it answered: its answer is dropped, so the same read starts again when it is wanted.
    return () => { current = false; if (!done && started.current === wanted) started.current = undefined; };
  }, [wanted, enabled]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const append = useCallback((page: string, extend: (data: T) => T) => setState((s) => loadAppended(s, page, extend)), []);
  const view = loadView(state, wanted);
  return { ...view, updatedAt: view.dataFor ? state.updatedAt : undefined, wanted, reload, append };
}
