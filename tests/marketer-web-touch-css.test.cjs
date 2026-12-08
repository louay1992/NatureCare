const assert = require('node:assert/strict');
const { test } = require('node:test');

const template = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body></body></html>';

test('the marketer page stops the browser pull-to-refresh and keeps long presses on controls from selecting their labels', () => {
  const { finishPage } = require('../scripts/build-marketer-web.cjs');
  const style = finishPage(template, 'abc').match(/<style id="naturecare-touch">([^<]+)<\/style>/)[1];
  assert.match(style, /html,body\{[^}]*overscroll-behavior:none/);
  assert.match(style, /img\{[^}]*-webkit-touch-callout:none/);
  assert.match(style, /\[role="button"\]:not\(:has\(input,textarea\)\)/);
  assert.match(style, /user-select:none/);
  // Text fields stay selectable inside any control.
  assert.match(style, /input,textarea\{[^}]*user-select:text/);
});
