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
  page = await context.newPage();const errors=[], calls=[];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => {
   if(req.url().endsWith('/rest/v1/rpc/peer_transfer_action')) calls.push(req.postDataJSON());
  });
  const sheet = () => page.getByTestId('sheet-panel');
  const shot = async name => {
   // A fixed screenshot must show the settled state, while the separate video preserves the actual transitions.
   await page.waitForFunction(()=>[...document.querySelectorAll('[data-testid="sheet-panel"]')].every(panel=>
    Number(getComputedStyle(panel).opacity)>=0.999 && [...panel.querySelectorAll('[data-testid="peer-stage"],[data-testid="peer-receipt"]')].every(node=>{
     for(let current=node;current&&current!==panel;current=current.parentElement)if(Number(getComputedStyle(current).opacity)<0.999)return false;
     return true;
    })));
   const target=path.join(output,name+'.png');await page.screenshot({path:target});evidence.screenshots.push(target);
  };
  const noOverflow = async () => {
   const overflow=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
   assert.ok(overflow.scroll<=overflow.width+1,'no document-level horizontal overflow');
  };
  const control = async id => {
   if(!await page.getByTestId(id).isVisible())await page.getByTestId('review-controls').click();
   await page.getByTestId(id).click();
  };
  const switchSide = async side => {
   await page.getByTestId('review-login-'+side).click();
   await page.getByTestId('peer-transfers-screen').waitFor();
   await page.getByTestId('review-login-'+side).getAttribute('aria-selected');
  };
  const create = async (kind, favorite=false) => {
   await page.getByTestId('peer-new-'+kind).click();
   if(favorite){
    const recipient=page.getByTestId('peer-recipient-'+fixture.accounts.receiver),star=page.getByTestId('peer-favorite-'+fixture.accounts.receiver);
    await recipient.waitFor();assert.equal(await recipient.getAttribute('aria-checked'),'false');
    await star.click();await sheet().getByRole('button',{name:'إزالة نور الخطيب من المفضلة',exact:true}).waitFor();
    assert.equal(await star.getAttribute('aria-pressed'),'true','favourite state reaches the web accessibility tree');
    assert.equal(await recipient.getAttribute('aria-checked'),'false','favourite target does not select a recipient');
   }
   await page.getByTestId('peer-recipient-'+fixture.accounts.receiver).click();
   await page.waitForFunction(id=>document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-checked')==='true','peer-recipient-'+fixture.accounts.receiver);
   await page.getByTestId('peer-review').click();
  };
  const receipt = async accepted => {
   await sheet().getByText(accepted?'اكتمل الاستلام':'أُرسلت وبانتظار الاستلام',{exact:true}).waitFor();
   assert.equal(await sheet().getByText(accepted?'أُرسلت وبانتظار الاستلام':'اكتمل الاستلام',{exact:true}).count(),0);
  };
  const returnList = () => sheet().getByRole('button',{name:'العودة للعمليات',exact:true}).click();

  await page.goto(fixture.origin);
  await page.getByTestId('peer-transfers-screen').waitFor({timeout:25000});
  await page.getByText('لا عمليات تنتظر استلامك',{exact:true}).waitFor();
  console.log('Peer UI: authenticated sender and empty state.');
  await noOverflow();await shot('01-cash-home-375');
  evidence.assertions.push('Initial empty, authenticated sender, and 375px RTL surface rendered.');

  // Exact cents stay visible in both the animated visual value and accessible name.
  await create('cash',true);
  await page.getByTestId('peer-amount').fill('٥٠٠٫٢٥');
  await sheet().getByTestId('peer-amount-display').filter({hasText:'500.25'}).waitFor();
  assert.equal(await sheet().getByTestId('peer-amount-display').filter({hasText:'500.25'}).getAttribute('aria-label'),'500.25');
  await page.getByTestId('peer-review').click();
  await page.getByTestId('peer-send').waitFor();
  await sheet().getByTestId('peer-amount').waitFor({state:'detached'});
  await shot('02-cash-review-exact-cents');
  // Commit the actual action once, then lose the HTTP reply. Recovery must use exactly the same request.
  let lost=false;
  await page.route('**/rest/v1/rpc/peer_transfer_action',async route=>{
   const data=route.request().postDataJSON();
   if(!lost && data.p_action==='send' && data.p_payload.kind==='cash'){
    lost=true;await route.fetch();await route.abort('failed');
   }else await route.continue();
  });
  await page.getByTestId('peer-send').click();
  await receipt(false);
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

  await switchSide('receiver');
  await page.getByTestId('peer-row-'+cashId).click();
  await page.getByTestId('peer-review-accept').click();
  await page.getByTestId('peer-accept-tap').waitFor();
  await sheet().getByText('عهدتك الحالية قبل الاستلام',{exact:true}).waitFor();
  await sheet().getByText('200,000\u00a0ل.س',{exact:true}).waitFor();
  await sheet().getByText('200,500.25\u00a0ل.س',{exact:true}).waitFor();
  await shot('04-cash-receive-review');
  await page.getByTestId('peer-accept-tap').click();
  await receipt(true);await shot('05-cash-accepted-receipt');
  console.log('Peer UI: cash accepted by receiver.');
  const postings=await sql("select captain_id,amount::float from naturecare_private.custody_entries where peer_transfer_id=$1 order by captain_id",[cashId]);
  assert.equal(postings.length,2);assert.equal(postings.reduce((sum,row)=>sum+row.amount,0),0);
  assert.equal(postings.find(row=>row.captain_id===fixture.accounts.sender).amount,-500.25);
  assert.equal(postings.find(row=>row.captain_id===fixture.accounts.receiver).amount,500.25);
  const balances=await sql('select captain_id,sum(amount)::float balance from naturecare_private.custody_entries group by captain_id');
  assert.equal(balances.find(r=>r.captain_id===fixture.accounts.sender).balance,999499.75);
  assert.equal(balances.find(r=>r.captain_id===fixture.accounts.receiver).balance,200500.25);
  evidence.assertions.push('Receiver review and tap alternative post two opposite custody entries, conserve company total, and show final receipt after confirmation.');
  await returnList();

  // Optional proof uses an actual File selection, private upload, SQL confirmation and a short signed read.
  await page.getByRole('tab',{name:'السجل',exact:true}).click();await page.getByTestId('peer-row-'+cashId).click();
  const proofSection=sheet().getByTestId('peer-proof-section');
  await proofSection.getByRole('button',{name:'مرفقات التسليم الاختيارية',exact:true}).click();
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
  const picker=page.waitForEvent('filechooser');await page.getByTestId('peer-proof-pick').click();
  await(await picker).setFiles({name:'إثبات-تجريبي.png',mimeType:'image/png',buffer:png});
  await page.getByTestId('peer-proof-upload').waitFor();await shot('14-proof-local-selection');
  await page.getByTestId('peer-proof-upload').click();
  await proofSection.getByRole('button',{name:'فتح المرفق',exact:true}).waitFor();
  assert.equal((await sql('select count(*)::int n from naturecare_private.peer_proofs where transfer_id=$1 and confirmed_at is not null',[cashId]))[0].n,1);
  const proofBalance=(await sql('select sum(amount)::float balance from naturecare_private.custody_entries where captain_id=$1',[fixture.accounts.receiver]))[0].balance;
  assert.equal(proofBalance,200500.25,'proof confirmation cannot move custody');
  await shot('15-proof-saved-private');
  const popupPromise=context.waitForEvent('page');await proofSection.getByRole('button',{name:'فتح المرفق',exact:true}).click();
  const popup=await popupPromise;await popup.waitForLoadState('domcontentloaded');
  assert.ok(popup.url().startsWith(fixture.origin+'/storage/v1/object/sign/captain-peer-proofs/'));
  const proofResponse=await context.request.get(popup.url());assert.equal(proofResponse.status(),200);
  assert.equal(proofResponse.headers()['content-type'],'image/png');assert.deepEqual(await proofResponse.body(),png);await popup.close();
  evidence.assertions.push('A synthetic PNG is selected, uploaded privately, confirmed by SQL metadata, and opened through a 60-second signed read without moving custody.');
  await sheet().getByRole('button',{name:'إغلاق',exact:true}).click();

  // Masking includes accessible values in the receipt, not just CSS or a decorative overlay.
  await control('review-hide-balance');await page.getByTestId('review-controls').click();
  await page.getByRole('tab',{name:'السجل',exact:true}).click();
  await page.getByTestId('peer-row-'+cashId).click();
  await sheet().getByRole('button',{name:'عرض إيصال العملية',exact:true}).click();
  const receiptText=await sheet().innerText();assert.ok(!receiptText.includes('500.25'));
  assert.equal(await sheet().locator('[aria-label*="500.25"]').count(),0);
  await shot('06-cash-masked-receipt');await returnList();
  await control('review-hide-balance');await page.getByTestId('review-controls').click();

  // A correction has an existing transfer ID. Merely finding that ID must never be mistaken for a saved edit.
  await switchSide('sender');await page.getByRole('tab',{name:'السجل',exact:true}).click();await page.getByTestId('peer-row-'+cashId).click();
  await sheet().getByTestId('peer-proof-section').getByRole('button',{name:'مرفقات التسليم الاختيارية',exact:true}).click();
  await sheet().getByText('إثبات-تجريبي.png',{exact:true}).waitFor();
  await sheet().getByRole('button',{name:'إغلاق',exact:true}).click();
  await create('cash');
  await page.getByTestId('peer-amount').fill('100');await page.getByTestId('peer-review').click();
  await page.getByTestId('peer-send').click();await receipt(false);await returnList();
  const correctionId=(await sql("select id from naturecare_private.peer_transfers where kind='cash' and status='pending'"))[0].id;
  await page.getByRole('tab',{name:'الصادرة',exact:true}).click();await page.getByTestId('peer-row-'+correctionId).click();
  await sheet().getByRole('button',{name:'تصحيح وإعادة المراجعة',exact:true}).click();
  await page.getByTestId('peer-amount').fill('75.25');await sheet().getByLabel('سبب التصحيح',{exact:true}).fill('تصحيح المبلغ قبل التسليم');
  await page.getByTestId('peer-review').click();
  let blockCorrection=true;
  await page.route('**/rest/v1/rpc/peer_transfer_action',async route=>{
   if(blockCorrection && route.request().postDataJSON().p_action==='correct')await route.abort('failed');else await route.fallback();
  });
  await page.getByTestId('peer-send').click();
  await sheet().getByText('نحافظ على العملية نفسها',{exact:true}).waitFor();
  assert.equal((await sql('select amount::float amount,revision from naturecare_private.peer_transfers where id=$1',[correctionId]))[0].amount,100);
  assert.equal(await sheet().getByText('أُرسلت وبانتظار الاستلام',{exact:true}).count(),0,'old record is not presented as a saved correction');
  blockCorrection=false;
  await sheet().getByRole('button',{name:'التحقق واستئناف الإرسال نفسه',exact:true}).click();await receipt(false);
  const corrected=(await sql('select amount::float amount,revision from naturecare_private.peer_transfers where id=$1',[correctionId]))[0];
  assert.deepEqual(corrected,{amount:75.25,revision:2});
  const correctionCalls=calls.filter(c=>c.p_action==='correct'&&c.p_id===correctionId);assert.ok(correctionCalls.length>=2);
  assert.equal(new Set(correctionCalls.map(c=>c.p_request)).size,1);
  assert.equal((await sql("select count(*)::int n from naturecare_private.peer_events where transfer_id=$1 and action='correct'",[correctionId]))[0].n,1);
  evidence.assertions.push('A correction whose request never reached the server stays unresolved despite the original ID existing; verification replays its exact request and saves one edit.');
  await returnList();

  // A stock search must preserve the selected captain even when no captain matches the product query.
  await create('stock');
  const contextAnswer = search => page.waitForResponse(response=>response.url().endsWith('/rest/v1/rpc/peer_transfer_context') &&
   response.request().postDataJSON()?.p_search===search);
  const searched=contextAnswer('كريم');
  await sheet().getByLabel('ابحث عن منتج من مستودعك',{exact:true}).fill('كريم');
  await searched;await page.getByTestId('peer-plus-'+fixture.accounts.secondProduct).waitFor({state:'detached'});
  const plus=page.getByTestId('peer-plus-'+fixture.accounts.product);await plus.waitFor();
  const hit=await plus.boundingBox();assert.ok(hit.width>=48&&hit.height>=48,'quantity hit target is at least 48dp');
  await plus.click();await plus.click();
  // Return an older, empty search after the newer matching query. Its result must not replace the new one.
  let releaseOld,oldStarted;
  const oldGate=new Promise(resolve=>{releaseOld=resolve;}),started=new Promise(resolve=>{oldStarted=resolve;});
  await page.route('**/rest/v1/rpc/peer_transfer_context',async route=>{
   if(route.request().postDataJSON().p_search==='غير موجود'){oldStarted();await oldGate;await route.continue();}
   else await route.continue();
  });
  await sheet().getByLabel('ابحث عن منتج من مستودعك',{exact:true}).fill('غير موجود');await started;
  const soap=contextAnswer('صابون');await sheet().getByLabel('ابحث عن منتج من مستودعك',{exact:true}).fill('صابون');await soap;
  await page.getByTestId('peer-plus-'+fixture.accounts.secondProduct).waitFor();
  const oldReply=contextAnswer('غير موجود');releaseOld();await oldReply;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.getByTestId('peer-plus-'+fixture.accounts.secondProduct).isVisible(),true,'older empty result does not erase current search');
  const creamAgain=contextAnswer('كريم');await sheet().getByLabel('ابحث عن منتج من مستودعك',{exact:true}).fill('كريم');await creamAgain;
  await plus.waitFor();
  await page.getByTestId('peer-cart').click();
  await shot('07-stock-basket');
  await page.getByTestId('peer-review').click();
  await page.getByTestId('peer-send').waitFor();
  await shot('08-stock-review');await page.getByTestId('peer-send').click();await receipt(false);
  const stocks=await sql("select id,status from naturecare_private.peer_transfers where kind='stock'");assert.equal(stocks.length,1);
  const stockId=stocks[0].id;
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[fixture.accounts.source,fixture.accounts.product]))[0].qty,50);
  assert.equal((await sql('select qty from public.stock_reservations where peer_transfer_id=$1',[stockId]))[0].qty,2);
  await returnList();await switchSide('receiver');
  await page.getByRole('radio',{name:'بضاعة',exact:true}).click();
  await page.getByTestId('peer-row-'+stockId).click();await page.getByTestId('peer-review-accept').click();await page.getByTestId('peer-accept-tap').click();
  await receipt(true);await shot('09-stock-accepted-receipt');
  console.log('Peer UI: stock basket and receipt accepted.');
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[fixture.accounts.source,fixture.accounts.product]))[0].qty,48);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[fixture.accounts.destination,fixture.accounts.product]))[0].qty,7);
  assert.equal((await sql('select count(*)::int n from public.stock_movements where peer_transfer_id=$1',[stockId]))[0].n,2);
  assert.equal((await sql('select count(*)::int n from public.stock_reservations where peer_transfer_id=$1',[stockId]))[0].n,0);
  evidence.assertions.push('Product search retains recipient and selected quantities, discards out-of-order results, and preserves 48dp controls; basket acceptance posts stock 50/5 → 48/7, two movements, and releases only that hold.');
  await returnList();

  // The requester asks for stock; provider approval creates one normal transfer, whose receipt remains separate.
  await page.getByTestId('peer-stock-requests').click();await page.getByTestId('peer-stock-request-new').click();
  await page.getByTestId('peer-recipient-'+fixture.accounts.sender).click();await page.getByTestId('peer-stock-request-next').click();
  await sheet().getByLabel('كمية طلب كريم الورد الطبيعي',{exact:true}).fill('3');
  // The review asks the server for nothing: with that question held, «send» takes the first press.
  await page.route('**/rest/v1/rpc/peer_stock_request_context',()=>{});
  await page.getByTestId('peer-stock-request-next').click();
  // The same button sends the request once the review is drawn; a press before that only goes to the review again.
  await page.getByTestId('peer-stock-request-next').filter({hasText:'إرسال الطلب للكابتن المزوّد'}).waitFor();
  await page.waitForTimeout(300);
  await page.getByTestId('peer-stock-request-next').click({timeout:5000});
  await page.unroute('**/rest/v1/rpc/peer_stock_request_context');
  await sheet().getByText('بانتظار الكابتن المزوّد',{exact:true}).waitFor();
  const stockRequest=(await sql("select id,status,transfer_id from naturecare_private.peer_stock_requests"))[0];
  assert.equal(stockRequest.status,'requested');assert.equal(stockRequest.transfer_id,null);
  assert.equal((await sql('select count(*)::int n from public.stock_reservations'))[0].n,0,'stock request does not reserve inventory');
  await shot('16-stock-request-pending-provider');
  await switchSide('sender');await page.getByTestId('peer-stock-requests').click();
  await page.getByTestId('peer-stock-request-row-'+stockRequest.id).click();await page.getByTestId('peer-stock-request-fulfill').click();
  await shot('17-provider-fulfillment-review');
  let lostFulfillment=false;
  await page.route('**/rest/v1/rpc/peer_stock_request_action',async route=>{
   if(!lostFulfillment && route.request().postDataJSON().p_action==='fulfill'){lostFulfillment=true;await route.fetch();await route.abort('failed');}
   else await route.continue();
  });
  await page.getByTestId('peer-stock-request-confirm').click();
  await page.getByTestId('peer-stock-request-confirm').waitFor();
  await page.getByTestId('peer-stock-request-confirm').click();
  await page.getByTestId('peer-stock-request-transfer').waitFor();
  const fulfilled=(await sql('select status,transfer_id from naturecare_private.peer_stock_requests where id=$1',[stockRequest.id]))[0];
  assert.equal(fulfilled.status,'fulfilled');assert.ok(fulfilled.transfer_id);
  assert.equal((await sql("select count(*)::int n from naturecare_private.peer_stock_request_events where stock_request_id=$1 and action='fulfill'",[stockRequest.id]))[0].n,1);
  assert.equal((await sql('select qty from public.stock_reservations where peer_transfer_id=$1',[fulfilled.transfer_id]))[0].qty,3);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[fixture.accounts.destination,fixture.accounts.product]))[0].qty,7);
  await shot('18-stock-request-converted');
  await switchSide('receiver');await page.getByRole('radio',{name:'بضاعة',exact:true}).click();
  await page.getByTestId('peer-row-'+fulfilled.transfer_id).click();await page.getByTestId('peer-review-accept').click();await page.getByTestId('peer-accept-tap').click();
  await receipt(true);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[fixture.accounts.source,fixture.accounts.product]))[0].qty,45);
  assert.equal((await sql('select qty from public.stock where warehouse_id=$1 and product_id=$2',[fixture.accounts.destination,fixture.accounts.product]))[0].qty,10);
  evidence.assertions.push('Stock request reserves nothing; provider lost-reply recovery creates one transfer and one hold; requester acceptance moves 3 pieces once, 48/7 → 45/10.');
  await returnList();

  await switchSide('sender');await page.getByRole('tab',{name:'السجل',exact:true}).click();await page.getByRole('radio',{name:'بضاعة',exact:true}).click();
  await page.getByTestId('peer-row-'+stockId).click();
  const beforeRepeat=(await sql('select count(*)::int n from naturecare_private.peer_transfers'))[0].n;
  await sheet().getByRole('button',{name:'إعادة المناقلة بمسودة جديدة',exact:true}).click();
  await sheet().getByText(/هذه مسودة جديدة من مناقلة سابقة/).waitFor();
  await page.getByTestId('peer-review').click();
  await sheet().getByLabel('كمية كريم الورد الطبيعي',{exact:true}).waitFor();
  assert.equal(await sheet().getByLabel('كمية كريم الورد الطبيعي',{exact:true}).inputValue(),'2');
  await sheet().getByText('متاح 45 · محجوز 0',{exact:true}).waitFor();
  assert.equal((await sql('select count(*)::int n from naturecare_private.peer_transfers'))[0].n,beforeRepeat,'repeat creates only a draft until reviewed and sent');
  await shot('19-repeat-draft-current-stock');
  evidence.assertions.push('Favourite selection stays separate from recipient selection, incoming cash previews the owner\'s before/after custody, and repeat opens a new 2-piece draft against current availability 45 without creating another transfer.');
  await switchSide('receiver');

  // The exact component is also rendered at 360px with the night palette, largest app text, dense cards, reduced motion.
  await page.setViewportSize({width:360,height:760});
  await control('review-theme-night');await page.getByTestId('review-density-dense').click();await page.getByTestId('review-font').click();await page.getByTestId('review-motion').click();
  await page.getByTestId('review-controls').click();
  await page.getByRole('tab',{name:'السجل',exact:true}).click();
  await page.getByRole('radio',{name:'الكل',exact:true}).click();
  await page.getByTestId('peer-row-'+stockId).waitFor();
  assert.equal(await page.getByTestId('peer-row-'+stockId).getByText('تم التسليم الفعلي · بانتظار تأكيد المستلم',{exact:true}).count(),0,'terminal receipt does not claim to be awaiting confirmation');
  await noOverflow();await shot('10-night-large-dense-reduced-360');
  await page.getByTestId('peer-row-'+cashId).click();
  await sheet().getByRole('button',{name:'عرض إيصال العملية',exact:true}).click();
  await receipt(true);await noOverflow();await shot('11-night-large-receipt-360');
  const panel=await sheet().boundingBox();assert.ok(panel.x>=0&&panel.x+panel.width<=360+1,'sheet fits narrow viewport');
  const finalAmount=await sheet().getByTestId('peer-amount-display').boundingBox();assert.ok(finalAmount.x>=panel.x&&finalAmount.x+finalAmount.width<=panel.x+panel.width+1,'exact amount fits its sheet');
  evidence.assertions.push('360px night palette, dense cards, large text, reduced motion, masking, and final receipt render within the viewport.');
  await returnList();
  await context.setOffline(true);await page.getByText('العمليات تحتاج اتصالاً',{exact:true}).waitFor();
  assert.equal(await page.getByTestId('peer-new-cash').isDisabled(),true);
  assert.equal(await page.getByTestId('peer-new-stock').isDisabled(),true);
  await shot('13-offline-readonly');await context.setOffline(false);
  await page.getByText('العمليات تحتاج اتصالاً',{exact:true}).waitFor({state:'detached'});
  evidence.assertions.push('Browser offline state disables both creation actions and shows the read-only recovery state; reconnect restores the live list.');
  await page.setViewportSize({width:812,height:375});await noOverflow();await shot('12-landscape-812');
  // Rotate with a real edit form open. A fitting home page alone cannot establish that the sheet body stays usable.
  await page.setViewportSize({width:375,height:812});
  await page.getByTestId('peer-new-cash').click();
  await page.getByTestId('peer-recipient-'+fixture.accounts.sender).click();await page.getByTestId('peer-review').click();
  await sheet().getByTestId('peer-amount').waitFor();
  await page.setViewportSize({width:812,height:375});
  const rotatedAmount=sheet().getByTestId('peer-amount');
  await rotatedAmount.click({timeout:5000});await rotatedAmount.fill('100.25');
  assert.equal(await rotatedAmount.inputValue(),'100.25');
  const amountRect=await rotatedAmount.boundingBox(),reviewRect=await page.getByTestId('peer-review').boundingBox();
  assert.ok(amountRect.height>=32&&amountRect.y>=0&&amountRect.y+amountRect.height<=375+1,'landscape amount input remains reachable');
  assert.ok(reviewRect.y>=0&&reviewRect.y+reviewRect.height<=375+1,'landscape primary footer stays within the viewport');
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
