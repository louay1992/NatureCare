// The saved-login gate: the phone's own prompt opens the captain's session, and the password is always there. What he was doing waits behind it
// as he left it.
import React, { useEffect, useRef, useState } from "react";
import { DayFlower, LeafButton, Note, L, useDew } from "@naturecare/ui";
import { biometric } from "../services/biometric";
import { EdgeFrame, Moment } from "./Stops";

export function BiometricGate({ owner, name, pending, onOpen, onPassword }: { owner: string; name: string; /** What opens behind it: «الطلب 52». */ pending?: string; onOpen: () => void; onPassword: () => void }) {
  const [state, setState] = useState<"idle" | "waiting" | "cancelled" | "changed">("idle");
  const asked = useRef(false);
  const ask = async () => {
    setState("waiting");
    const result = await biometric.unlock(owner);
    if (result === "ok") onOpen();
    else if (result === "changed") {
      await biometric.disable();
      setState("changed");
    } else setState("cancelled");
  };
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // Prompt once on open; later attempts are the captain's choice.
    const t = setTimeout(() => void ask(), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <EdgeFrame>
      <Moment testID="biometric-gate" picture={<DayFlower lit={24} size={206} pale />} title={"أهلاً " + (name.trim().split(/\s+/)[0] || "")} text="جولتك مقفلة، وما كنت تعمل عليه باقٍ كما تركته."
        foot={<>
          {state !== "changed" && <LeafButton kind="ivory" icon="focus" label={state === "waiting" ? "بانتظار بصمتك" : "افتح بالبصمة"} busy={state === "waiting"} onPress={() => void ask()} testID="biometric-open" />}
          <LeafButton kind={state === "changed" ? "ivory" : "dew"} label="ادخل بكلمة المرور" onPress={onPassword} testID="biometric-password" />
          <Quiet>البصمة لا تغادر هاتفك ولا تصل إلى NatureCare.</Quiet>
        </>}>
        {!!pending && <Note icon="external" style={{ alignSelf: "stretch", marginTop: 18 }}>{"بعد الفتح يظهر " + pending + "."}</Note>}
        {state === "changed" ? <Note alert icon="shield" tone="warn" title="تغيّرت بصمات هذا الهاتف" style={{ alignSelf: "stretch", marginTop: 18 }}>أوقفنا الدخول بالبصمة حماية لك. ادخل بكلمة المرور ثم فعّلها من جديد.</Note>
          : state === "cancelled" && <Note alert icon="info" tone="warn" title="لم يكتمل التحقق" style={{ alignSelf: "stretch", marginTop: 18 }}>جفّف إصبعك وأعد المحاولة، أو ادخل بكلمة المرور.</Note>}
      </Moment>
    </EdgeFrame>
  );
}
function Quiet({ children }: { children: string }) {
  const dew = useDew();
  return <L center size={13} color={dew.soft}>{children}</L>;
}
