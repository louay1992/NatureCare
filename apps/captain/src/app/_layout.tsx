import { DiagnosticBoundary, diagnosticContext } from "../diagnostics";
import { useEffect } from "react";
import { Slot, router, useSegments } from "expo-router";
import CaptainApp from "../ui/CaptainApp";
import { CrashPage } from "../ui/CrashPage";
import { GestureHandlerRootView } from "react-native-gesture-handler";
export default function RootLayout() {
  // Report the route template (e.g. "screen_order_[id]"), never the concrete path with its identifiers.
  const segments=useSegments() as string[];
  const route="screen_"+(segments.map((s)=>s.startsWith("[")?"$"+s.replace(/[^A-Za-z0-9_]/g,""):s.replace(/[^A-Za-z0-9_]/g,"_")).join("_")||"index");
  useEffect(()=>diagnosticContext(route,"navigation"),[route]);
  return (
    // Drag-to-reorder (order lists) needs the gesture root around the whole app.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <DiagnosticBoundary page={(again)=><CrashPage onAgain={again} onHome={()=>{router.replace("/");again();}} />}><CaptainApp>
        <Slot />
      </CaptainApp></DiagnosticBoundary>
    </GestureHandlerRootView>
  );
}
