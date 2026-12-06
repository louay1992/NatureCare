const test = require('node:test');
const assert = require('node:assert/strict');

// The console (console-ambience-core.js) and the marketer app (apps/marketer/src/live/plus/ambience/catalog.ts) keep
// the same fifteen scenes and default texts, and the app's handover rule matches the shared art (packages/naturecare-ui).
test('the console and the marketer app show the same seasonal texts', async () => {
  const consoleCore = await import('../console-ambience-core.js');
  const app = await import('../apps/marketer/src/live/plus/ambience/catalog.ts');
  const fields = ['id', 'kind', 'name', 'title', 'untitled', 'greeting', 'ungreeted', 'subtitle', 'share', 'dedication', 'story', 'replay'];
  const pick = (scene) => Object.fromEntries(fields.filter((key) => scene[key] !== undefined).map((key) => [key, scene[key]]));
  assert.deepEqual(app.SCENES.map(pick), consoleCore.SCENES.map(pick));
  for (const scene of consoleCore.SCENES) {
    for (const member of [{ firstName: 'سارة', years: 1 }, { firstName: '', years: 2 }, { firstName: null, years: 12 }]) {
      for (const config of [{}, { title: 'تهنئة يا {الاسم}', greeting: 'نص {الاسم}', subtitle: 'سطر' }]) {
        assert.deepEqual(app.sceneTexts(scene.id, config, member), consoleCore.sceneTexts(scene.id, config, member), `${scene.id} ${JSON.stringify(member)} ${JSON.stringify(config)}`);
      }
    }
  }
  for (let years = 1; years <= 25; years++) assert.equal(app.yearsPhrase(years), consoleCore.yearsPhrase(years));
});
