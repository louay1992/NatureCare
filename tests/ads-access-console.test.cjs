const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('Facebook access inbox groups company problems and renders a bounded list', () => {
  const source = fs.readFileSync(require.resolve('../console-ad-funding.js'), 'utf8');
  const view = vm.runInNewContext(source.slice(source.indexOf('const TABS'), source.indexOf('function accountCard')) +
    source.slice(source.indexOf('function details('), source.indexOf('function campaignActions')) +
    '\n({queue, pageDetail, summary, selectedRows})', {
    icon: () => '', E: String, N: String, M: String, date: String, matches: () => true, counted: (n, noun) => n + ' ' + noun,
  });
  const pages = Array.from({length: 1000}, (_, i) => ({
    id: String(i), label: 'Page ' + i, platform: 'facebook', status: 'pending', meta_discovered_id: String(10000+i),
    access_state: i < 500 ? 'permissions' : i === 500 ? 'assignment' : 'checking',
  }));
  const data = { pages, settings: {}, campaigns: [], can_operate: true };
  const list = view.queue(data, 'pages', '', '');
  assert.equal((list.match(/data-ads-action="page"/g) || []).length, 40);
  assert.equal((list.match(/data-ads-action="company-pages"/g) || []).length, 1);
  assert.equal(view.selectedRows(data,'pages','','company').length, 500);
  assert.deepEqual([...view.selectedRows(data,'pages','','review')], [pages[500]]);
  assert.match(view.summary(data), /<bdi>2<\/bdi>/);
  for (const p of [pages[0],pages[500],pages[999],{...pages[0], status:'awaiting_meta',access_state:'pending'}]) {
    const detail = view.pageDetail(p, data);
    assert.doesNotMatch(detail, /page_awaiting_meta|page_verify|سجّل إرسال/);
    assert.match(detail, new RegExp(p.meta_discovered_id));
  }
  assert.match(view.pageDetail({...pages[0],meta_discovered_id:null,access_state:null},data), /page_awaiting_meta/);
});
