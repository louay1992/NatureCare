// The preview's scene gallery for the Plus portal (owner's brief 1.2 §10): every scene has its name, and a scene asked
// for reaches only the portals listening at that moment.
import test from "node:test";
import assert from "node:assert/strict";
import { galleryScenes, onPortalScene, playPortalScene, sceneLabels } from "../src/live/preview/portalScenes.ts";
import { SCENES } from "../../../packages/naturecare-ui/src/portal.ts";

test("the gallery names every scene of the engine, once each", () => {
  assert.deepEqual([...galleryScenes], [...SCENES]);
  assert.deepEqual(Object.keys(sceneLabels).sort(), [...SCENES].sort());
  const names = Object.values(sceneLabels);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.match(name, /^[؀-ۿ ]+$/);
});

test("a scene reaches the listening portal, and nothing after it stops listening", () => {
  const heard: string[] = [];
  playPortalScene("hop.single");
  const stop = onPortalScene((id) => heard.push(id));
  playPortalScene("greet.bow");
  stop();
  playPortalScene("spin.turn");
  assert.deepEqual(heard, ["greet.bow"]);
});
