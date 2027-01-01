import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { compile } from 'tailwindcss';

const bundle = await build({
  entryPoints: ['smoke.tsx'], platform: 'browser', bundle: true,
  write: false, metafile: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
});
const inputs = Object.keys(bundle.metafile.inputs);
for (const name of ['@dnd-kit/react', '@number-flow/react', 'motion', 'liquid-glass-react', 'bezier-easing']) {
  assert(inputs.some(file => file.startsWith('node_modules/' + name + '/')), name);
}
const sources = inputs.filter(file => file.startsWith('.components/'));
for (const name of ['affectui', 'magicui', 'react-bits', 'animate-ui']) {
  assert(sources.some(file => file.startsWith('.components/' + name + '/')), name);
}
const css = await compile(await readFile('styles.css', 'utf8'), {
  async loadStylesheet(id) {
    assert.equal(id, 'tailwindcss');
    const path = 'node_modules/tailwindcss/index.css';
    return { path, base: process.cwd(), content: await readFile(path, 'utf8') };
  }
});
const classes = (await Promise.all(sources.map(file => readFile(file, 'utf8'))))
  .flatMap(text => text.split(/[\s"'`]+/));
const style = css.build(classes);
assert(style.includes('.size-40') && style.includes('.rounded-full'));
console.log('Bundled all nine libraries and compiled the fixture styles in memory.');

if (process.argv.includes('--browser')) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const page = await browser.newPage({ viewport: { width: 390, height: 807 }, reducedMotion });
      const errors = [];
      page.setDefaultTimeout(5000);
      page.on('pageerror', e => errors.push(e.message));
      await page.route(/^https?:/, route => {
        errors.push('Unexpected request: ' + route.request().url());
        return route.abort();
      });
      await page.setContent('<html lang="ar" dir="rtl"><div id="root"></div></html>');
      await page.addStyleTag({ content: style });
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      assert.deepEqual(errors, []);
      await page.waitForSelector('#sample[data-reduced="' + (reducedMotion === 'reduce') + '"]');
      await page.waitForSelector('#glass');
      await page.waitForSelector('[data-current-value="9"]');
      const counter = page.locator('#counter');
      const expected = n => page.evaluate(value => new Intl.NumberFormat('ar-SY').format(value), n);
      const spoken = () => counter.evaluate(el => el._internals.ariaLabel);
      assert.equal(await spoken(), await expected(9));
      await page.locator('.spark button').click();
      await page.waitForSelector('[data-current-value="10"]');
      assert.equal(await spoken(), await expected(10));
      const toggle = page.getByRole('switch');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-checked'), 'true');
      const box = await page.locator('#handle').boundingBox();
      await page.mouse.move(box.x + 5, box.y + 5);
      await page.mouse.down();
      await page.mouse.move(box.x - 50, box.y + 20, { steps: 10 });
      await page.waitForSelector('[data-started="true"]');
      await page.mouse.up();
      assert.deepEqual(errors, []);
      await page.close();
      console.log('Offline Chromium / RTL / ' + reducedMotion + ' OK');
    }
  } finally {
    await browser.close();
  }
}
