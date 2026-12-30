// Whether this phone lets the app notify him. Asked only while a page that says so stands, and again when he comes back from the phone's settings.
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { asksHim } from "../domain/phone";
import { push } from "./push";
import { ring } from "./ring";
import { vault } from "./vault";

export function usePhoneNotices(on: boolean) {
  const [off, setOff] = useState(false);
  const again = useCallback(async () => {
    // The browser and the preview package have no notices of their own: nothing is said about them.
    if (!ring.supported) return;
    const now = await push.diagnostics().catch(() => null);
    if (now && !now.preview) setOff(now.permission !== "granted");
  }, []);
  useEffect(() => {
    if (!on) return;
    void Promise.resolve().then(again);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") void again(); });
    return () => sub.remove();
  }, [on, again]);
  return { off, again };
}

const ASKED = "notices-asked", CALM = 5000;
/** The app asks for the notices itself once on a phone, when the captain has stood still on one of his places for a moment. */
export function useNoticesQuestion(owner: string | undefined, busy: boolean, asking: boolean, ask: () => void) {
  const latest = useRef(ask);
  useEffect(() => { latest.current = ask; });
  useEffect(() => {
    if (!owner || !ring.supported) return;
    if (asking) { void vault.set(ASKED, true).catch(() => {}); return; }
    if (busy) return;
    let live = true;
    const calm = setTimeout(() => void Promise.all([push.diagnostics(), vault.get<boolean>(ASKED)]).then(([now, asked]) => {
      if (live && asksHim({ ...now, asked: !!asked, busy: false })) latest.current();
    }, () => {}), CALM);
    return () => { live = false; clearTimeout(calm); };
  }, [owner, busy, asking]);
}
