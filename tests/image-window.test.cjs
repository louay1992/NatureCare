// The console builds its cards from HTML strings, without a React renderer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('off-screen console photos opt into both native lazy loading and asynchronous decode', () => {
  for (const file of ['console-availability.js', 'console-peer-transfers.js', 'console-peer-reports.js',
      'console-plus-draw.js', 'console-views.js', 'console-launch.js', 'console-catalogue.js',
      'apps/marketer/src/live/plus/unified/drawDocument.js']) {
    const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
    const images = source.match(/<img\b[^>]+>/g) ?? [];
    assert.ok(images.length > 0, file);
    for (const image of images) {
      assert.match(image, /loading="lazy"/, file);
      assert.match(image, /decoding="async"/, file);
    }
  }
});
