// The exchange evidence form takes a photo with the camera (Evidence.tsx, launchCameraAsync). The camera permission and
// its Arabic wording come from expo-image-picker's own plugin, in one place, and the picker adds nothing else: no
// microphone, no photo-library wording (the gallery picker needs none), and nothing blocks the camera.
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const app = require("../app.json");
const plugins = app.expo.plugins as (string | [string, Record<string, unknown>])[];
const picker = plugins.find((p) => Array.isArray(p) && p[0] === "expo-image-picker") as [string, Record<string, unknown>] | undefined;

test("expo-image-picker is configured with an Arabic camera wording and no microphone or photo-library wording", () => {
  assert.ok(picker, "expo-image-picker is in the app plugins");
  assert.match(String(picker[1].cameraPermission), /[؀-ۿ]/);
  assert.match(String(picker[1].cameraPermission), /التبديل/);
  assert.equal(picker[1].microphonePermission, false);
  assert.equal(picker[1].photosPermission, false);
});

test("the camera wording has one source and the camera itself is never blocked", () => {
  assert.equal(app.expo.ios?.infoPlist?.NSCameraUsageDescription, undefined, "the plugin sets the iPhone wording");
  assert.ok(!app.expo.android.blockedPermissions.includes("android.permission.CAMERA"));
  assert.ok(app.expo.android.blockedPermissions.includes("android.permission.RECORD_AUDIO"));
});
