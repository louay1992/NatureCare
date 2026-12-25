// Her order notifications as one state the screens show (the consent card after her order, the row in «حسابي» and its invitation in «طلباتي»):
//   checking → hidden (this browser cannot, or the owner has notifications off) | paused (off, but this browser is still
//              saved for her) | install (iPhone or iPad in a tab) | off | on | denied
//   off → asking (the browser's question, then the server saving) → on | denied | off (question left unanswered) | failed
//       | paused (turned off meanwhile: PUSH_OFF, nothing saved)
//   on → stopping (the server forgets this browser, then the browser unsubscribes) → off | on with the reason it could not
// Coming back to the page reads the state again (she may have allowed notifications in the browser's settings).
import { useCallback, useEffect, useRef, useState } from "react";
import { onReturn } from "./device";
import { push } from "./push";
import { pushPhase, showConsent, type PushError, type PushPlatform } from "./pushSupport";

export type PushPhase = "checking" | "hidden" | "paused" | "install" | "off" | "asking" | "on" | "stopping" | "denied" | "failed";
export type PushView = {
  phase: PushPhase;
  /** Why the last step did not go through (failed, or on after a switch-off the server did not hear). */
  error?: string;
  /** The browser's question was closed without an answer. */
  unanswered?: boolean;
  /** «تحقّق مجدداً» found the browser still refusing. */
  stillDenied?: boolean;
  /** Paused: this browser is still saved for her (she may remove it). */
  saved: boolean;
  /** The chat's notifications are off for this browser (they are until she turns them on). */
  chatMuted?: boolean;
  /** The chat's switch: being saved, or why it was not. */
  chatBusy?: boolean;
  chatError?: string;
  platform: PushPlatform;
  standalone: boolean;
  /** At the first reading: whether the consent card may show at all (pushSupport.ts showConsent). */
  consent: boolean;
};

/** The last phase read on this tab, so a screen that opens again (Back, a reload) starts as it last was: a row that
 *  will not show never takes room first, and one that will is there from the first frame (her list keeps its place). */
const PHASE_KEY = "naturecare.customer.push.phase";
const RESTING: PushPhase[] = ["hidden", "paused", "install", "off", "on", "denied"];
function lastPhase(): PushPhase | null {
  try {
    const value = typeof window !== "undefined" ? window.sessionStorage.getItem(PHASE_KEY) as PushPhase | null : null;
    return value && RESTING.includes(value) ? value : null;
  } catch { return null; }
}
function keepPhase(phase: PushPhase) {
  try { if (typeof window !== "undefined" && RESTING.includes(phase)) window.sessionStorage.setItem(PHASE_KEY, phase); } catch { /* this visit only */ }
}
/** The chat's switch as it last was on this tab. Until this browser's own answer is known it reads as off, as it is by default. */
const CHAT_KEY = "naturecare.customer.push.chat";
function lastChatMuted() {
  try { return typeof window === "undefined" || window.sessionStorage.getItem(CHAT_KEY) !== "on"; } catch { return true; }
}
function keepChat(muted: boolean) {
  try { if (typeof window !== "undefined") window.sessionStorage.setItem(CHAT_KEY, muted ? "off" : "on"); } catch { /* this visit only */ }
}

export function usePush(active = true) {
  // What the browser can do is known at once; what the server says, as it last said on this tab.
  const [view, setView] = useState<PushView>(() => ({ phase: push.support() === "unsupported" ? "hidden" : lastPhase() ?? "checking", saved: false, chatMuted: lastChatMuted(),
    platform: "desktop", standalone: false, consent: false }));
  const busy = useRef(false);
  const first = useRef(true);
  const shown = useRef(view);
  useEffect(() => { shown.current = view; });
  const read = useCallback(() => push.status().then((state) => {
    if (busy.current) return;
    const consent = showConsent({ support: state.support, available: state.available, subscribed: state.subscribed, dismissed: push.later(), permission: state.permission });
    const phase = pushPhase(state);
    keepPhase(phase);
    keepChat(state.chatMuted ?? true);
    setView((v) => ({ phase, saved: state.subscribed, chatMuted: state.chatMuted, platform: state.platform, standalone: state.standalone, consent: first.current ? consent : v.consent }));
    first.current = false;
  }, () => {
    // Anything unexpected reads as not available: nothing is shown.
    if (!busy.current) setView((v) => ({ ...v, phase: "hidden", consent: false }));
    first.current = false;
  }), []);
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
    const before = shown.current.phase;
    setView((v) => ({ ...v, phase: "asking", error: undefined, unanswered: false, stillDenied: false }));
    asked.then((answer) => setView((v) => ({ ...v, phase: answer === "on" ? "on" : answer === "denied" ? "denied" : "off",
      // What she just agreed to names her orders: chat waits for its own switch.
      ...(answer === "on" ? { chatMuted: true } : {}),
      unanswered: answer === "dismissed", stillDenied: answer === "denied" && before === "denied" })))
      .catch((error: PushError) => setView((v) => (error.kind === "off" ? { ...v, phase: "paused", saved: false } : { ...v, phase: "failed", error: error.message })))
      .finally(() => { busy.current = false; });
  }, []);

  const disable = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    const paused = shown.current.phase === "paused";
    setView((v) => ({ ...v, phase: "stopping", error: undefined }));
    push.disable().then(() => setView((v) => ({ ...v, phase: paused ? "paused" : "off", saved: false })))
      .catch((error: Error) => setView((v) => ({ ...v, phase: paused ? "paused" : "on", error: error.message })))
      .finally(() => { busy.current = false; });
  }, []);

  const setChat = useCallback((on: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setView((v) => ({ ...v, chatMuted: !on, chatBusy: true, chatError: undefined }));
    push.chat(on).then(() => { keepChat(!on); setView((v) => ({ ...v, chatBusy: false })); })
      .catch((error: Error) => setView((v) => ({ ...v, chatMuted: on, chatBusy: false, chatError: error.message })))
      .finally(() => { busy.current = false; });
  }, []);

  /** «ليس الآن»: kept on the device; the card does not come back on a later order. */
  const putOff = useCallback(() => { push.putOff(); setView((v) => ({ ...v, consent: false })); }, []);
  /** The card goes without remembering anything (paused: not her choice). */
  const close = useCallback(() => setView((v) => ({ ...v, consent: false })), []);

  return { view, enable, disable, setChat, putOff, close, recheck: read };
}
export type PushController = ReturnType<typeof usePush>;
