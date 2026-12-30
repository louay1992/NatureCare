// Whether this phone lets the app notify him. Asked only while a page that says so stands, and again when he comes back from the phone's settings.
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { push } from "./push";
import { ring } from "./ring";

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
