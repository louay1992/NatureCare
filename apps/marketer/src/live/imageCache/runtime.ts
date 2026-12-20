import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { catalogueOrigin as origin } from "../config";
import type { Product, Item } from "../model";
import { offerOrder } from "../storefront/offers";
import { createOrderReadQueue } from "../storefront/orderReadQueue";
import { allowed, createCache, defaults, limitFor, originalPhoto, variants, type Options, type Counts, type Size } from "./engine";
import { createStore, wifi } from "./store";

// Only media shared by the public catalogue. No IDs, cart contents, account
// details, addresses or favourite lists are written to the on-disk index.
const key = "nc.catalogue.image-preferences.v1";
const listeners = new Set<() => void>();
const counters = new Set<() => void>();
let options: Options | null = null;
let counts: Counts = { used: 0, limit: limitFor(0), hits: 0, saved: 0, received: 0 };
export const getCounts = () => counts;
export const getOptions = () => options;
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function subscribeCounts(fn: () => void) {
  counters.add(fn);
  return () => {
    counters.delete(fn);
  };
}
const images = createCache(createStore(origin), (n) => {
  counts = n;
  counters.forEach((fn) => fn());
});
const start = AsyncStorage.getItem(key)
  .then((raw) => {
    const value = JSON.parse(raw ?? "{}");
    return { enabled: value.enabled !== false, saver: value.saver === true, wifiOnly: value.wifiOnly === true };
  })
  .catch(() => defaults)
  .then((value) => {
    options = value;
    listeners.forEach((fn) => fn());
  });
const queue = createOrderReadQueue(5);
// Long downloads must not head-of-line block the next product's thumbnail.
const originals = createOrderReadQueue(2);
const upgrades = createOrderReadQueue(2);
let epoch = 0;
export const refreshSpace = () => images.refresh().catch(() => {});
export async function clearPictures() {
  epoch++;
  await images.clear();
}
export async function configure(next: Options) {
  await AsyncStorage.setItem(key, JSON.stringify(next));
  epoch++;
  options = next;
  listeners.forEach((fn) => fn());
}
export function canPrefetch() {
  return !!options?.enabled && !options.saver && !highQualityBlocked();
}
function highQualityBlocked() {
  return options?.wifiOnly === true && !wifi();
}
const thumbnails = new Map<string, string>();
const smallFiles = new Set<string>();
let indexed: Product[] | undefined;
let indexing: ReturnType<typeof setTimeout> | undefined;
export function prioritize(products: Product[], favorites: string[], cart: Item[]) {
  const star = new Set(favorites),
    bag = new Set(cart.map((i) => i.product_id));
  const weights = new Map<string, number>();
  const now = Date.now();
  clearTimeout(indexing);
  if (products !== indexed) {
    indexed = products;
    thumbnails.clear();
    smallFiles.clear();
  }
  // The visible cards already have their thumbnail URLs. Yield between
  // batches of cache weights so layout never waits for the entire catalogue.
  let index = 0;
  function step() {
    const stop = Math.min(products.length, index + 80);
    while (index < stop) {
      const p = products[index++];
      const weight =
        (bag.has(p.id) ? 48 : 0) + (star.has(p.id) ? 36 : 0) + (p.popular_rank ? 12 : 0) + (offerOrder(p, now) != null ? 18 : 0);
      for (const m of p.media) {
        if (m.kind !== "image") continue;
        if (m.gallery && allowed(origin, m.gallery) && m.gallery !== m.url) {
          smallFiles.add(m.gallery);
          if (weight) weights.set(m.gallery, Math.max(weights.get(m.gallery) ?? 0, weight));
        }
        if (!allowed(origin, m.url)) continue;
        if (m.thumb && m.thumb !== m.url && allowed(origin, m.thumb)) {
          thumbnails.set(m.url, m.thumb);
          smallFiles.add(m.thumb);
        }
        if (weight) {
          for (const url of variants(origin, m.url, "detail", defaults, true, m.thumb ?? undefined)) {
            weights.set(url, Math.max(weights.get(url) ?? 0, weight));
          }
        }
      }
    }
    if (index < products.length) indexing = setTimeout(step, 0);
    else images.prioritize(weights);
  }
  step();
}
export function resetPriority() {
  clearTimeout(indexing);
  indexed = undefined;
  thumbnails.clear();
  smallFiles.clear();
  images.prioritize(new Map());
}
export function watchSpace() {
  void refreshSpace();
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") void refreshSpace();
    else if (state === "background") void images.persist().catch(() => {});
  });
  return () => subscription.remove();
}
export function sources(url: string, size: Size, prefs: Options) {
  return variants(origin, url, size !== "zoom" && smallFiles.has(url) ? "thumb" : size, prefs, !prefs.wifiOnly || wifi(), thumbnails.get(url));
}
export function savedOriginal(url: string) {
  if (options?.enabled && allowed(origin, url) && originalPhoto(origin, url) === url) {
    return images.existing(url).catch(() => undefined);
  }
}
export function cached(url: string, signal: AbortSignal, ahead = false, size?: Size) {
  const version = epoch;
  const run = size === "zoom" ? originals : ahead ? upgrades : queue;
  return run(async () => {
    if ((ahead && AppState.currentState === "background") || signal.aborted || version !== epoch || !options?.enabled || !allowed(origin, url)) throw Error("Cancelled");
    return images.read(url, ahead, signal);
  }, signal);
}
export const dropImage = (url: string) => images.forget(url).catch(() => {});
export function prepareNearby(urls: string[], other?: (urls: string[]) => void) {
  const controller = new AbortController();
  void start.then(() => {
    if (!options?.enabled || options.saver || highQualityBlocked() || controller.signal.aborted) return;
    if (AppState.currentState === "background") return;
    const nearby: string[] = [];
    for (const url of urls) {
      if (url && !nearby.includes(url)) nearby.push(url);
      if (nearby.length === 2) break;
    }
    const outside = nearby.filter((url) => !allowed(origin, url));
    if (outside.length) other?.(outside);
    for (const url of nearby) {
      if (allowed(origin, url)) void cached(sources(url, "detail", options)[0], controller.signal, true).catch(() => {});
    }
  });
  return () => controller.abort();
}
