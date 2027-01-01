import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleImage } from "../src/v3/imageLoading.ts";

test("priority follows the viewport, including wide screens, not the first two products per section", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value: { innerWidth: 768, innerHeight: 1024 }, configurable: true });
  try {
    const photo = (top: number, left: number, isConnected = true) => ({
      loading: "lazy", isConnected,
      getBoundingClientRect: () => ({ top, left, bottom: top + 60, right: left + 60, width: 60, height: 60 }),
    });
    const row = [photo(100, 4), photo(100, 202), photo(100, 410), photo(100, 630), photo(1023, 0),
      photo(1024, 0), photo(3100, 0), photo(100, 768), photo(-65, 12), photo(10, 0, false)];
    row.forEach(image => visibleImage(image as unknown as HTMLImageElement));
    await Promise.resolve();
    assert.deepEqual(row.map(x => x.loading), [...Array(5).fill("eager"), ...Array(5).fill("lazy")]);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
