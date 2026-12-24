// The phone's shelf for the stores it keeps (storeCopy.ts): the app's own storage, which also holds her cart. Android gives
// that storage six megabytes and reads at most two in a row, so a store lies there in pieces and only one is kept; a
// larger one is read from the server at each visit. A browser has shelf.web.ts.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Shelf } from "./storeCopy";

const PREFIX = "naturecare.customer.kept.";
export const shelf: Shelf = {
  get: async (keys) => { const found = new Map(await AsyncStorage.multiGet(keys.map((k) => PREFIX + k))); return keys.map((k) => found.get(PREFIX + k) ?? null); },
  put: (entries) => AsyncStorage.multiSet(entries.map(([k, v]): [string, string] => [PREFIX + k, v])),
  drop: (keys) => AsyncStorage.multiRemove(keys.map((k) => PREFIX + k)),
  keys: async () => (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length)),
  piece: 400_000, room: 1_500_000, stores: 1,
};
