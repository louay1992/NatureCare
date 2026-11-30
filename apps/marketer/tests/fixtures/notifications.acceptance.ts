// Compiled only by the explicitly local Metro resolver. The permission prompt,
// notification listeners and dismissal APIs remain the real native implementation.
export * from "expo-notifications";
export async function getDevicePushTokenAsync() {
  return { type:"android" as const, data:"acceptance-only-fcm-token-never-sent-to-google" };
}
