// The app's UI sounds (owner's request of 9 December 2026, from preview/marketer-sounds.html): every sound the kit names
// is rendered in both personalities, the user's level decides which tier plays, a sound never repeats faster than its gap,
// and a variant is picked by index (swipe ticks, wizard steps, OTP digits) or by strength (throw speed, impacts).
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
  createSoundGate, intensitySounds, pickRendered, soundAllowed, soundGap, soundIds, soundTiers, type SoundId,
} from "../../../packages/naturecare-ui/src/sound.ts";

const app = path.resolve(import.meta.dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(app, "assets/sounds/manifest.json"), "utf8")) as {
  styles: string[]; sounds: Record<string, { params: number[]; files: Record<string, { file: string; seconds: number; body: number; peak: number }[]> }>;
};

test("every kit sound is rendered in both personalities and nothing else is", () => {
  assert.deepEqual(manifest.styles, ["zumurrud", "dhahab"]);
  assert.deepEqual([...Object.keys(manifest.sounds)].sort(), [...soundIds].sort());
  for (const id of soundIds) for (const style of manifest.styles) {
    const files = manifest.sounds[id].files[style];
    assert.equal(files.length, manifest.sounds[id].params.length, `${style}/${id}`);
    for (const f of files) {
      assert.ok(fs.statSync(path.join(app, "assets/sounds", f.file)).size > 1000, f.file);
      assert.ok(f.peak > .03 && f.peak < .95, `${f.file} peak ${f.peak}: audible and never clipped`);
    }
  }
});

test("the generated asset map requires exactly the rendered files", () => {
  const map = fs.readFileSync(path.join(app, "src/sound/soundAssets.ts"), "utf8");
  const required = [...map.matchAll(/require\("\.\.\/\.\.\/assets\/sounds\/([^"]+)"\)/g)].map((m) => m[1]).sort();
  const rendered = Object.values(manifest.sounds).flatMap((s) => Object.values(s.files).flat().map((f) => f.file)).sort();
  assert.deepEqual(required, rendered);
});

test("touch sounds stay short and celebrations stay bounded", () => {
  // The audible body (until 20 dB under the peak), not the room's soft tail after it.
  for (const id of soundIds) for (const f of manifest.sounds[id].files.zumurrud.concat(manifest.sounds[id].files.dhahab)) {
    const limit = soundTiers[id] === "touch" ? .6 : 2.4;
    assert.ok(f.body <= limit, `${f.file} sounds for ${f.body}s (limit ${limit}s)`);
    assert.ok(f.seconds <= 3.2, `${f.file} file lasts ${f.seconds}s`);
  }
});

test("the level decides which tier plays", () => {
  for (const id of soundIds) {
    assert.equal(soundAllowed("off", id), false);
    assert.equal(soundAllowed("full", id), true);
    assert.equal(soundAllowed("moments", id), soundTiers[id] === "moment");
  }
  // The owner's named moments always count as moments; light touches only play at the full level.
  for (const id of ["send", "delivered", "commission", "goal", "rank", "bell_new", "inv_required", "inv_rejected", "toss_hit", "toss_fall"] as SoundId[]) assert.equal(soundTiers[id], "moment", id);
  for (const id of ["tap", "tab", "swipe_photo", "swipe_card", "step_next", "step_back", "toggle_on", "otp_digit"] as SoundId[]) assert.equal(soundTiers[id], "touch", id);
});

test("a sound never repeats faster than its gap, and different sounds do not block each other", () => {
  const gate = createSoundGate();
  assert.equal(gate.pass("toss_hit", 1000), true);
  assert.equal(gate.pass("toss_hit", 1000 + soundGap("toss_hit") - 1), false);
  assert.equal(gate.pass("toss_word", 1001), true);
  assert.equal(gate.pass("toss_hit", 1000 + soundGap("toss_hit")), true);
  assert.equal(soundGap("toss_hit"), 110);
  assert.ok(soundGap("tap") >= 60 && soundGap("tap") <= 100);
  assert.equal(gate.pass("tap", 5000), true);
  assert.equal(gate.pass("tap", 5040), false);
});

test("a variant is picked by index or by strength", () => {
  const steps = [0, 1, 2, 3].map((param) => ({ param }));
  assert.deepEqual(pickRendered(steps, "step_next", { index: 2 }), { file: steps[2], volume: 1 });
  assert.deepEqual(pickRendered(steps, "step_next", { index: 6 }), { file: steps[2], volume: 1 });
  assert.deepEqual(pickRendered(steps, "step_next"), { file: steps[0], volume: 1 });
  assert.equal(pickRendered([], "tap"), undefined);

  const hits = [.2, .55, 1].map((param) => ({ param }));
  assert.ok(intensitySounds.has("toss_hit") && intensitySounds.has("toss_word") && intensitySounds.has("toss_throw"));
  const strong = pickRendered(hits, "toss_hit", { intensity: 1 })!;
  assert.equal(strong.file, hits[2]); assert.equal(strong.volume, 1);
  const middle = pickRendered(hits, "toss_hit", { intensity: .4 })!;
  assert.equal(middle.file, hits[1]); assert.ok(Math.abs(middle.volume - .4 / .55) < 1e-9);
  const faint = pickRendered(hits, "toss_hit", { intensity: .02 })!;
  assert.equal(faint.file, hits[0]); assert.equal(faint.volume, .25, "the faintest hit is still heard");
  assert.equal(pickRendered(hits, "toss_hit")!.file, hits[1], "no strength given plays a middle hit");
});

test("the sound preferences default to every sound in «زمرّد» and read only known values", async () => {
  const { readStorefrontOptions } = await import("../src/live/storefront/preferences.ts");
  const { storefrontFields } = await import("../src/live/storefront/draftFields.ts");
  const { changedKnobs } = await import("../src/design/icons/account-states.ts");
  assert.equal(readStorefrontOptions().sound, "full");
  assert.equal(readStorefrontOptions().soundStyle, "zumurrud");
  assert.equal(readStorefrontOptions({ sound: "off", soundStyle: "dhahab" }).sound, "off");
  assert.equal(readStorefrontOptions({ sound: "moments" }).sound, "moments");
  assert.equal(readStorefrontOptions({ soundStyle: "dhahab" }).soundStyle, "dhahab");
  assert.equal(readStorefrontOptions({ sound: "loud" as never, soundStyle: "x" as never }).sound, "full");
  assert.equal(readStorefrontOptions({ soundStyle: "x" as never }).soundStyle, "zumurrud");
  const fields = storefrontFields([]);
  const sound = fields.find((f) => f.key === "sound")!, style = fields.find((f) => f.key === "soundStyle")!;
  assert.equal(sound.show!(readStorefrontOptions({ sound: "moments" })), "اللحظات المهمة");
  assert.equal(style.show!(readStorefrontOptions({ soundStyle: "dhahab" })), "ذهب · حماسي");
  assert.deepEqual(changedKnobs({ sound: "full" }, { sound: "off" }), [1]);
  assert.deepEqual(changedKnobs({ soundStyle: "zumurrud" }, { soundStyle: "dhahab" }), [1]);
});

test("an order's status change plays its new status, the most important first, and never on the first copy", async () => {
  const { orderStatusSound, statusSnapshot } = await import("../src/sound/orderStatusSound.ts");
  const first = statusSnapshot([{ id: "a", status: "new" }, { id: "b", status: "assigned" }]);
  assert.equal(orderStatusSound(undefined, first), null);
  assert.equal(orderStatusSound(first, first), null);
  assert.equal(orderStatusSound(first, statusSnapshot([{ id: "a", status: "new" }, { id: "b", status: "assigned" }, { id: "c", status: "new" }])), null);
  assert.equal(orderStatusSound(first, statusSnapshot([{ id: "a", status: "assigned" }, { id: "b", status: "assigned" }])), "st_assigned");
  assert.equal(orderStatusSound(first, statusSnapshot([{ id: "a", status: "in_delivery" }, { id: "b", status: "delivered" }])), "delivered");
  assert.equal(orderStatusSound(first, statusSnapshot([{ id: "a", status: "cancelled" }, { id: "b", status: "no_answer" }])), "st_no_answer");
  assert.equal(orderStatusSound(first, statusSnapshot([{ id: "a", status: "mystery" }])), null);
  for (const [status, id] of Object.entries({ new: "st_new", assigned: "st_assigned", in_delivery: "st_in_delivery", no_answer: "st_no_answer", other: "st_other", delivered: "delivered", cancelled: "st_cancelled", returned: "st_returned", closed: "st_closed" }))
    assert.equal(orderStatusSound(statusSnapshot([{ id: "x", status: "?" }]), statusSnapshot([{ id: "x", status }])), id);
});

test("the unread hint agrees with its number", async () => {
  const source = fs.readFileSync(path.join(app, "src/live/storefront/NotificationBell.tsx"), "utf8");
  for (const text of ["لديكِ إشعار غير مقروء", "لديكِ إشعاران غير مقروءين", "إشعارات غير مقروءة", "إشعاراً غير مقروء"]) assert.ok(source.includes(text), text);
});
