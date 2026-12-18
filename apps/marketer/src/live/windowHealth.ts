import { requireOptionalNativeModule } from "expo";
import { AppState, Platform } from "react-native";

// One pending frame at most, even when the JS thread is stalled. No background timer.
export function watchSalesWindow() {
  if (Platform.OS !== "android") return;
  const native = requireOptionalNativeModule<{ painted(): void }>("SalesHealth");
  if (!native) return;
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  function stop() {
    running = false;
    clearTimeout(timer);
    if (frame !== undefined) cancelAnimationFrame(frame);
  }
  function probe() {
    frame = requestAnimationFrame(() => {
      if (!running) return;
      native?.painted();
      timer = setTimeout(probe, 3000);
    });
  }
  function start() {
    stop();
    running = true;
    probe();
  }
  if (!AppState.currentState || AppState.currentState === "active") start();
  const sub = AppState.addEventListener("change", (state) => state === "active" ? start() : stop());
  return () => { stop(); sub.remove(); };
}
