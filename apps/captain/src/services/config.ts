import Constants from "expo-constants";
export interface DeliveryConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  appOrigin: string;
  downloadOrigin: string;
  preview: boolean;
  firebaseConfigured: boolean;
  sessionNamespace?: string;
  quickPreview?: boolean;
  previewChannel?: string;
}
export const config = Constants.expoConfig?.extra?.delivery as DeliveryConfig;
if (!config?.supabaseUrl || !config.supabaseAnonKey)
  throw Error("إعداد اتصال التطبيق غير متاح");
