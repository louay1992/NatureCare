/* Independent UI acceptance of the real React Native feature against the real isolated SQL migration chain.
 * No production session, network destination, account or business row is used. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const {start} = require('./captain-peer-preview-server.cjs');

const output = path.resolve('apps/captain/test-results/peer-quality');

(async () => {
 await fs.mkdir(output, {recursive:true});
 await fs.rm(path.join(output,'evidence.json'),{force:true});
 const fixture = await start({port:8787});
 let browser, context, page;
 const evidence = {scope:'React Native web export + isolated actual PostgreSQL RPCs', screenshots:[], assertions:[], limits:[
  'Browser evidence does not establish Android IME, TalkBack, APK installation, device performance or production delivery.',
 ]};
 const sql = (query, params=[]) => fixture.exclusive(async () => {
  await fixture.db.exec('reset role');
  return (await fixture.db.query(query, params)).rows;
 });
 try {
  browser = await chromium.launch({headless:true,
   ...(process.env.BROWSER_BINARY ? {executablePath:process.env.BROWSER_BINARY} : {}),
   args:JSON.parse(process.env.PLAYWRIGHT_CHROMIUM_ARGS_JSON || '[]')});
  context = await browser.newContext({viewport:{width:375,height:812},deviceScaleFactor:1,
   serviceWorkers:'block',recordVideo:{dir:output,size:{width:375,height:812}}});
  await context.route('**/*', route => route.request().url().startsWith(fixture.origin) ? route.continue() : route.abort());
  page = await context.newPage();const errors=[], calls=[], asks=[];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => {
   if(req.url().endsWith('/rest/v1/rpc/peer_transfer_action')) calls.push(req.postDataJSON());
   if(req.url().endsWith('/rest/v1/rpc/peer_stock_request_action')) asks.push(req.postDataJSON());
  });
  const {sender,receiver,product,secondProduct,source,destination} = fixture.accounts;
  const id = name => page.getByTestId(name);
  // Whatever he opens (an operation, a request, a new one) is a page of its own over the list.
  const inner = () => id('peer-inner');
  const words = async place => (await place.innerText()).replace(/[\u00a0\u2009\u200f\u200e]/g,' ').replace(/\s+/g,' ');
  const says = async (place, text) => assert.match(await words(place),text);
  const shot = async name => {
   // A fixed screenshot must show the settled state, while the separate video preserves the actual transitions:
   // nothing on the page may have moved or faded between two looks. A motion that never rests does not fail the run.
   await page.waitForFunction(()=>{
    const now=[...document.querySelectorAll('body *')].map(node=>{
     const box=node.getBoundingClientRect();return box.width&&box.height?[box.x,box.y,box.width,box.height,getComputedStyle(node).opacity].join():'';
    }).join('|');
    const settled=window.__peerSeen===now;window.__peerSeen=now;return settled;
   },null,{polling:200,timeout:8000}).catch(()=>{});
   const target=path.join(output,name+'.png');await page.screenshot({path:target});evidence.screenshots.push(target);
  };
  const noOverflow = async () => {
   const overflow=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(overflow.scroll<=overflow.width+1,'no document-level horizontal overflow');
  };
  const control = async name => {
   if(!await id(name).isVisible())await id('review-controls').click();
   await id(name).click();
  };
  const switchSide = async side => {
   await id('review-login-'+side).click();
   await page.getByText(side==='sender'?'سامر العلي — المرسل':'نور الخطيب — المستلم',{exact:true}).waitFor();
   await id('peer-transfers-screen').waitFor();await id('peer-new').waitFor();
  };
  const part = name => id('peer-part-'+name).click();
  const back = () => page.getByRole('button',{name:'رجوع إلى المناقلات',exact:true}).click();
  const returnList = async () => {await back();await inner().waitFor({state:'detached'});};
  const begin = async way => {await id('peer-new').click();await id('peer-new-window').waitFor();await id(way).click();await inner().waitFor();};
  const choose = async (who, favorite=false) => {
   const recipient=id('peer-recipient-'+who);await recipient.waitFor();
   if(favorite){
    const star=id('peer-favorite-'+who);
    assert.equal(await recipient.getAttribute('aria-checked'),'false');
    await star.click();await inner().getByRole('button',{name:'إزالة نور الخطيب من المفضلة',exact:true}).waitFor();
    assert.equal(await star.getAttribute('aria-pressed'),'true','favourite state reaches the web accessibility tree');
    assert.equal(await recipient.getAttribute('aria-checked'),'false','favourite target does not select a recipient');
   }
   await recipient.click();
   await page.waitForFunction(name=>document.querySelector(`[data-testid="${name}"]`)?.getAttribute('aria-checked')==='true','peer-recipient-'+who);
   await id('peer-review').click();
  };
  const cash = async (amount, favorite=false) => {
   await begin('peer-new-cash');await choose(receiver,favorite);await id('peer-amount').fill(amount);
   await id('peer-review').click();await id('peer-send').waitFor();await id('peer-amount').waitFor({state:'detached'});
  };
  // What was sent stands as an operation that waits; only what the other captain confirmed carries a receipt.
  const waits = async () => {await id('peer-page').waitFor();assert.equal(await id('peer-receipt').count(),0,'a waiting operation shows no receipt');};
  const done = () => id('peer-receipt').waitFor();

  await page.goto(fixture.origin);
  await id('peer-transfers-screen').waitFor({timeout:25000});
  await page.getByText('لا شيء ينتظرك',{exact:true}).waitFor();
  console.log('Peer UI: authenticated sender and empty state.');
  await noOverflow();await shot('01-home-375');
  evidence.assertions.push('Initial empty, authenticated sender, and 375px RTL surface rendered.');

  // Exact cents stay visible, on the button that leads on and in the figure he confirms.
  await begin('peer-new-cash');await choose(receiver,true);
  await id('peer-amount').fill('٥٠٠٫٢٥');
  await says(id('peer-review'),/راجع تحويل 500\.25/);
  await id('peer-review').click();
  await id('peer-send').waitFor();
  await id('peer-amount').waitFor({state:'detached'});
  await inner().getByLabel(/^تعطي نور الخطيب: 500\.25 /).waitFor();
  await says(inner(),/عهدتك الآن 1,000,000 ل\.س بعد أن يؤكد استلامه 999,499\.75 ل\.س/);
  await shot('02-cash-review-exact-cents');
  // Commit the actual action once, then lose the HTTP reply. Recovery must use exactly the same request.
  let lost=false;
  await page.route('**/rest/v1/rpc/peer_transfer_action',async route=>{
   const data=route.request().postDataJSON();
   if(!lost && data.p_action==='send' && data.p_payload.kind==='cash'){
    lost=true;await route.fetch();await route.abort('failed');
   }else await route.continue();
  });
  await id('peer-send').click();
  await waits();
  console.log('Peer UI: exact cents and lost reply resolved.');
  await shot('03-cash-sent-pending');
  const cashRows=await sql("select id,amount::float,status from naturecare_private.peer_transfers where kind='cash'");
  assert.equal(cashRows.length,1);assert.equal(cashRows[0].amount,500.25);assert.equal(cashRows[0].status,'pending');
  const cashId=cashRows[0].id;
  const sent=calls.filter(c=>c.p_action==='send'&&c.p_payload.kind==='cash');
  assert.ok(sent.length>=2,'lost reply triggers verification/retry');
  assert.equal(new Set(sent.map(c=>c.p_request)).size,1,'every retry uses the same request id');
  assert.equal((await sql("select count(*)::int n from naturecare_private.peer_events where transfer_id=$1 and action='send'",[cashId]))[0].n,1);
  evidence.assertions.push('Arabic decimal input displays exact cents; lost committed reply resolves to one transfer, one send event, and one request identity.');
  await returnList();

  // Money is confirmed by the one who counted it: nothing to press before he writes what is in his hand, and a difference is reported.
  await switchSide('receiver');
  await id('peer-row-'+cashId).click();
  await id('peer-counted').waitFor();
  assert.equal(await id('peer-accept-tap').count(),0,'nothing confirms an amount he has not counted');
  await id('peer-counted').fill('500');await id('peer-report').waitFor();
  assert.equal(await id('peer-accept-tap').count(),0,'a smaller count is reported, never confirmed');
  await id('peer-counted').fill('500.25');
  await id('peer-accept-tap').waitFor();
  await says(inner(),/عهدتك الآن 200,000 ل\.س تصير بعد التأكيد 200,500\.25 ل\.س/);
  await shot('04-cash-receive-review');
  await id('peer-accept-tap').click();
  await done();await shot('05-cash-accepted-receipt');
  console.log('Peer UI: cash accepted by receiver.');
  const postings=await sql("select captain_id,amount::float from naturecare_private.custody_entries where peer_transfer_id=$1 order by captain_id",[cashId]);
  assert.equal(postings.length,2);assert.equal(postings.reduce((sum,row)=>sum+row.amount,0),0);
  assert.equal(postings.find(row=>row.captain_id===sender).amount,-500.25);
  assert.equal(postings.find(row=>row.captain_id===receiver).amount,500.25);
  const balances=await sql('select captain_id,sum(amount)::float balance from naturecare_private.custody_entries group by captain_id');
  assert.equal(balances.find(r=>r.captain_id===sender).balance,999499.75);
  assert.equal(balances.find(r=>r.captain_id===receiver).balance,200500.25);
  evidence.assertions.push('Receiver counts before he confirms; the tap alternative posts two opposite custody entries, conserves company total, and shows the receipt after confirmation.');
  await returnList();

  // Optional proof uses an actual File selection, private upload, SQL confirmation and a short signed read.
  await part('log');await id('peer-row-'+cashId).click();
  const proof=id('peer-proof'), openProof=async()=>{await id('peer-proof-section').click();await proof.waitFor();};
  const closeProof=async()=>{await page.getByRole('button',{name:'إغلاق',exact:true}).last().click();await proof.waitFor({state:'detached'});};
  await openProof();
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
  const picker=page.waitForEvent('filechooser');await id('peer-proof-pick').click();
  await(await picker).setFiles({name:'إثبات-تجريبي.png',mimeType:'image/png',buffer:png});
  await id('peer-proof-upload').waitFor();await shot('14-proof-local-selection');
  await id('peer-proof-upload').click();
  const saved=proof.getByRole('button',{name:'افتح إثبات-تجريبي.png',exact:true});
  await saved.waitFor();
  assert.equal((await sql('select count(*)::int n from naturecare_private.peer_proofs where transfer_id=$1 and confirmed_at is not null',[cashId]))[0].n,1);
  const proofBalance=(await sql('select sum(amount)::float balance from naturecare_private.custody_entries where captain_id=$1',[receiver]))[0].balance;
  assert.equal(proofBalance,200500.25,'proof confirmation cannot move custody');
  await shot('15-proof-saved-private');
  const popupPromise=context.waitForEvent('page');await saved.click();
  const popup=await popupPromise;await popup.waitForLoadState('domcontentloaded');
  assert.ok(popup.url().startsWith(fixture.origin+'/storage/v1/object/sign/captain-peer-proofs/'));
  const proofResponse=await context.request.get(popup.url());assert.equal(proofResponse.status(),200);
  assert.equal(proofResponse.headers()['content-type'],'image/png');assert.deepEqual(await proofResponse.body(),png);await popup.close();
  evidence.assertions.push('A synthetic PNG is selected, uploaded privately, confirmed by SQL metadata, and opened through a 60-second signed read without moving custody.');
  await closeProof();await returnList();

  // Masking includes accessible values in the receipt, not just CSS or a decorative overlay. One press on the eye shows them on this page alone.
  await control('review-hide-balance');await id('review-controls').click();
  await part('log');
  assert.ok(!(await words(id('peer-transfers-screen'))).includes('500.25'),'the list hides the amount as well');
  assert.equal(await id('peer-transfers-screen').locator('[aria-label*="500.25"]').count(),0);
  await id('peer-row-'+cashId).click();await done();
  assert.ok(!(await words(inner())).includes('500.25'));
  assert.equal(await inner().locator('[aria-label*="500.25"]').count(),0);
  await shot('06-cash-masked-receipt');
  await page.getByRole('button',{name:'أظهر المبالغ',exact:true}).click();
  await inner().locator('[aria-label*="500.25"]').first().waitFor();
  await returnList();
  await control('review-hide-balance');await id('review-controls').click();

  // A correction has an existing transfer ID. Merely finding that ID must never be mistaken for a saved edit.
  await switchSide('sender');await part('log');await id('peer-row-'+cashId).click();
  await openProof();await proof.getByText('إثبات-تجريبي.png',{exact:true}).waitFor();await closeProof();await returnList();
  await cash('100');
  await id('peer-send').click();await waits();await returnList();
  const correctionId=(await sql("select id from naturecare_private.peer_transfers where kind='cash' and status='pending'"))[0].id;
  await part('sent');await id('peer-row-'+correctionId).click();
  await id('peer-correct').click();
  await id('peer-amount').fill('75.25');await inner().getByLabel('سبب التصحيح',{exact:true}).fill('تصحيح المبلغ قبل التسليم');
  await id('peer-review').click();await id('peer-send').waitFor();
  let blockCorrection=true;
  await page.route('**/rest/v1/rpc/peer_transfer_action',async route=>{
   if(blockCorrection && route.request().postDataJSON().p_action==='correct')await route.abort('failed');else await route.fallback();
  });
  await id('peer-send').click();
  await id('peer-unanswered').waitFor();
  assert.equal((await sql('select amount::float amount,revision from naturecare_private.peer_transfers where id=$1',[correctionId]))[0].amount,100);
  assert.equal(await id('peer-page').count(),0,'old record is not presented as a saved correction');
  await shot('21-correction-without-an-answer');
  blockCorrection=false;
  await id('peer-check').click();await waits();
  const corrected=(await sql('select amount::float amount,revision from naturecare_private.peer_transfers where id=$1',[correctionId]))[0];
  assert.deepEqual(corrected,{amount:75.25,revision:2});
  const correctionCalls=calls.filter(c=>c.p_action==='correct'&&c.p_id===correctionId);assert.ok(correctionCalls.length>=2);
  assert.equal(new Set(correctionCalls.map(c=>c.p_request)).size,1);
  assert.equal((await sql("select count(*)::int n from naturecare_private.peer_events where transfer_id=$1 and action='correct'",[correctionId]))[0].n,1);
  evidence.assertions.push('A correction whose request never reached the server stays unresolved despite the original ID existing; verification replays its exact request and saves one edit.');
  await returnList();

  // A stock search must preserve the selected captain even when no captain matches the product query.
  await begin('peer-new-stock');await choose(receiver);
  const plus=id('peer-plus-'+product), soapPlus=id('peer-plus-'+secondProduct), search=inner().getByLabel('ابحث عن منتج من مستودعك',{exact:true});
  await soapPlus.waitFor();
  const contextAnswer = text => page.waitForResponse(response=>response.url().endsWith('/rest/v1/rpc/peer_transfer_context') &&
   response.request().postDataJSON()?.p_search===text);
  const searched=contextAnswer('كريم');
  await search.fill('كريم');
  await searched;await soapPlus.waitFor({state:'detached'});
  await plus.waitFor();
  const hit=await plus.boundingBox();assert.ok(hit.width>=48&&hit.height>=48,'quantity hit target is at least 48dp');
  await plus.click();await plus.click();
  // Return an older, empty search after the newer matching query. Its result must not replace the new one.
  let releaseOld,oldStarted;
  const oldGate=new Promise(resolve=>{releaseOld=resolve;}),started=new Promise(resolve=>{oldStarted=resolve;});
  await page.route('**/rest/v1/rpc/peer_transfer_context',async route=>{
   if(route.request().postDataJSON().p_search==='غير موجود'){oldStarted();await oldGate;await route.continue();}
   else await route.continue();
  });
  await search.fill('غير موجود');await started;
  const soap=contextAnswer('صابون');await search.fill('صابون');await soap;
  await soapPlus.waitFor();
  const oldReply=contextAnswer('غير موجود');releaseOld();await oldReply;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await soapPlus.isVisible(),true,'older empty result does not erase current search');
  // «ما اخترته» narrows the list to what he put in, whatever he searched for last.
  await inner().getByRole('button',{name:'ما اخترته 1',exact:true}).click();
  await plus.waitFor();await soapPlus.waitFor({state:'detached'});
  assert.equal(await inner().getByLabel('كمية كريم الورد الطبيعي',{exact:true}).inputValue(),'2');
  await shot('07-stock-chosen');
  await says(id('peer-review'),/قطعتان/);
  await id('peer-review').click();
  await id('peer-send').waitFor();
  await shot('08-stock-review');await id('peer-send').click();await waits();
  const stocks=await sql("select id,status from naturecare_private.peer_transfers where kind='stock'");assert.equal(stocks.length,1);
  const stockId=stocks[0].id;
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[source,product]))[0].qty,50);
  assert.equal((await sql('select qty from public.stock_reservations where peer_transfer_id=$1',[stockId]))[0].qty,2);
  await returnList();await switchSide('receiver');
  await id('peer-row-'+stockId).click();
  await id('peer-came-'+product).waitFor();
  assert.equal(await id('peer-accept-tap').count(),0,'goods are confirmed line by line first');
  await id('peer-came-'+product).click();await id('peer-accept-tap').click();
  await done();await shot('09-stock-accepted-receipt');
  console.log('Peer UI: stock chosen, sent and accepted.');
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[source,product]))[0].qty,48);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[destination,product]))[0].qty,7);
  assert.equal((await sql('select count(*)::int n from public.stock_movements where peer_transfer_id=$1',[stockId]))[0].n,2);
  assert.equal((await sql('select count(*)::int n from public.stock_reservations where peer_transfer_id=$1',[stockId]))[0].n,0);
  evidence.assertions.push('Product search retains recipient and selected quantities, discards out-of-order results, and preserves 48dp controls; acceptance after counting posts stock 50/5 → 48/7, two movements, and releases only that hold.');
  await returnList();

  // The requester asks for stock; provider approval creates one normal transfer, whose receipt remains separate.
  await begin('peer-stock-request-new');await choose(sender);
  await plus.waitFor();for(let i=0;i<3;i++)await plus.click();
  // The review asks the server for nothing: with that question held, «send» takes the first press.
  await page.route('**/rest/v1/rpc/peer_stock_request_context',()=>{});
  await id('peer-stock-request-next').click();
  await id('peer-stock-request-send').click();
  await id('peer-request-page').waitFor();
  await page.unroute('**/rest/v1/rpc/peer_stock_request_context');
  await inner().getByText('بانتظار رد سامر العلي').waitFor();
  const stockRequest=(await sql("select id,status,transfer_id from naturecare_private.peer_stock_requests"))[0];
  assert.equal(stockRequest.status,'requested');assert.equal(stockRequest.transfer_id,null);
  assert.equal((await sql('select count(*)::int n from public.stock_reservations'))[0].n,0,'stock request does not reserve inventory');
  await shot('16-stock-request-pending-provider');await returnList();
  await switchSide('sender');
  await id('peer-stock-request-row-'+stockRequest.id).click();await id('peer-stock-request-fulfill').waitFor();
  await shot('17-provider-fulfillment-review');
  let lostFulfillment=false;
  await page.route('**/rest/v1/rpc/peer_stock_request_action',async route=>{
   if(!lostFulfillment && route.request().postDataJSON().p_action==='fulfill'){lostFulfillment=true;await route.fetch();await route.abort('failed');}
   else await route.continue();
  });
  // The reply is lost after the server wrote it: the page reads the request again and says what became of it, without a second press.
  await id('peer-stock-request-fulfill').click();
  await id('peer-stock-request-transfer').waitFor();
  const fulfilled=(await sql('select status,transfer_id from naturecare_private.peer_stock_requests where id=$1',[stockRequest.id]))[0];
  assert.equal(fulfilled.status,'fulfilled');assert.ok(fulfilled.transfer_id);
  assert.equal(new Set(asks.filter(c=>c.p_action==='fulfill').map(c=>c.p_request)).size,1);
  assert.equal((await sql("select count(*)::int n from naturecare_private.peer_stock_request_events where stock_request_id=$1 and action='fulfill'",[stockRequest.id]))[0].n,1);
  assert.equal((await sql('select qty from public.stock_reservations where peer_transfer_id=$1',[fulfilled.transfer_id]))[0].qty,3);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[destination,product]))[0].qty,7);
  await shot('18-stock-request-converted');
  // From the request to its operation, where he says that he handed it over; that moves nothing yet.
  await id('peer-stock-request-transfer').click();
  await id('peer-handover').click();await id('peer-handover-yes').click();
  await inner().getByText(/^بانتظار أن يعدّها نور/).first().waitFor();
  assert.equal((await sql("select count(*)::int n from naturecare_private.peer_events where transfer_id=$1 and action='handover'",[fulfilled.transfer_id]))[0].n,1);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[source,product]))[0].qty,48);
  // One word at a time: what he has just done takes the place of what the page said before.
  assert.equal(await page.getByTestId('toast').count(),1,'a passing word never stands beside another');
  await shot('22-goods-handed-over');await returnList();
  await switchSide('receiver');
  await id('peer-row-'+fulfilled.transfer_id).click();await id('peer-came-'+product).click();await id('peer-accept-tap').click();
  await done();
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[source,product]))[0].qty,45);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[destination,product]))[0].qty,10);
  evidence.assertions.push('Stock request reserves nothing; provider lost-reply recovery creates one transfer and one hold, his hand-over moves nothing, and requester acceptance moves 3 pieces once, 48/7 → 45/10.');
  await returnList();

  await switchSide('sender');await part('log');
  await id('peer-row-'+stockId).click();
  const beforeRepeat=(await sql('select count(*)::int n from naturecare_private.peer_transfers'))[0].n;
  await id('peer-repeat').click();
  await inner().getByText('مسودة جديدة من مناقلة سابقة',{exact:true}).waitFor();
  assert.equal(await inner().getByLabel('كمية كريم الورد الطبيعي',{exact:true}).inputValue(),'2');
  await inner().getByText(/متاح 45/).first().waitFor();
  assert.equal((await sql('select count(*)::int n from naturecare_private.peer_transfers'))[0].n,beforeRepeat,'repeat creates only a draft until reviewed and sent');
  await shot('19-repeat-draft-current-stock');
  evidence.assertions.push('Favourite selection stays separate from recipient selection, incoming cash previews the owner\'s before/after custody, and repeat opens a new 2-piece draft against current availability 45 without creating another transfer.');
  // Back leads through the choice of the captain, then out; the draft stands first in the list.
  await back();await id('peer-recipient-'+receiver).waitFor();await returnList();
  await id('peer-resume-draft').waitFor();
  await switchSide('receiver');

  // The exact component is also rendered at 360px with the night palette, largest app text, dense cards, reduced motion.
  await page.setViewportSize({width:360,height:760});
  await control('review-theme-night');await id('review-density-dense').click();await id('review-font').click();await id('review-motion').click();
  await id('review-controls').click();
  await part('log');
  const finished=id('peer-row-'+stockId);await finished.waitFor();
  assert.doesNotMatch(await finished.getAttribute('aria-label'),/بانتظار/,'a finished operation does not claim to be awaiting confirmation');
  await noOverflow();await shot('10-night-large-dense-reduced-360');
  await id('peer-row-'+cashId).click();
  await done();await noOverflow();await shot('11-night-large-receipt-360');
  const panel=await inner().boundingBox();assert.ok(panel.x>=0&&panel.x+panel.width<=360+1,'the page fits a narrow viewport');
  const finalAmount=await inner().locator('[aria-label*="500.25"]').first().boundingBox();assert.ok(finalAmount.x>=panel.x&&finalAmount.x+finalAmount.width<=panel.x+panel.width+1,'exact amount fits its page');
  evidence.assertions.push('360px night palette, dense cards, large text, reduced motion, masking, and final receipt render within the viewport.');
  await returnList();
  await context.setOffline(true);await page.getByText('العمليات تحتاج اتصالاً',{exact:true}).waitFor();
  assert.equal(await id('peer-new').isDisabled(),true);
  await shot('13-offline-readonly');await context.setOffline(false);
  await page.getByText('العمليات تحتاج اتصالاً',{exact:true}).waitFor({state:'detached'});
  evidence.assertions.push('Browser offline state disables every new operation and shows the read-only recovery state; reconnect restores the live list.');
  await page.setViewportSize({width:812,height:375});await noOverflow();await shot('12-landscape-812');
  // Rotate with a real edit form open. A fitting home page alone cannot establish that the page over it stays usable.
  await page.setViewportSize({width:375,height:812});
  await begin('peer-new-cash');await choose(sender);
  await id('peer-amount').waitFor();
  await page.setViewportSize({width:812,height:375});
  const rotatedAmount=id('peer-amount');
  await rotatedAmount.click({timeout:5000});await rotatedAmount.fill('100.25');
  assert.equal(await rotatedAmount.inputValue(),'100.25');
  const amountRect=await rotatedAmount.boundingBox(),reviewRect=await id('peer-review').boundingBox();
  assert.ok(amountRect.height>=32&&amountRect.y>=0&&amountRect.y+amountRect.height<=375+1,'landscape amount input remains reachable');
  assert.ok(reviewRect.y>=0&&reviewRect.y+reviewRect.height<=375+1,'landscape primary footer stays within the viewport');
  assert.ok(amountRect.y+amountRect.height<=reviewRect.y+1,'the footer never covers what he writes');
  await noOverflow();await shot('20-landscape-form-accessible');
  evidence.assertions.push('Rotating an open cash form to 812×375 preserves a clickable amount field and the visible primary action with large app text; this does not simulate an Android IME.');
  assert.deepEqual(errors,[],'no uncaught UI errors');
  evidence.assertions.push('Landscape view has no document overflow; no uncaught page errors occurred.');
  evidence.requests=calls.map(c=>({action:c.p_action,id:c.p_id,request:c.p_request,revision:c.p_revision}));
  evidence.created_at=new Date().toISOString();
  evidence.video_path=await page.video().path();
  evidence.export_scripts=await page.locator('script[src]').evaluateAll(nodes=>nodes.map(node=>new URL(node.src).pathname));
  evidence.export_bundle_sha256=Object.fromEntries(await Promise.all(evidence.export_scripts.map(async script=>[
   script,createHash('sha256').update(await fs.readFile(path.resolve('apps/captain/dist/peer-web',script.replace(/^\//,'')))).digest('hex'),
  ])));
  evidence.export_index_sha256=createHash('sha256').update(await fs.readFile(path.resolve('apps/captain/dist/peer-web/index.html'))).digest('hex');
  evidence.passed=true;
 } catch (error) {
  if(page && !page.isClosed()) {
   await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});
   await fs.writeFile(path.join(output,'failure-dom.txt'),await page.locator('body').innerText()).catch(()=>{});
  }
  throw error;
 } finally {
  await context?.close();await browser?.close();await fixture.close();
 }
 await fs.writeFile(path.join(output,'evidence.json'),JSON.stringify(evidence,null,2)+'\n');
 console.log('Peer UI acceptance passed: '+evidence.assertions.length+' scenario groups; screenshots and video in '+output);
})().catch(error=>{console.error(error);process.exitCode=1;});
