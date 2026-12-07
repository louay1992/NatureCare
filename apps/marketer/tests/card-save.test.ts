import assert from "node:assert/strict";
import test from "node:test";
import { cardSaveDenied, cardSaveRoute } from "../src/live/storefront/cardSave.ts";

test("the sales card goes to the photos where saving needs no blocked permission", () => {
  assert.equal(cardSaveRoute("ios", "17.4"), "gallery");
  assert.equal(cardSaveRoute("android", 30), "gallery", "Android 11 writes through MediaStore without a permission");
  assert.equal(cardSaveRoute("android", 35), "gallery");
  assert.equal(cardSaveRoute("android", 29), "folder", "Android 10 would need the blocked WRITE_EXTERNAL_STORAGE");
  assert.equal(cardSaveRoute("android", 24), "folder");
  assert.equal(cardSaveRoute("android", "x"), "folder", "an unknown version keeps the folder picker");
  assert.equal(cardSaveRoute("web", ""), "download");
});

test("a refused photos permission says what to do next", () => {
  const again = cardSaveDenied(true);
  assert.equal(again.settings, false);
  assert.match(again.message, /حفظ الصورة/);
  const blocked = cardSaveDenied(false);
  assert.equal(blocked.settings, true, "a permanent refusal opens the app settings");
  assert.match(blocked.message, /الإعدادات/);
});
