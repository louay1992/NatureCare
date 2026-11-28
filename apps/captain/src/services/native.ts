import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

export interface NativePushState {
  id: string;
  secret: string;
  token: string;
  owner: string;
  binding: string;
  pendingUnbind: boolean;
  generation: number;
  lastReceivedAt: number;
}
interface CaptainNative {
  pushState(): Promise<NativePushState>;
  flushPush(): Promise<boolean>;
  savePushBinding(id: string, secret: string, token: string, owner: string, binding: string, generation: number): Promise<boolean>;
  clearPushBinding(): Promise<boolean>;
  legacyState(): Promise<{ session?: string | null; signedOut?: boolean; read: boolean }>;
}
export const native = Platform.OS === "android"
  ? requireOptionalNativeModule<CaptainNative>("CaptainInstaller") : null;
