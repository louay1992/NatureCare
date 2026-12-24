const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');

const page = () => ({
  headline:'فرصة جديدة',welcome:'مرحبًا',closing:'فرص',tail:'ومبيعات',cta:'الوصول إلى التطبيق',
  features:[],hidden:[],founder:{id:'',title:'',text:''},stories:[],screens:{},
  promo:{enabled:true,start:'2026-12-19T09:00',end:'2026-12-20T09:00',title:'العرض',text:'',action:'tools'},
  season:{enabled:false,name:''},distribution:{marketer:{paused:false},supervisor:{paused:false}},
});

test('the downloads console keeps the new page out of grantable staff routes and ships its modules', async () => {
  const {SECTION_ROUTES, ROUTES}=await import('../console-model.js');
  const {organize}=await import('../console-presentation.js');
  assert.ok(!SECTION_ROUTES.some(([key])=>key==='downloads'));
  const items=organize([...ROUTES,['downloads','إدارة صفحة تحميل التطبيقات','download-simple','النظام']]);
  assert.ok(items.find(([name])=>name==='النظام')[1].some(([key])=>key==='downloads'));
  const read=f=>readFileSync(join(__dirname,'..',f),'utf8');
  const output=read('scripts/build-web.cjs');
  for(const filename of ['console-downloads.js','console-downloads-media.js','console-downloads-feed.js','console-downloads.css','console-downloads-media.css'])
    assert.ok(output.includes("'"+filename+"'"),filename);
  assert.ok(read('console-app.js').includes("state.route==='downloads'&&canRead('downloads')"));
});

test('download page validation points to the right tab, schedule, audience, text or consent', async () => {
  const {downloadProblem}=await import('../console-downloads.js');
  const d=page();
  assert.equal(downloadProblem(d),null);
  assert.equal(downloadProblem({...d,cta:'  '})[1],'cta');
  assert.equal(downloadProblem({...d,headline:'<em>العرض</em>'})[1],'headline');
  assert.equal(downloadProblem({...d,features:['https://example.test']})[1],'features.0');
  assert.equal(downloadProblem({...d,hidden:['tools']})[1],'promo.action');
  assert.equal(downloadProblem({...d,promo:{...d.promo,end:d.promo.start}})[1],'promo.end');
  assert.equal(downloadProblem({...d,stories:[{title:'المعرض',id:'a',consent:false}]})[0],'media');
  assert.equal(downloadProblem({...d,distribution:{supervisor:{paused:true,reason:''}}})[1],'distribution.supervisor.reason');
});

test('downloads statistics filter by Damascus day over month boundaries, separating starts from access', async () => {
  const {downloadStats}=await import('../console-downloads.js');
  const rows=[
    {day:'2026-12-25',event:'visit',device:'android',count:90},
    {day:'2026-12-26',event:'visit',device:'android',count:'18'},
    {day:'2027-01-01',event:'visit',device:'web',count:2},
    {day:'2027-01-01',event:'access',device:'android',count:11},
    {day:'2027-01-01',event:'download',role:'supervisor',device:'android',count:1},
    {day:'2027-01-01',event:'download',role:'marketer',device:'android',count:4},
    {day:'2027-01-02',event:'visit',device:'android',count:25}
  ];
  const stats=downloadStats(rows,7,'2027-01-01');
  assert.deepEqual(stats.counts,{visit:20,access:11,download:5});
  assert.deepEqual(stats.devices,{android:18,web:2,ios:0});
  assert.deepEqual(stats.apps,{supervisor:1,marketer:4});
  assert.equal(stats.byDay['2026-12-30'].visit,0);
  assert.equal(downloadStats(rows,1,'2027-01-01').counts.visit,2);
});

test('preview sends one snapshot only to its own ready window and exact public origin', async t => {
  const {startDownloadPreview}=await import('../console-downloads.js');
  const listener=new EventTarget();
  const sent=[];
  const popup={postMessage:(data,target)=>sent.push({data,target})};
  const site='https://downloads.nature-care.net';
  listener.open=url=>{assert.equal(new URL(url).origin,site);return popup;};
  global.window=listener;global.location={origin:'https://dashboard.nature-care.net'};

  const d=page();
  const stop=startDownloadPreview(d,err=>assert.equal(err,''));
  t.after(()=>{stop();delete global.window;delete global.location;});
  const ready=(origin,source)=>listener.dispatchEvent(Object.assign(new Event('message'),{
    origin,source,data:{type:'nc-download-ready'}
  }));
  d.headline='تحرير لاحق';
  ready('https://untrusted.test',popup);
  ready(site,{});
  assert.equal(sent.length,0);
  ready(site,popup);ready(site,popup);
  assert.deepEqual(sent,[{data:{type:'nc-download-preview',content:page(),assets:{}},target:site}]);
});

test('the challenges eye is off in old drafts, keeping section order and other hidden items', async () => {
  const {downloadContent,downloadProblem}=await import('../console-downloads.js');
  const sections=['tools','order','help','bloom','apps','growth','voices'];
  const old={sections,hidden:['order'],headline:'عنوان محفوظ'};
  const d=downloadContent(old);
  assert.deepEqual(d.sections,['journeys',...sections]);
  assert.deepEqual(d.hidden,['order','journeys']);
  assert.deepEqual(downloadContent({}).hidden,['journeys']);
  assert.equal(d.headline,old.headline);
  assert.deepEqual(old.hidden,['order']);
  d.promo={...d.promo,enabled:true,action:'journeys',title:'جرّبي'};
  assert.equal(downloadProblem(d)[1],'promo.action');
  d.hidden.pop();
  d.sections.push(d.sections.shift());
  assert.equal(downloadProblem(d),null);
  assert.deepEqual(downloadContent(d),d);
  assert.deepEqual(downloadContent({...d,hidden:['journeys']}).hidden,['journeys']);
});
