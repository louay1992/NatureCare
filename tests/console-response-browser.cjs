// The console answers a press at once (findings 53, 56 and 59): a section lights up before its page is built, the last of two
// presses wins, a list reads its own size only once the browser has laid it out, and a window that leaves does not hold a press.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE}=require('./console-live-harness.cjs');

/** Every frame from now on: the section that is lit, and the one whose page is on screen. */
const watch=(page,bar)=>page.evaluate(bar=>{
 window.frames=[];const seen=()=>({lit:[...document.querySelectorAll(bar+' :is(.nav-item.selected,.tab-item.current,.tab-item[aria-current=page])')].map(a=>a.hash?.slice(1)||'more').join(),page:document.getElementById('main').dataset.route});
 const look=()=>{const c=new MessageChannel;c.port1.onmessage=()=>window.frames.push(seen());c.port2.postMessage(0);window.looking=requestAnimationFrame(look);};look();},bar);
const frames=async page=>{await page.waitForTimeout(400);return page.evaluate(()=>{cancelAnimationFrame(window.looking);return window.frames.filter((f,i,all)=>!i||f.lit!==all[i-1].lit||f.page!==all[i-1].page).map(f=>f.lit+' over '+f.page);});};

describe('the console answers a press at once',{concurrency:2},()=>{
for(const [name,size,bar] of [['phone',PHONE,'.tabbar'],['desk',DESK,'.sidebar']]){
 test('a section lights up while the page before it is still there: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await watch(page,bar);await page.locator(`${bar} a[href$="#orders"]`).click();
  assert.deepEqual(await frames(page),['home over home','orders over home','orders over orders']);
 });
 test('the second of two quick presses wins, and the first is never built: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(()=>{window.calls.length=0;});await watch(page,bar);
  await page.evaluate(bar=>{for(const to of ['orders','finance'])document.querySelector(`${bar} a[href$="#${to}"]`).click();},bar);
  assert.deepEqual(await frames(page),['home over home','finance over home','finance over finance']);
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c[0]==='admin_order_directory')),false,'the orders were not read');
  assert.equal(await page.evaluate(()=>location.hash),'#finance');
  await page.goBack();await page.waitForFunction(()=>document.getElementById('main').dataset.route==='home');
 });
 test('a second press on the section she is in keeps it: '+name,async t=>{
  const page=await open(t,'home',{size});await page.locator('#page .today-kpi').first().waitFor();
  await page.evaluate(bar=>{for(const to of ['orders','home'])document.querySelector(`${bar} a[href$="#${to}"]`).click();},bar);
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(()=>[location.hash,document.getElementById('main').dataset.route,document.querySelectorAll('.nav-item.selected').length,document.querySelector('.nav-item.selected').hash]),['#home','home',1,'#home']);
 });
}
});
