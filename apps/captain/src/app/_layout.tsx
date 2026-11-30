import { DiagnosticBoundary } from "../diagnostics";
import { Slot } from "expo-router";
import CaptainApp from "../ui/CaptainApp";
export default function RootLayout() {
  return (
    <DiagnosticBoundary><CaptainApp>
      <Slot />
    </CaptainApp></DiagnosticBoundary>
  );
}
