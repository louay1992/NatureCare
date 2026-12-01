import { DiagnosticBoundary, diagnosticContext } from "../diagnostics";
import { useEffect } from "react";
import { Slot, usePathname } from "expo-router";
import CaptainApp from "../ui/CaptainApp";
export default function RootLayout() {
  const path=usePathname();
  useEffect(()=>diagnosticContext("screen"+path.replace(/[^A-Za-z0-9_]/g,"_"),"navigation"),[path]);
  return (
    <DiagnosticBoundary><CaptainApp>
      <Slot />
    </CaptainApp></DiagnosticBoundary>
  );
}
