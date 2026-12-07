const assert = require('node:assert/strict');
const { test } = require('node:test');

const template = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /></head><body></body></html>';

test('the marketer page lets Android Chrome resize the layout for the on-screen keyboard and keeps zoom available', () => {
  const { finishPage } = require('../scripts/build-marketer-web.cjs');
  const page = finishPage(template, 'abc');
  const viewport = page.match(/<meta name="viewport" content="([^"]+)">/)[1];
  assert.match(viewport, /interactive-widget=resizes-content/);
  assert.match(viewport, /viewport-fit=cover/);
  // Accessibility zoom stays: the 16 px fields avoid Safari's focus zoom instead.
  assert.doesNotMatch(viewport, /maximum-scale|user-scalable/);
});
