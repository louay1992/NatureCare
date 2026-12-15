// The cart's own corner of the device's storage, apart from any other NatureCare app on the same device or domain.
import AsyncStorage from "@react-native-async-storage/async-storage";

const PREFIX = "naturecare.customer.";

export const cartStorageKey = (code: string) => `${PREFIX}cart.${code}`;

export async function load(key: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(key); } catch { return null; }
}

export async function save(key: string, value: string) {
  try { await AsyncStorage.setItem(key, value); } catch { /* full or blocked storage: the cart lives on in memory */ }
}
