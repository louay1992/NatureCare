import { DiagnosticBoundary, diagnosticContext } from "../diagnostics";
import { useEffect } from "react";
import { Slot, router, usePathname, useSegments } from "expo-router";
import { standsAt } from "../services/back";
import CaptainApp from "../ui/CaptainApp";
import { CrashPage } from "../ui/CrashPage";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SameLayout } from "@naturecare/ui";
export default function RootLayout() {
  // Report the route template (e.g. "screen_order_[id]"), never the concrete path with its identifiers.
  const segments=useSegments() as string[];
  const route="screen_"+(segments.map((s)=>s.startsWith("[")?"$"+s.replace(/[^A-Za-z0-9_]/g,""):s.replace(/[^A-Za-z0-9_]/g,"_")).join("_")||"index");
  useEffect(()=>diagnosticContext(route,"navigation"),[route]);
  const path=usePathname();
  useEffect(()=>standsAt(path),[path]);
  return (
    // Drag-to-reorder (order lists) needs the gesture root around the whole app.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SameLayout><DiagnosticBoundary page={(again)=><CrashPage onAgain={again} onHome={()=>{router.replace("/");again();}} />}><CaptainApp>
        <Slot />
      </CaptainApp></DiagnosticBoundary></SameLayout>
    </GestureHandlerRootView>
  );
}
