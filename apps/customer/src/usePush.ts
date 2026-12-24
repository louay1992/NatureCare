// Her order notifications as one state the screens show (the consent card after her order, the row in «طلباتي»):
//   checking → hidden (this browser cannot) | install (iPhone or iPad in a tab) | off | on | denied
//   off → asking (the browser's question, then the server saving) → on | denied | off (question left unanswered) | failed
//   on → stopping (the server forgets this browser, then the browser unsubscribes) → off | on with the reason it could not
// Coming back to the page reads the state again (she may have allowed notifications in the browser's settings).
import { useCallback, useEffect, useRef, useState } from "react";
import { onReturn } from "./device";
import { push } from "./push";
import { showConsent, type PushPlatform, type PushState } from "./pushSupport";

export type PushPhase = "checking" | "hidden" | "install" | "off" | "asking" | "on" | "stopping" | "denied" | "failed";
export type PushView = {
  phase: PushPhase;
  /** Why the last step did not go through (failed, or on after a switch-off the server did not hear). */
  error?: string;
  /** The browser's question was closed without an answer. */
  unanswered?: boolean;
  platform: PushPlatform;
  standalone: boolean;
  /** At the first reading: whether the consent card may show at all (pushSupport.ts showConsent). */
  consent: boolean;
};

function phaseOf(state: PushState): PushPhase {
  if (state.support === "unsupported") return "hidden";
  if (state.support === "needs-install") return "install";
  if (state.subscribed) return "on";
  return state.permission === "denied" ? "denied" : "off";
}

export function usePush(active = true) {
  // What the browser can do is known at once: a row that will not show never takes room first (her list keeps its place).
  const [view, setView] = useState<PushView>(() => ({ phase: push.support() === "unsupported" ? "hidden" : "checking", platform: "desktop", standalone: false, consent: false }));
  const busy = useRef(false);
  const first = useRef(true);
  const read = useCallback(async () => {
    const state = await push.status().catch(() => null);
    if (busy.current || !state) return;
    const consent = showConsent({ support: state.support, subscribed: state.subscribed, dismissed: push.later(), permission: state.permission });
    setView((v) => ({ phase: phaseOf(state), platform: state.platform, standalone: state.standalone, consent: first.current ? consent : v.consent }));
    first.current = false;
  }, []);
  useEffect(() => {
    if (!active) return;
    void read();
    return onReturn(() => { if (!busy.current) void read(); });
  }, [active, read]);

  /** From her tap: nothing is awaited before the browser's question (push.enable asks it first). */
  const enable = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    const asked = push.enable();
    setView((v) => ({ ...v, phase: "asking", error: undefined, unanswered: false }));
    asked.then((answer) => setView((v) => ({ ...v, phase: answer === "on" ? "on" : answer === "denied" ? "denied" : "off", unanswered: answer === "dismissed" })))
      .catch((error: Error) => setView((v) => ({ ...v, phase: "failed", error: error.message })))
      .finally(() => { busy.current = false; });
  }, []);

  const disable = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    setView((v) => ({ ...v, phase: "stopping", error: undefined }));
    push.disable().then(() => setView((v) => ({ ...v, phase: "off" })))
      .catch((error: Error) => setView((v) => ({ ...v, phase: "on", error: error.message })))
      .finally(() => { busy.current = false; });
  }, []);

  /** «ليس الآن»: kept on the device; the card does not come back on a later order. */
  const putOff = useCallback(() => { push.putOff(); setView((v) => ({ ...v, consent: false })); }, []);

  return { view, enable, disable, putOff, recheck: read };
}
export type PushController = ReturnType<typeof usePush>;
