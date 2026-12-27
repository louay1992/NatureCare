// The console's shared pager (orders and inventory tables; docs/console-pagination.ar.md): a window of page numbers
// that keeps its length, so the buttons never jump under the pointer; the target of «السابق»/«التالي» and of a number;
// the last valid page when the results shrink; and the markup that reads the confirmed page, not the requested one.
const {test} = require('node:test');
const assert = require('node:assert/strict');

test('the window of page numbers keeps one length and shows the far pages behind an ellipsis', async () => {
  const {pageWindow} = await import('../console-pager.js');
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(3, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(pageWindow(1, 12), [1, 2, 3, 4, 5, 'gap', 12]);
  assert.deepEqual(pageWindow(4, 12), [1, 2, 3, 4, 5, 'gap', 12]);
  assert.deepEqual(pageWindow(6, 12), [1, 'gap', 5, 6, 7, 'gap', 12]);
  assert.deepEqual(pageWindow(10, 12), [1, 'gap', 8, 9, 10, 11, 12]);
  assert.deepEqual(pageWindow(12, 12), [1, 'gap', 8, 9, 10, 11, 12]);
  // Narrow screens: the current page alone between the first and the last.
  assert.deepEqual(pageWindow(6, 12, 0), [1, 'gap', 6, 'gap', 12]);
  assert.deepEqual(pageWindow(2, 12, 0), [1, 2, 3, 'gap', 12]);
  assert.deepEqual(pageWindow(5, 5, 0), [1, 2, 3, 4, 5]);
  for (let page = 1; page <= 40; page++) assert.equal(pageWindow(page, 40).length, 7);
});

test('a page button aims at an offset inside the results, and the last valid page follows a shrinking total', async () => {
  const {pageTarget, lastOffset, pageOf} = await import('../console-pager.js');
  assert.equal(pageTarget('next', 0, 25, 128), 25);
  assert.equal(pageTarget('prev', 25, 25, 128), 0);
  assert.equal(pageTarget('prev', 0, 25, 128), null);
  assert.equal(pageTarget('next', 125, 25, 128), null);
  assert.equal(pageTarget('6', 0, 25, 128), 125);
  assert.equal(pageTarget('9', 0, 25, 128), null);
  assert.equal(pageTarget('2', 25, 25, 128), null, 'the page on screen is not fetched again');
  assert.equal(pageTarget('x', 0, 25, 128), null);
  assert.equal(lastOffset(128, 25), 125);
  assert.equal(lastOffset(0, 25), 0);
  assert.equal(lastOffset(50, 25), 25);
  assert.equal(pageOf(125, 25), 6);
});

test('the pager names the confirmed page, marks the requested one as loading, and hides on one page', async () => {
  const {pager} = await import('../console-pager.js');
  const text = html => html.replace(/<[^>]+>/g, '');
  const html = pager({total: 128, offset: 25, size: 25, action: 'orders-page', noun: 'طلب', pending: 4});
  assert.match(text(html), /26–50 من 128 طلب/);
  assert.match(html, /aria-current="page"[^>]*data-value="2"|data-value="2"[^>]*aria-current="page"/);
  assert.match(html, /data-value="4"[^>]*aria-busy="true"|aria-busy="true"[^>]*data-value="4"/);
  assert.match(html, /data-value="prev"/);
  assert.match(html, /السابق/);
  assert.match(html, /التالي/);
  const first = pager({total: 128, offset: 0, size: 25, action: 'orders-page'});
  assert.match(first, /data-value="prev"[^>]*aria-disabled="true"/);
  const last = pager({total: 128, offset: 125, size: 25, action: 'orders-page'});
  assert.match(last, /data-value="next"[^>]*aria-disabled="true"/);
  const one = pager({total: 20, offset: 0, size: 25, action: 'orders-page', noun: 'طلب'});
  assert.match(text(one), /1–20 من 20 طلب/);
  assert.doesNotMatch(one, /data-value="next"/);
  const failed = pager({total: 128, offset: 0, size: 25, action: 'orders-page', error: 'انقطع الاتصال', failed: 3});
  assert.match(failed, /role="alert"/);
  assert.match(text(failed), /تعذّر تحميل الصفحة 3/);
  assert.match(failed, /data-action="orders-page" data-value="3"[^>]*>إعادة المحاولة/);
  const sizes = pager({total: 128, offset: 0, size: 50, action: 'orders-page', sizes: [25, 50, 100]});
  assert.match(sizes, /data-page-size="orders-page"/);
  assert.match(sizes, /<option value="50" selected>50<\/option>/);
});

test('the foot of a list counts its rows the way the sentence asks', async () => {
  const {pager} = await import('../console-pager.js');
  const foot = (total, noun) => pager({total, offset: 0, size: 50, action: 'orders-page', noun}).match(/class="pager-range">(.*?)<\/p>/)[1].replace(/<[^>]+>/g, '');
  assert.equal(foot(83, 'طلب'), '1–50 من 83 طلبًا');
  assert.equal(foot(6, 'طلب'), '1–6 من 6 طلبات');
  assert.equal(foot(3, 'مناقلة'), '1–3 من 3 مناقلات');
  // One and two say the whole of it: «1–1 من 1 فاتورة» counted the same row three times.
  assert.equal(foot(2, 'منتج'), 'منتجان');
  assert.equal(foot(1, 'فاتورة'), 'فاتورة واحدة');
  assert.equal(foot(0, 'طلب'), 'لا طلبات');
  assert.equal(foot(128), '1–50 من 128');
});
