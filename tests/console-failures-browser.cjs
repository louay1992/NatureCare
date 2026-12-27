// No failure of the network or the server is shown in English or as HTML, in any section of the console (finding 4 of the
// December review: 29 sections of 36 said «TypeError: Failed to fetch»). The console runs with its real Supabase client;
// once it is open, every request fails in one of three ways, and each section is opened and read as a person would.
const assert=require('node:assert/strict');
const {withConsole,json,cors}=require('./console-real-client.cjs');

const PAGE='<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body>\r\n<center><h1>502 Bad Gateway</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>';
const FAILS={
 'every request cut':r=>r.abort('failed'),
 'the time limit of the database (57014)':r=>r.fulfill(json(500,{code:'57014',details:null,hint:null,message:'canceling statement due to statement timeout'})),
 'the gateway’s own page (502)':r=>r.fulfill({status:502,contentType:'text/html',headers:cors,body:PAGE}),
};
// Names and formats that are written in Latin letters by decision.
const NAMES=/NatureCare|\bPlus\b|\bMeta\b|\bExpress\b|\bPDF\b|\bExcel\b|\bAPK\b|\bAndroid\b|\biPhone\b|\biOS\b|\bQR\b|\bCtrl\b|\bAI\b|\bWebP\b|\bPNG\b|\bJPE?G\b|\bMP4\b|\bUUID\b|\bUSDT?\b|\bAPI\b|\bWhatsApp\b|\bCSV\b/g;

withConsole(async open=>{
 // Everything a person can read now: the text of what is drawn, open windows included, element by element.
 const read=page=>page.evaluate(()=>{
  const out=[],walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let n=walk.nextNode();n;n=walk.nextNode()){const text=n.data.trim(),el=n.parentElement;if(text&&!/^(SCRIPT|STYLE)$/.test(el.tagName)&&el.checkVisibility({opacityProperty:true,visibilityProperty:true}))out.push({text,alert:!!el.closest('[role=alert],[role=status],.form-error,.nc-message,[class*=error],[class*=fail]')});}
  return out;
 });
 const TECHNICAL=/TypeError|Failed to fetch|NetworkError|FetchError|statement|timeout|canceling|Gateway|nginx|<\/?[a-z][^>]*>|PGRST|\bJSON\b|\bJWT\b|\[object|\bundefined\b|\bNaN\b|\bnull\b|https?:\/\//i;
 const unread=rows=>rows.filter(({text,alert})=>TECHNICAL.test(text)||alert&&/[A-Za-z]{3,}/.test(text.replace(NAMES,''))).map(x=>x.text);

 const {page,context}=await open();
 const sections=await page.evaluate(()=>[...document.querySelectorAll('.nav-item')].flatMap(a=>a.dataset.routes.split(' ')));
 assert.ok(sections.length>=36,'the owner has every section ('+sections.length+')');
 await context.close();

 const journeys=Object.keys(FAILS).map(fail=>async()=>{
  const {page,mode,faults,settle,context}=await open();
  mode.fail=FAILS[fail];
  const wrong=[],without=[];
  for(const route of sections){
   await page.evaluate(to=>{location.hash=to;},route);await settle();
   const rows=await read(page),bad=unread(rows);if(bad.length)wrong.push(route+': '+bad.join(' | '));
   if(process.env.SAY)console.log(fail,'·',route,'·',rows.filter(x=>x.alert).map(x=>x.text).join(' | '));
   // A failure on the page is never a dead end: something there reads it again.
   const said=rows.some(x=>/تعذّر|تعذر|لا يستجيب|استغرقت|تأخر جواب/.test(x.text)),again=await page.locator('#page').getByRole('button',{name:/إعادة المحاولة|إعادة المحاولة|إعادة التحميل|تحديث/}).count();
   if(said&&!again)without.push(route);
  }
  // Opened while nothing answers: what the way in says is Arabic too.
  mode.access=false;await page.reload();await settle();await page.waitForFunction(()=>document.body.innerText.trim().length>20);
  const door=unread(await read(page));if(door.length)wrong.push('the way in: '+door.join(' | '));
  if(process.env.SAY)console.log(fail,'· the way in ·',(await read(page)).map(x=>x.text).join(' | '));
  assert.deepEqual(wrong,[],fail+': no failure in English or as HTML');
  assert.deepEqual(without,[],fail+': every failure has a button that reads it again');
  assert.deepEqual(faults,[],fail+': no page error');
  await context.close();
 });
 await Promise.all(journeys.map(run=>run()));
 console.log('console failures browser: '+sections.length+' sections × '+Object.keys(FAILS).length+' failures, all in Arabic');
}).catch(error=>{console.error(error);process.exit(1);});
