// The sections that keep a window or a form of their own (advertising, telecom, backups, exchanges, Express, the treasury,
// leadership, …): typed text is under the console's one question whatever takes it away — the form's own way out, the
// address, closing the page. «رجوع» keeps the text; «مغادرة» goes on. Nothing typed, or a search only: no question.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const at='2026-12-20T10:00:00Z',id=n=>'00000000-0000-4000-8000-0000000000'+String(n).padStart(2,'0');
const plan={every_hours:24,at_minute:300,next_due:at,revision:0},page1={id:'page',label:'صفحة الاختبار',status:'verified',platform:'facebook'};
const account={account_id:'111111111',name:'الحساب الأول',currency:'USD',status:'verified',verified_at:at};
const order={id:'o1',order_no:41,status:'delivered',order_source:'marketer_app',customer_name:'ريم أحمد',customer_phone:'0911111111',customer_address:'حي النور',total:55000,delivery_fee:5000,created_at:at};
const exchange={...order,id:'e1',revision:4,order_id:'o1',request_no:77,item_id:'i',product_id:'p1',name:'كريم الترطيب',qty:1,remaining:1,held:1,returned:0,reason:'wrong',product_name:'كريم الترطيب',shipping:false,status:'review',leg:'exchange',solution:'wait',
 marketer_name:'سارة',note:'المطلوب علبة كبيرة',photos:[],owner_name:'عمر',due_at:at,customer_delta:0,history:[],quote:{old_profit:5000,profit:4500,cap:5000,price:38500,total:43000,paid:50000,customer_delta:-7000,profit_delta:-500,available:3,terms:{}}};
const telecom={owner:true,allow_payments:true,allow_phone:false,provider_id:'pid',providers:[{id:'pid',mode:'credit',name:'شركة الوسيط التجريبية',opening:0,enabled:true}],summary:{charges:0,credits:0,due:0,payments:0,pending_credit:0},
 orders:[],orders_total:0,entries:[],entries_total:0,members:[],tariffs:[],audit:[],audit_total:0};
const link={request_id:id(5),name:'سامي',requested_at:at,sender:'wallet-1'};
const area={id:'a1',name:'المزة',province_id:'p1',active:true,delivery_fee:7000,fulfillment_mode:'delivery'};
const answers={
 admin_area_coverage_options:{areas:[area],companies:[],schedules:[],deadlines:[]},
 my_access:{role:'full',perms:[],is_owner:true},owner_has_strong_session:true,
 owner_backup_dashboard:{summary:{verified:0,bytes:0,latest:at,missing:0},plan,worker:{last_seen_at:at,last_success_at:at},transport_key:null,checked_at:at,pending:0,page_size:20,total:0,rows:[]},
 telecom_panel:telecom,
 owner_tsa:{items:[],unmatched:[],links:[link],paid:0,review:0,pending:0,auto_limit:0,enabled:true,ready:true,last_ok:at},
 ads_admin_workspace:{enabled:true,can_operate:true,can_settings:true,can_finance:true,campaigns:[],pages:[page1],settings:{currency:'ل.س',min_budget:1,max_budget:10000,meta_ad_account:account}},
 ads_admin_accounts:{accounts:[account],primary_account_id:account.account_id,history:[]},ads_partner_owner_workspace:{accounts:[],partners:[],execution:{},invites:[]},
 admin_order_directory:{total:1,amount:0,offset:0,limit:50,rows:[order],facets:{all:1}},working_orders:[order],
 express_admin:{orders:[],policies:{},transport:true,paused:false},admin_leader_assignments:{assignments:[],leaders:[{id:id(6),name:'هدى الشامية',role:'manager'}]},
 commerce_admin_data:{categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[area],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}},
};
const inquiries=[{id:id(9),status:'open',product_id:id(8),product_name:'سيروم الورد',province_id:'p1',province_name:'دمشق',area_name:'المزة',marketer:'سارة',qty:2,created_at:at}];
const exchangeAnswer=route=>{const a=(route.request().postDataJSON()||{}).p_action;return a==='list'?[exchange]:a==='options'?{captains:[],warehouses:[]}:exchange;};

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ';
  Object.assign(mode.answers,answers);const usual=mode.reply;mode.fail=async route=>{const fn=route.request().url().split('/rpc/')[1];
   await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-expose-headers':'*'},body:JSON.stringify(fn==='exchange_api'?exchangeAnswer(route):fn==='admin_exchange_queue'?{total:1,counts:{all:1,pending:0,urgent:0,action:0},rows:[exchange]}:fn==='admin_leader_assignment_stop'?null:usual(route))});};
  const confirm=page.locator('#confirm'),seen=s=>page.locator(s).locator('visible=true').first(),press=async s=>{await seen(s).click();await page.waitForTimeout(80);};
  const asks=why=>confirm.getByText('مغادرة التعديل؟').waitFor({timeout:4000}).catch(()=>assert.fail(name+why+': asks first'));
  const answer=async text=>{await confirm.getByRole('button',{name:text,exact:true}).click();await page.waitForTimeout(120);};
  // On a phone the steps but the next one are behind «إجراءات أخرى» (console-record-bar.js).
  const step=async s=>{const more=page.locator('[data-action=order-more]').locator('visible=true').first();if(await more.count()){const label=(await page.locator(s).first().textContent()).trim();await more.click();await page.locator('#order-more').getByRole('button',{name:label,exact:true}).click();await page.waitForTimeout(80);}else await press(s);};
  const quiet=()=>confirm.evaluate(d=>d.open),go=async hash=>{await page.evaluate(h=>{location.hash=h;},hash);await page.waitForTimeout(150);await settle();};
  const closes=()=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return !e.defaultPrevented;});
  /** One form: `show` opens it, `field` is typed in, `leave` presses its own way out. */
  const guarded=async(route,why,{show,field,text='نص لم يُحفظ بعد',leave,kept=field})=>{
   await go(route);await show();const input=seen(field);await input.waitFor();
   if(leave){await leave();assert.equal(await quiet(),false,name+why+': nothing typed, nothing asked');await page.waitForTimeout(100);if(!await page.locator(field).locator('visible=true').count())await show();}
   assert.equal(await closes(),true,name+why+': nothing typed, the page may close');
   await seen(field).fill(text);assert.equal(await closes(),false,name+why+': the browser asks before the page closes');
   if(leave){await leave();await asks(why);await answer('متابعة التعديل');assert.equal(await seen(kept).inputValue(),text,name+why+': the text stays');}
   await page.evaluate(()=>{location.hash='finance';});await asks(why+' and another section');await answer('متابعة التعديل');
   assert.equal(await page.evaluate(()=>document.getElementById('main').dataset.route),route,name+why+': the section stays');assert.equal(await seen(kept).inputValue(),text,name+why+': the text stays');
   if(leave){await leave();await asks(why);await answer('مغادرة دون حفظ');}
   else{await page.evaluate(()=>{location.hash='finance';});await asks(why);await answer('مغادرة دون حفظ');await settle();}
   assert.equal(await closes(),true,name+why+': nothing is left behind');
   if(leave&&await page.locator('dialog[open]:not(#sheet)').count())await page.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(d=>d.close()));
  };

  await guarded('backups','the backup schedule',{show:()=>press('[data-bc=plan]'),field:'.bc dialog [name=at]',text:'04:35',leave:()=>press('.bc dialog [data-bc=close]')});
  // On a phone the settings of the provider are behind the line of its balance.
  const provider=async()=>{if(!await page.locator('[data-tc=editProvider]').locator('visible=true').count())await press('.tc-funds>summary');await press('[data-tc=editProvider]');};
  await guarded('telecom','a telecom provider',{show:provider,field:'.tc-editor input[type=text],.tc-editor input:not([type])',leave:()=>press('dialog[open] [data-tc=close]')});
  // Read again from behind: a lost connection does not take the window away.
  await provider();await seen('.tc-editor input[type=text],.tc-editor input:not([type])').fill('شركة الشام');
  const answering=mode.fail;mode.fail=route=>route.abort();await page.clock.fastForward(21000);await settle();mode.fail=answering;
  assert.equal(await seen('.tc-editor input[type=text],.tc-editor input:not([type])').inputValue(),'شركة الشام',name+'a read that found no connection leaves the telecom form');
  await press('dialog[open] [data-tc=close]');await asks('telecom');await answer('مغادرة دون حفظ');

  await guarded('tsa','a treasury decision',{show:async()=>{if(!await page.locator('.tr-box[open]').count())await press('.tr-box summary');},field:'.tr-form [name=reason]',leave:()=>press('.tr-search button')});
  await guarded('ad-funding','an advertising account',{show:async()=>{if(!await page.locator('[data-ads-action=add-account]').locator('visible=true').count())await press('[data-ads-tab=accounts],[data-ads-tab=settings]');await press('[data-ads-action=add-account]');},
   field:'.ads-dialog[open] [name=account_id]',text:'222222222',leave:()=>press('.ads-dialog[open] [data-ads-action=close]')});
  await guarded('ad-funding','an invitation to a partner',{show:async()=>{if(!await page.locator('[data-ap-act=invite]').locator('visible=true').count())await press('[data-ads-tab=accounts],[data-ads-tab=settings]');await press('[data-ap-act=invite]');},
   field:'.ap-sheet[open] input[type=email],.ap-sheet[open] input[name=email]',text:'rep@agency.example',leave:()=>press('.ap-sheet[open] .ads-dialog-head [data-ap-close]')});

  await guarded('orders','an exchange',{show:async()=>{if(!await page.locator('#exchange-desk[open]').count())await page.evaluate(()=>document.querySelector('#page [data-action=exchanges]').click());
    if(await page.locator('[data-ex=view]').locator('visible=true').count())await press('[data-ex=view]');else await page.locator('[data-ex=view],[data-ex=action]').locator('visible=true').first().waitFor();
    if(await page.locator('[data-ex=view]').locator('visible=true').count())await press('[data-ex=view]');await step('[data-ex=action][data-id=reject]');},
   field:'#exchange-desk [name=note]',leave:()=>press('#exchange-desk [data-ex=back]')});
  // Its own close button asks as well, once.
  await page.evaluate(()=>document.querySelector('#page [data-action=exchanges]').click());await press('[data-ex=view]');await step('[data-ex=action][data-id=reject]');await seen('#exchange-desk [name=note]').fill('تمت مراجعة الطلب');
  await press('#exchange-desk [data-ex=exit]');await asks('closing the exchanges');await answer('مغادرة دون حفظ');await page.locator('#exchange-desk').waitFor({state:'detached',timeout:4000});

  // A window belongs to its section: with nothing typed it goes with it, and does not stand over the next one.
  await page.evaluate(()=>document.querySelector('#page [data-action=exchanges]').click());await seen('[data-ex=view]').waitFor();await go('finance');
  assert.equal(await quiet(),false);assert.equal(await page.locator('dialog[open]').count(),0,name+'the window leaves with its section');

  await guarded('coverage','the Express settings',{show:async()=>{if(!await page.locator('.ex-dialog[open]').count())await press('[data-action=express-panel]');await seen('.ex-dialog [data-area=a1],.ex-dialog [name=duration]').waitFor();if(await page.locator('.ex-dialog [data-area=a1]').count())await press('.ex-dialog [data-area=a1]');},
   field:'.ex-dialog [name=duration]',text:'95',leave:()=>press('#ex-close')});

  await guarded('leadership','a new assignment',{show:async()=>{if(!await page.locator('#ld-tab-assignments[aria-selected=true]').count())await press('#ld-tab-assignments');await press('[data-ld=new]');},
   field:'.ld-form [name=label]',leave:()=>press(viewport.width>760?'#ld-tab-applications':'.ld-detail [data-ld=close]')});

  // The media of the download page: a video's title and text, or a chosen file, until «تطبيق على المسوّدة».
  mode.answers['']={revision:1,draft:{},live:{}};
  const story=async()=>{if(!await page.locator('[data-ncdm=new]').count())await press('[data-dl-tab=media]');await press('[data-ncdm=new]');};
  await guarded('downloads','a story of the download page',{show:story,
   field:'.ncdm-editor[open] textarea',leave:()=>press('.ncdm-editor[open] [data-ncdm=close]')});
  await go('downloads');await story();await seen('.ncdm-editor[open] textarea').waitFor();await go('finance');assert.equal(await page.locator('dialog[open]').count(),0);
  await go('downloads');await story();assert.equal(await page.locator('.ncdm-editor[open]').count(),1,name+'the editor opens again after its section was left');await press('.ncdm-editor[open] [data-ncdm=close]');

  // The replies to «نبّهيني عند التوفّر» wait in the page: another section asks nothing, closing the page warns.
  mode.answers.admin_availability_inquiries=inquiries;await go('catalogue');await press('[data-action=cat-tab][data-value=inquiries]');await settle();
  assert.equal(await closes(),true);await seen('[data-inq-text]').fill('يصل المنتج بعد العيد');assert.equal(await closes(),false,name+'a written reply');
  await go('finance');assert.equal(await quiet(),false);await go('catalogue');assert.equal(await seen('[data-inq-text]').inputValue(),'يصل المنتج بعد العيد',name+'the reply is still there');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console leave windows browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
