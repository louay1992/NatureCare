// The public fingerprint is safe to copy into the owner's dashboard. Only this
// process holds the random proof. It is never saved in a draft or sign-in vault.
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";

type Device = { proof: string; tag: string };
let active: Device | undefined;
export const pairedTag = () => active?.tag;
export const leaveTest = () => { active = undefined; };
export async function makeTestDevice(): Promise<Device> {
  const proof = (randomUUID() + randomUUID()).replace(/-/g, "").toLowerCase();
  const tag = (await digestStringAsync(CryptoDigestAlgorithm.SHA256, proof)).slice(0, 20).toUpperCase();
  return { proof, tag };
}
export function activateTestDevice(device: Device) { active = device; }
export function testParameters(purpose: string) {
  return active && (purpose === "register" || purpose === "login") ? { test_device: active.proof } : {};
}
