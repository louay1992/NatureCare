import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

// The kit's SwipeConfirm plays no haptics of its own (HapticHandler contract); the captain passes its own, which follow
// the captain's haptics preference and stay silent on the web.
test("the captain's swipes to confirm play haptics through the captain's preference", () => {
  for (const file of ["../src/ui/DeliveryConfirm.tsx", "../src/review/KitGallery.tsx"]) {
    const source = read(file);
    assert.match(source, /<SwipeConfirm[\s\S]*?onHaptic=/, `${file} passes the app's haptics`);
    assert.match(source, /if \(!prefs\.haptics \|\| Platform\.OS === "web"\) return;/, `${file} honours the preference`);
  }
});
