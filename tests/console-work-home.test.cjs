const test = require('node:test');
const assert = require('node:assert/strict');

test('home preserves unknown amounts and distinguishes a zero result from missing costs', async () => {
  const {revenueStrip} = await import('../console-daily-home.js');
  const sums = {qty:20,revenue:1200,profit:0,missing:0};
  const strip = (patch, currency = 'ل.س') => revenueStrip({totals:{...sums,...patch},currency});
  assert.equal(strip({revenue:null}), '');
  assert.equal(strip({qty:' '}), '');
  assert.match(strip({}), /<bdi>0 ل\.س<\/bdi>/);
  assert.match(strip({profit:null}), /بيانات ناقصة/);
  assert.match(strip({missing:1}), /بيانات ناقصة/);
  assert.match(strip({profit:-333}), /<bdi>\u2066-333\u2069 ل\.س<\/bdi>/);
  assert.doesNotMatch(strip({},'<img>'), /<img>/);
});

test('home uses authorized shortcuts and the most recent five escaped audit events', async () => {
  const {blankData} = await import('../console-model.js');
  const {homePage} = await import('../console-home.js');
  const data = blankData();
  data.audit = Array.from({length:6},(_,i)=>({entity_kind:'products',entity_name:'<img>'+i,action:'UPDATE'}));
  const s = {data,loaded:true,trends:{},routes:[['home'],['followups']]};
  const limited = homePage(s);
  assert.doesNotMatch(limited, /work-activity|فحص المخزون|طلبات القرار/);
  assert.match(limited,/followups:postponed/);
  const html = homePage({...s,routes:undefined});
  assert.match(html,/data-work-mode="operations"/);
  assert.match(html,/data-work-mode="management"/);
  assert.match(html,/data-work-graphs/);
  assert.match(html,/&lt;img&gt;4/);
  assert.doesNotMatch(html,/<img>|&lt;img&gt;5/);
});

test('within one urgent priority the longest waiting item comes first', async () => {
  const {blankData} = await import('../console-model.js');
  const {homePage} = await import('../console-home.js');
  const html = homePage({data:blankData(),loaded:true,trends:{},attention:{items:[
    {id:'stale',count:4,tone:'red',oldest:'2026-12-10'},
    {id:'waiting',count:3,tone:'red',oldest:'2026-11-08'}
  ]}});
  assert.ok(html.indexOf('3 طلبات بلا كابتن') >= 0);
  assert.ok(html.indexOf('3 طلبات بلا كابتن') < html.indexOf('4 طلبات متأخرة'));
});

test('a long list of names on the home page is three names and how many others', async () => {
  const {blankData} = await import('../console-model.js');
  const {homePage} = await import('../console-home.js');
  const names = n => Array.from({length:n},(_,i)=>'منتج '+(i+1)).join('، ');
  const text = (count, list = names(count)) => homePage({data:blankData(),loaded:true,trends:{},attention:{items:[{id:'low_stock',tone:'red',count,names:list}]}})
    .match(/data-attention-key="attention-open:low_stock"(?:(?!<\/article>)[\s\S])*?<p>([^<]*)<\/p>/)?.[1];
  assert.equal(text(60),'منتج 1، منتج 2، منتج 3 و57 غيرها');
  assert.equal(text(3),'منتج 1، منتج 2، منتج 3');
  assert.equal(text(4),'منتج 1، منتج 2، منتج 3، منتج 4','one more name is shorter than counting it');
  assert.equal(text(9,'<b>، ب'),'&lt;b&gt;، ب و7 غيرها','the count is the server\'s, and names stay escaped');
  assert.equal(text(2,null),undefined,'no names, no line');
});
