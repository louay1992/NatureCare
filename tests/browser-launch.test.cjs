const {test}=require('node:test');
const assert=require('node:assert/strict');
const playwright=require('playwright');

// Chromium on Linux writes a download's suggested name in the process locale. Under the C/POSIX locale (a bare
// container with LANG unset) it cannot represent Arabic and names every such file «download», so a browser test that
// asserts an Arabic file name failed locally while CI (LANG=C.UTF-8 on GitHub runners) stayed green. The shared launcher
// pins a UTF-8 locale for the browser process whatever the caller's environment says.

test('the browser process gets a UTF-8 locale when the caller runs under the C locale', async () => {
 const {launchChromium}=require('./browser-launch.cjs');
 const saved={launch:playwright.chromium.launch,env:process.env};
 let received;
 playwright.chromium.launch=async opts=>{received=opts;return 'browser';};
 process.env={PATH:'/usr/bin',LANG:'C'};
 try{
  assert.equal(await launchChromium(),'browser');
 }finally{
  playwright.chromium.launch=saved.launch;
  process.env=saved.env;
 }
 assert.equal(received.env.LC_ALL,'C.UTF-8');
 assert.equal(received.env.LANG,'C.UTF-8');
 assert.equal(received.env.PATH,'/usr/bin');
});

test('the launcher keeps the suite defaults and the caller options, and the locale always wins', async () => {
 const {launchChromium}=require('./browser-launch.cjs');
 const saved={launch:playwright.chromium.launch,env:process.env};
 let received;
 playwright.chromium.launch=async opts=>{received=opts;return 'browser';};
 process.env={PATH:'/usr/bin',LANG:'en_US.UTF-8',BROWSER_BINARY:'/opt/chromium'};
 try{
  await launchChromium({args:['--js-flags=--max-old-space-size=384'],env:{EXTRA:'1',LC_ALL:'C'}});
 }finally{
  playwright.chromium.launch=saved.launch;
  process.env=saved.env;
 }
 assert.equal(received.executablePath,'/opt/chromium');
 assert.equal(received.headless,true);
 assert.deepEqual(received.args,['--js-flags=--max-old-space-size=384']);
 assert.deepEqual(received.env,{PATH:'/usr/bin',LANG:'C.UTF-8',BROWSER_BINARY:'/opt/chromium',EXTRA:'1',LC_ALL:'C.UTF-8'});
});

test('without BROWSER_BINARY the launcher lets Playwright pick its own Chromium', async () => {
 const {launchChromium}=require('./browser-launch.cjs');
 const saved={launch:playwright.chromium.launch,env:process.env};
 let received;
 playwright.chromium.launch=async opts=>{received=opts;return 'browser';};
 process.env={PATH:'/usr/bin'};
 try{
  await launchChromium();
 }finally{
  playwright.chromium.launch=saved.launch;
  process.env=saved.env;
 }
 assert.equal(received.executablePath,undefined);
 assert.equal(received.headless,true);
 assert.equal(received.env.LC_ALL,'C.UTF-8');
});
