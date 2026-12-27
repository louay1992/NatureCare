// «الأجواء الموسمية» in the console (console-ambience.js, console-ambience-art.js) against a synthetic server (no
// production, no network). Run after `npm run build`. Screenshots go to AMBIENCE_SHOTS (default: the system temp folder).
const fs = require('node:fs/promises'), path = require('node:path'), http = require('node:http'), os = require('node:os');
const { chromium } = require('playwright'), assert = require('node:assert/strict');

const NOW = '2026-12-06T12:00:00Z'; // 15:00 in Damascus
const shots = process.env.AMBIENCE_SHOTS || path.join(os.tmpdir(), 'ambience-console');
const fixture = `
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];window.conflict=false;window.canEdit=true;
const answer=data=>Promise.resolve({data,error:null});
const failure=(code,message)=>Promise.resolve({data:null,error:{code,message}});
const at='2026-12-01T09:00:00Z',by='owner@example.test';
const scene=(id,kind,rank,extra={})=>({scene:id,kind,rank,enabled:false,config:{},draft:null,manual_since:null,manual_until:null,version:3,updated_at:at,updated_by:by,...extra});
window.ambience={
 settings:{paused:false,founded_on:'2019-04-10',version:5,updated_at:at,updated_by:by},
 scenes:[
  scene('snow','weather',10,{enabled:true,config:{intensity:2,windows:[]}}),
  scene('rain','weather',20,{config:{intensity:3,windows:[]}}),
  scene('eid_fitr','occasion',10,{enabled:true,config:{windows:[{start:'2027-03-09T00:00',end:'2027-03-12T00:00',yearly:false}]}}),
  scene('eid_adha','occasion',20),
  scene('liberation_day','occasion',30,{enabled:true,config:{windows:[{start:'2025-12-08T00:00',end:'2025-12-09T00:00',yearly:true,label:'عيد التحرير'}]}}),
  scene('ramadan','occasion',40,{draft:{title:'رمضان كريم يا {الاسم}',windows:[{start:'2027-02-08T00:00',end:'2027-03-09T00:00',yearly:false}]}}),
  scene('mawlid','occasion',50),
  scene('christmas','occasion',60,{enabled:true,config:{windows:[{start:'2025-12-24T18:00',end:'2025-12-26T00:00',yearly:true}]}}),
  scene('easter','occasion',70),
  scene('hijri_new_year','occasion',80),
  scene('new_year','occasion',90),
  scene('mothers_day','occasion',100),
  scene('founding','occasion',110),
  scene('spring','occasion',120),
  scene('membership','membership',0,{enabled:true,config:{days:3}}),
 ],
 audit:[{id:1,at:'2026-12-01T09:00:00Z',actor:by,action:'setup',scene:null,before:{},after:{}}],
};
const state=()=>({...JSON.parse(JSON.stringify(window.ambience)),can_edit:window.canEdit,now:new Date().toISOString()});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:()=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err),upsert:async()=>({error:null})};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:p=>({data:{publicUrl:'https://assets.example/'+p}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args===undefined?null:JSON.parse(JSON.stringify(args))]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer({products:[],collections:[],tags:[]});
  if(name==='admin_ambience')return answer(state());
  const log=(action,scene,after={})=>window.ambience.audit.unshift({id:window.ambience.audit.length+1,at:new Date().toISOString(),actor:'qa@example.test',action,scene,before:{},after});
  if(name==='admin_ambience_save'){
   const s=window.ambience.scenes.find(x=>x.scene===args.p_scene);
   if(window.conflict||args.p_version!==s.version)return failure('PT409','تغيّر هذا المشهد من جهاز آخر. حدّثي الصفحة ثم أعيدي المحاولة');
   if(args.p_action==='draft')s.draft=args.p_config;
   if(args.p_action==='discard')s.draft=null;
   if(args.p_action==='schedule'){s.config=args.p_config;s.draft=null;s.enabled=true;}
   if(args.p_action==='activate'){s.config=args.p_config;s.draft=null;s.manual_since=new Date().toISOString();s.manual_until=args.p_until;}
   if(args.p_action==='stop'){s.enabled=false;s.manual_since=null;s.manual_until=null;}
   s.version++;s.updated_at=new Date().toISOString();log(args.p_action,args.p_scene,{manual_until:s.manual_until});
   return answer({scene:s});
  }
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

(async () => {
  await fs.mkdir(shots, { recursive: true });
  const root = path.resolve('dist');
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.join(root, pathname === '/console' ? '/console.html' : pathname);
    try {
      const bytes = await fs.readFile(file);
      res.setHeader('content-type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml'
        : file.endsWith('.json') ? 'application/json' : file.endsWith('.ttf') ? 'font/ttf' : 'text/html; charset=utf-8');
      res.end(bytes);
    } catch { res.statusCode = 404; res.end('not found'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  const errors = [];
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || process.env.BROWSER_BINARY || undefined, headless: true });
    async function session({ width, height, mobile = false, reduced = false }) {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile,
        reducedMotion: reduced ? 'reduce' : 'no-preference', locale: 'ar' });
      await context.route('**/*', (r) => r.request().url().endsWith('/vendor/supabase.js') ? r.fulfill({ contentType: 'application/javascript', body: fixture })
        : r.request().url().startsWith(origin) ? r.continue() : r.abort());
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(`${width}px: ${e.message}`));
      await page.clock.setFixedTime(new Date(NOW));
      await page.goto(origin + '/console#catalogue');
      await page.locator('[data-popover="cat-apps"] > summary').waitFor();
      return { context, page };
    }
    const shot = (page, name) => page.screenshot({ path: path.join(shots, name + '.png') });
    const studio = (page) => page.locator('#sheet .amb-studio');
    async function openStudio(page) {
      await page.locator('[data-popover="cat-apps"] > summary').click();
      await page.getByRole('button', { name: 'الأجواء الموسمية' }).click();
      await studio(page).locator('.amb-scene').first().waitFor({ timeout: 8000 });
    }
    const lastCall = (page, name) => page.evaluate((n) => window.calls.filter((c) => c[0] === n).pop()?.[1], name);
    const scene = (page, id) => studio(page).locator(`.amb-scene[data-scene="${id}"]`);
    const card = (page) => studio(page).locator('.amb-detail .amb-card');
    const running = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.amb-detail .amb-card') && a.playState === 'running').length);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    // 1) Desktop: the entry in «واجهة التطبيقات», the fifteen scenes and what shows now.
    {
      const { context, page } = await session({ width: 1440, height: 900 });
      await openStudio(page);
      const s = studio(page);
      assert.equal(await s.locator('.amb-scene').count(), 15, 'two weathers, twelve occasions and the membership anniversary');
      const now = s.locator('.amb-now');
      await now.getByText('ما يظهر الآن').waitFor();
      assert.match(await now.locator('h3').textContent(), /الثلج المتساقط/, 'the snow shows now (weather, always on)');
      await shot(page, 'desktop-1440-library');

      // A draft stays in the console; activating for six hours sends the scene's version and the end in UTC.
      await scene(page, 'christmas').click();
      await s.locator('.amb-detail[data-scene="christmas"]').waitFor();
      const title = s.locator('[data-amb-field="title"]');
      await title.fill('ميلاد مجيد يا {الاسم}');
      assert.equal(await card(page).locator('.amb-tag b').textContent(), 'ميلاد مجيد يا سارة');
      await s.locator('.amb-actions [data-amb="draft"]').click();
      await s.locator('.amb-result.ok').waitFor();
      assert.deepEqual(await lastCall(page, 'admin_ambience_save'), {
        p_scene: 'christmas', p_action: 'draft', p_version: 3,
        p_config: { title: 'ميلاد مجيد يا {الاسم}', windows: [{ start: '2025-12-24T18:00', end: '2025-12-26T00:00', yearly: true }] },
      });
      assert.match(await s.locator('.amb-result.ok').textContent(), /حُفظت المسودة/);
      await s.locator('.amb-actions [data-amb="activate"]').click();
      await s.locator('.amb-activate').getByText('6 ساعات').click();
      assert.match(await s.locator('.amb-activate-end').textContent(), /ينتهي/);
      await shot(page, 'desktop-1440-activate');
      await s.locator('[data-amb="activate-confirm"]').click();
      await s.locator('.amb-result.ok').filter({ hasText: 'فُعّل' }).waitFor();
      assert.deepEqual(await lastCall(page, 'admin_ambience_save'), {
        p_scene: 'christmas', p_action: 'activate', p_version: 4, p_until: '2026-12-06T18:00:00.000Z',
        p_config: { title: 'ميلاد مجيد يا {الاسم}', windows: [{ start: '2025-12-24T18:00', end: '2025-12-26T00:00', yearly: true }] },
      });
      assert.match(await s.locator('.amb-now h3').textContent(), /عيد الميلاد المجيد/);
      assert.match(await scene(page, 'christmas').textContent(), /يظهر الآن/);
      assert.match(await s.locator('.amb-explain').textContent(), /تفعيل يدوي محدد المدة/);
      await shot(page, 'desktop-1440-activated');

      // Changed on another device: the server's exact words and a way to reload.
      await page.evaluate(() => { window.conflict = true; });
      await s.locator('.amb-actions [data-amb="schedule"]').click();
      const problem = s.locator('.amb-result.error');
      await problem.waitFor({ timeout: 5000 });
      assert.equal((await problem.locator('p').textContent()).trim(), 'تغيّر هذا المشهد من جهاز آخر. حدّثي الصفحة ثم أعيدي المحاولة');
      await problem.getByRole('button', { name: 'تحديث البيانات' }).waitFor();
      await shot(page, 'desktop-1440-conflict');
      await page.evaluate(() => { window.conflict = false; });
      await problem.getByRole('button', { name: 'تحديث البيانات' }).click();
      await s.locator('.amb-result.ok').filter({ hasText: 'حُدّثت البيانات' }).waitFor();
      await context.close();
    }

    // 2) Read only: the preview and the simulation stay, saving goes.
    {
      const { context, page } = await session({ width: 1440, height: 900 });
      await page.evaluate(() => { window.canEdit = false; });
      await openStudio(page);
      const s = studio(page);
      await s.locator('.amb-detail').waitFor();
      await s.getByText('تحتاج صلاحية تعديل المنتجات والأصناف').first().waitFor();
      for (const action of ['draft', 'schedule', 'activate', 'stop', 'discard']) assert.equal(await s.locator(`.amb-actions [data-amb="${action}"]`).count(), 0, action);
      assert.ok(await s.locator('[data-amb="pause"]').isDisabled());
      assert.ok(await s.locator('.amb-actions [data-amb="preview"]').isVisible());
      await wait(400);
      await shot(page, 'desktop-1440-readonly');
      await context.close();
    }

    // 3) Phones: the library first, the scene full screen with its actions at the bottom, back to the same place.
    for (const [width, height] of [[320, 640], [390, 844]]) {
      const { context, page } = await session({ width, height, mobile: true });
      await openStudio(page);
      const s = studio(page);
      assert.equal(await s.locator('.amb-detail').count(), 0, 'the phone starts on the library');
      const overflow = await page.evaluate(() => document.querySelector('#sheet').scrollWidth - document.querySelector('#sheet').clientWidth);
      assert.ok(overflow <= 1, 'no sideways overflow at ' + width);
      await wait(300);
      await shot(page, `phone-${width}-library`);
      const list = s.locator('[data-amb-scroll="library"]');
      await scene(page, 'christmas').scrollIntoViewIfNeeded();
      const top = await list.evaluate((el) => el.scrollTop);
      await scene(page, 'christmas').click();
      await s.locator('.amb-detail[data-scene="christmas"]').waitFor();
      await page.waitForFunction(() => !document.querySelector('.amb-studio').dataset.motion);
      assert.equal(await s.getAttribute('data-view'), 'detail');
      const box = await s.locator('.amb-detail').boundingBox();
      assert.ok(box.width >= width - 1 && box.x <= 1, 'the scene fills the screen');
      const bar = await s.locator('.amb-actions').boundingBox();
      assert.ok(bar.y + bar.height <= height + 1 && bar.y > height * 0.5, 'actions at the bottom');
      const cardBox = await card(page).boundingBox();
      assert.ok(cardBox.x >= 0 && cardBox.x + cardBox.width <= width + 0.5, 'the card fits');
      await wait(2800);
      await shot(page, `phone-${width}-christmas`);
      await s.locator('[data-amb="sim"][data-key="theme"][data-value="night"]').click();
      await wait(200);
      await shot(page, `phone-${width}-christmas-night`);
      await s.locator('[data-amb-scroll="detail"]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await wait(200);
      await shot(page, `phone-${width}-christmas-schedule`);
      await s.locator('[data-amb-field="title"]').focus();
      assert.ok(await s.locator('[data-amb-field="title"]').isVisible() && await s.locator('.amb-actions [data-amb="schedule"]').isVisible());
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('.amb-studio')?.dataset.view === 'library');
      assert.ok(await page.locator('#sheet').evaluate((d) => d.open), 'back returns to the library, not out of the sheet');
      assert.equal(Math.round(await list.evaluate((el) => el.scrollTop)), Math.round(top), 'the library kept its place');
      await page.waitForFunction(() => document.activeElement?.dataset?.scene === 'christmas');
      await scene(page, 'snow').click();
      await s.locator('.amb-detail[data-scene="snow"] [data-amb="intensity"]').first().waitFor();
      await wait(500);
      await shot(page, `phone-${width}-snow`);
      await s.locator('[data-amb="back"]').click();
      await page.waitForFunction(() => document.querySelector('.amb-studio')?.dataset.view === 'library');
      await context.close();
    }

    // 4) The system's reduced motion: the scene shows settled, nothing moves.
    {
      const { context, page } = await session({ width: 390, height: 844, mobile: true, reduced: true });
      await openStudio(page);
      await scene(page, 'christmas').click();
      await studio(page).locator('.amb-detail .amb-card .amb-part').first().waitFor({ state: 'attached' });
      assert.equal(await running(page), 0, 'nothing moves with reduced motion');
      assert.ok(await studio(page).locator('[data-amb-sim="reduced"]').isChecked());
      await context.close();
    }

    assert.equal(errors.length, 0, 'no page errors: ' + errors.join('; '));
    console.log(`Seasonal ambience console passed (screenshots in ${shots}).`);
  } finally {
    await browser?.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
