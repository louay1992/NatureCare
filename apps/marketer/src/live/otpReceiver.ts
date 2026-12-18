import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { captureCode } from "./otpCapture";

type Sms = {
  start(request: number): Promise<boolean>;
  cancel(request: number): void;
  addListener(name: "onSalesCode", callback: (event: {request: number; code: string}) => void): {remove(): void};
};
const native = Platform.OS === "android" ? requireOptionalNativeModule<Sms>("SalesSms") : null;
let sequence = 0;
let active: ReturnType<typeof captureCode> | undefined;
export const stopListening = () => active?.cancel();

export async function listenForCode() {
  stopListening();
  const id = ++sequence;
  let abort: (() => void) | undefined;
  const capture = captureCode(() => {
    clearTimeout(timer);
    if (active === capture) active = undefined;
    abort?.();
  });
  const timer = setTimeout(capture.cancel, 300000);
  active = capture;
  try {
    if (native) {
      const sub = native.addListener("onSalesCode", e => { if (e.request === id) capture.accept(e.code); });
      abort = () => { sub.remove(); native.cancel(id); };
      // A missing/unresponsive Play services installation must not block sending.
      const ready = await Promise.race([native.start(id), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 1500))]);
      if (!ready) capture.cancel();
    } else if (Platform.OS === "web" && typeof window !== "undefined" && "OTPCredential" in window) {
      const control = new AbortController();
      abort = () => control.abort();
      const credentials = navigator.credentials as unknown as {get(o: object): Promise<{code: string} | null>};
      void credentials.get({otp: {transport:["sms"]}, signal:control.signal})
        .then(result => capture.accept(result?.code ?? "")).catch(capture.cancel);
    } else capture.cancel();
  } catch { capture.cancel(); }
  return capture;
}
