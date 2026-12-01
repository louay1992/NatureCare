import { DiagnosticBoundary, diagnosticContext } from "../diagnostics";
import { useEffect } from "react";
import { Slot, useSegments } from "expo-router";
import CaptainApp from "../ui/CaptainApp";
export default function RootLayout() {
  // Report the route template (e.g. "screen_order_[id]"), never the concrete path with its identifiers.
  const segments=useSegments() as string[];
  const route="screen_"+(segments.map((s)=>s.startsWith("[")?"$"+s.replace(/[^A-Za-z0-9_]/g,""):s.replace(/[^A-Za-z0-9_]/g,"_")).join("_")||"index");
  useEffect(()=>diagnosticContext(route,"navigation"),[route]);
  return (
    <DiagnosticBoundary><CaptainApp>
      <Slot />
    </CaptainApp></DiagnosticBoundary>
  );
}
