import React, { useEffect, useState } from "react";
import { Button, Txt } from "../../design/kit";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import type { RewardVoucherProps } from "./RewardVouchers";
// Load the list/form only on demand; keep the storefront's initial bundle within its existing budget.
export function RewardVoucherEntry(props: RewardVoucherProps & { list?: boolean }) {
 const [open, setOpen] = useState(props.list === true);
 const [module, setModule] = useState<typeof import("./RewardVouchers")>();
 const [failed, setFailed] = useState(false);
 const [attempt, setAttempt] = useState(0);
 // The list is taller than the line it replaces: it opens once her finger is up.
 const pressHeld = usePressHeld();
 useEffect(() => {
  if (!open) return;
  let live = true;
  import("./RewardVouchers").then((value) => { if (live) { setModule(value); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
  return () => { live = false; };
 }, [open, attempt]);
 if (!open) return <Button title={props.selected ? "قسيمة جائزة محددة · تغيير" : "استخدام قسيمة جائزة"} variant="secondary" small disabled={props.disabled} onPress={() => setOpen(true)} />;
 return <SteadyWhilePressed held={pressHeld}>{module ? <module.RewardVouchers {...props} />
  : failed ? <Button title="إعادة تحميل قسائم الجوائز" variant="secondary" onPress={() => setAttempt((n) => n + 1)} />
  : <Txt kind="small" accessibilityLiveRegion="polite">جارٍ فتح قسائم الجوائز…</Txt>}</SteadyWhilePressed>;
}

// The inline suggestion is optional, including when a saved cart reopens offline.
const Advice = React.lazy(() => import("./RewardAdviceCard")
  .then(m => ({ default: m.RewardAdviceCard }))
  .catch(() => ({ default: () => null })));
export function RewardAdvice(props: import("./RewardAdviceCard").RewardAdviceProps) {
 return <React.Suspense fallback={null}><Advice {...props} /></React.Suspense>;
}
