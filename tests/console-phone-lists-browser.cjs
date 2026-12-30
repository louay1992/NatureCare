// Lists on a phone: the first record is whole on the first screen of its section, a record is a compact card with the facts
// of its decision, nothing of it leaves the screen, and every filter waits behind one button that counts the active ones.
// PHONE_LISTS_ONLY=<name,name> opens some of them, PHONE_LISTS_SAY=1 prints what each measured, PHONE_LISTS_SHOTS=<dir> keeps a picture.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

const PHONES=[{width:390,height:844},{width:320,height:640}];
const LONG='مؤسسة نور الهدى عبد الرحمن الخطيب للعناية الطبيعية من ريف دمشق الغربي';
const many=(n,make)=>Array.from({length:n},(_,i)=>make(i));

// What a list looks like now: its records, where the first one ends, and anything that leaves the screen.
const look=(page,record)=>page.evaluate(record=>{
 const wide=document.documentElement.clientWidth,bar=document.querySelector('.tabbar')?.getBoundingClientRect().top??innerHeight;
 const rows=[...document.querySelectorAll(record)].filter(e=>e.getClientRects().length),boxes=rows.map(e=>e.getBoundingClientRect());
 const out=rows.flatMap(row=>[row,...row.querySelectorAll('*')]).filter(e=>e.checkVisibility()).filter(e=>{const b=e.getBoundingClientRect();return b.width>2&&(b.right>wide+1||b.left<-1);}).map(e=>e.className||e.tagName);
 return {count:rows.length,end:Math.round(boxes[0]?.bottom??1e6),bar:Math.round(bar),tallest:Math.round(Math.max(0,...boxes.map(b=>b.height))),out:out.slice(0,3),sideways:document.documentElement.scrollWidth-wide};
},record);

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const product=(n,more={})=>({id:id(n),name:'منتج '+n,category_id:id(900),category:'العناية بالبشرة',price:100,price_usd:1,cost:40,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,tags:[],media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',...more});
const movement=(i,more={})=>({at:new Date(Date.UTC(2026,11,9,22,42,19)-i*3600000).toISOString(),book:'wallet',entry_key:'l'+i,kind:'withdrawal',amount:-6000-i,before:11000,balance_after:5000-i,
 currency:'ل.س',actor:'موظفة الحسابات',reason:i%2?LONG:'<b>طلب قبض</b>',detail:{request_no:27+i,status:'pending'},ref_id:'w-'+i,...more});
const shipment=i=>({id:'o-'+i,order_no:101+i,created_at:'2026-12-01T08:00:00Z',customer_name:i?LONG:'ريم',customer_phone:'0933000011',status:'in_delivery',stage:['in_transit','awaiting_handoff','delivered_by_carrier'][i%3],waybill_no:i%3===1?null:'ZJ-1000'+i,
 cod_state:i%3===2?'settled':'not_due',cod_amount:150000,owed_amount:140000,items_total:140000,delivery_fee:10000,collection_fee:3500,company_id:'co-1',company_name:'زاجل',officer_name:'سامي',province:'حلب',area:'الشهباء',due:i%3?null:{state:'return',days:9},...(i%3===1?{payment_method:'shamcash_prepaid',payment_status:'awaiting',total:150000}:{})});
const fees=[{captain_id:'cap-1',captain_name:'سامي',company_id:'co-1',company:'زاجل',tiers:[{from:0,to:100000,fee:1500},{from:100001,to:null,fee:3500}],areas:[{area_id:'a-1',name:'الشهباء',province:'حلب'},{area_id:'a-3',name:'السبيل',province:'حلب'}],exceptions:[{area_id:'a-1',name:'الشهباء',province:'حلب',tiers:[{from:0,to:null,fee:2000}]}]}];
const SHIPPING={admin_shipping_overview:{companies:[{id:'co-1',name:LONG,active:true,tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,return_loss_bearer:'captain',areas:2}],officers:[{captain_id:'cap-1',name:'سامي',shipping_balance:280000,delivered:2,in_flight:1,last_delivered:'2026-12-03T08:00:00Z'},{captain_id:'cap-2',name:LONG,shipping_balance:0,delivered:0,in_flight:4}],
  officer_fees:[{captain_id:'cap-1',name:'سامي',orders:2,total:6000,order_ids:['o-3']}],reimbursements:[],return_losses:[{captain_id:'cap-1',name:'سامي',orders:1,total:25000}],legacy_settlements:1,stages:{}},
 admin_shipping_orders:{total:14,offset:0,rows:many(14,shipment)},admin_shipping_fees:fees,
 admin_shipping_settlements:{rows:[{id:'s-1',settlement_no:7,company_name:'زاجل',received_on:'2026-11-28',orders:3,gross_amount:450000,fees_total:10000,expected_net:440000,received_amount:430000,difference:-10000,created_by:'admin@example.test'}]}};
const pickup=i=>({id:'w-'+i,request_no:41+i,status:['pending','paid','rejected'][i%3],name:i?LONG:'ريم',recipient_name:i?LONG:'ريم',recipient_phone:'0933000011',amount:100000+i,fee:5000,net:95000+i,area:'المزة',province_id:'p1',province:'دمشق',captain_id:i%2?'c1':null,captain:i%2?'سامي':null,requested_at:'2026-11-30T07:00:00Z'});
const peer=(kind,i)=>({id:kind+'-'+i,reference:'NC-'+kind.toUpperCase()+'-'+(81+i),transfer_no:81+i,kind,status:['disputed','pending','accepted'][i%3],revision:1,sender_id:'c1',receiver_id:'c2',sender_name:i?LONG:'كابتن المزة',receiver_name:'كابتن كفرسوسة',amount:500000,currency:'ل.س',units:13,handed_over:i%2===0,overdue:i%3===1,created_at:'2026-12-01T07:00:00Z',items:[],actions:[],events:[]});
const PEER=kind=>({peer_transfer_settings:{stock_enabled:true,cash_enabled:true,max_amount:null,daily_limit:null,reminder_hours:null,escalation_hours:null},peer_transfer_page:{rows:many(12,i=>peer(kind,i)),total:12,stats:{pending:3,disputed:1,overdue:2},attention:1,incoming_count:0},
 peer_transfer_attention:{pending:3,disputed:1,overdue:2},peer_stock_request_page:{rows:many(9,i=>({id:'req-'+i,request_no:90+i,reference:'NC-REQ-'+(90+i),requester_name:LONG,provider_name:'كابتن كفرسوسة',status:'requested',revision:1,created_at:'2026-12-01T06:00:00Z',units:4,items:[],events:[],actions:[]})),total:9,incoming_count:0}});
const STOCK={admin_inventory_warehouses:many(6,i=>({id:'w'+i,name:i?'مستودع '+LONG:'المستودع الرئيسي',main:!i,province:'دمشق',captains:i?'سامي':'',products:21,low:i%2?4:0})),
 admin_stock_attention:{requests:[],holds:[],counts:{open_requests:0,urgent_requests:0,held_orders:0},settings:{lead_days:3,transit_hours:24},quick_count:{enabled:true,revision:1}},
 admin_inventory_page:{total:120,offset:0,rows:many(50,i=>({product_id:'p'+i,name:i?LONG+' كريم '+i:'زيت الأرغان',code:'NC-000'+i,category:'العناية بالبشرة',qty:40-i,reserved:3,available:Math.max(0,37-i),stock_state:i%3===0?'ok':i%3===1?'low':'out',last_movement:'2026-11-29T08:00:00Z'}))},
 admin_inventory_movements:{total:30,offset:0,rows:many(30,i=>({id:'m'+i,name:i?LONG:'زيت الأرغان',product_id:'p'+i,kind:['invoice','sale','transfer_in'][i%3],qty:i%3===1?-2:5,qty_before:516,qty_after:521,inventory_invoice_id:i%3?null:'cap1',reference:'CAP-101',order_no:i%3===1?1204:null,created_at:'2026-11-29T08:00:00Z',note:i?LONG:null}))},
 inventory_invoice_page:{total:14,offset:0,rows:many(14,i=>({id:'inv'+i,invoice_no:101+i,warehouse_id:'w1',warehouse_name:i?LONG:'مستودع المزة',reference:'CAP-10'+i,source:'المورد',received_on:'2026-11-28',submitter_name:'كابتن المزة',submitted_by_admin:false,status:['pending','approved','rejected'][i%3],lines:4,created_at:'2026-11-29T08:00:00Z',items:[]}))},
 stock_transfer_page:{total:14,offset:0,rows:many(14,i=>({id:'t'+i,transfer_no:71+i,source_name:'المستودع الرئيسي',destination_name:i?LONG:'مستودع المزة',captain_name:'سامي',status:['draft','in_transit','received'][i%3],shipping_reference:'SH-'+i,remaining:4,differences:i%2,items:[]}))}};
const inWarehouse=tab=>async(page,settle)=>{await page.locator('[data-action="inventory-warehouse"]').first().click();await settle();if(tab)await page.locator(`[data-action="inventory-tab"][data-value="${tab}"]`).click();await settle();};
const TELECOM={owner_has_strong_session:true,telecom_panel:{owner:true,allow_payments:true,allow_phone:true,provider_id:'pid',providers:[{id:'pid',mode:'credit',name:'شركة الوسيط التجريبية',opening:0,enabled:true}],
 summary:{charges:105000,credits:0,due:55000,payments:50000,pending_credit:0},orders_total:60,entries_total:60,audit_total:0,audit:[],members:[],tariffs:[],
 orders:many(50,i=>({key:'k'+i,phone:'••••••1234',service:['syriatel_cash','mtn','mtn_cash','syriatel_bill'][i%4],amount:100000+i,cost:105000,price:110000,transfer_ref:i%4===1?null:'00120'+i,transfer_no:123-i,role:i%2?'captain':'marketer',full_name:i?LONG:'مريم أحمد العلي',balance_before:120000,balance_after:10000,status:['accept','wait','reject','refunded'][i%4],profit:5000,vendor_refunded:true,cost_changed:i===0,created_at:'2026-11-29T08:00:00Z',updated_at:'2026-11-29T08:00:00Z'})),
 entries:many(50,i=>({id:'e'+i,kind:i%2?'payment':'charge',transfer_ref:'00120'+i,amount:100000,balance_before:55000,balance_after:155000,created_at:'2026-11-29T08:00:00Z',note:i?LONG:null,reversed:false})),
 pricing:{alias:'PRIMARY',funds:{warn:1000,reserve:100,balance:505.13,valid:true,low:true,devices:0,checked_at:'2026-11-29T08:00:00Z',revision:'l1'},checked_at:'2026-11-29T08:00:00Z',live:false,catalog:{},rules:[]}}};
const EXCHANGES={exchange_api:many(40,i=>({id:'e'+i,revision:4,order_id:'o'+i,order_no:41+i,request_no:77+i,qty:2,reason:'wrong',product_name:i?LONG:'كريم الترطيب',customer_name:i?LONG:'ريم أحمد',customer_phone:'0911111111',shipping:i%2===0,status:['review','ready','assigned','failed'][i%4],leg:'exchange',solution:'same',marketer_name:'سارة',owner_name:i%2?'عمر':null,due_at:'2026-12-05T08:00:00Z',updated_at:'2026-11-29T08:00:00Z',created_at:'2026-11-29T08:00:00Z',photos:[],history:[]}))};
EXCHANGES.admin_exchange_queue={total:40,counts:{all:40,pending:0,urgent:0,action:0},rows:EXCHANGES.exchange_api};
const AT='2026-11-29T08:00:00Z',LATER='2026-11-29T11:00:00Z';
// The last activity of a member is «منذ 29 يومًا» up to thirty days and the whole date after that, which takes one line more:
// both follow the day of the run, so that each card is what it is on any day.
const daysAgo=n=>new Date(Date.now()-n*864e5).toISOString(),LATELY=daysAgo(29),AWAY=daysAgo(45);
const OPS={'':[{id:'c1',name:'سامي الخطيب',active:true}],admin_followups:{counts:{postponed:9,due:3,overdue:2,repeated:1,calls:0},rows:many(20,i=>({id:'f'+i,order_id:'o'+i,order_no:501+i,kind:'postpone',customer:i?LONG:'زبون مؤجل',captain:'كابتن المزة',area:'المزة',province:'دمشق',reason:'customer',deliver_from:AT,deliver_to:LATER,due_at:AT,postpone_count:3,confirmed:i%2===0,delivery_due:true,escalated:true}))},
 admin_decisions:{counts:{open:9,answered:0,closed:1},rows:many(20,i=>({id:'d'+i,order_id:'o'+i,order_no:501+i,reason:['price','address'][i%2],status:'open',captain:'كابتن المزة',customer:i?LONG:'زبون مؤجل',created_at:AT,note:i?LONG+' '+LONG:'الزبون يطلب خصمًا على المنتج'}))},
 admin_rounds:{open:0,rows:many(20,i=>({id:'r'+i,round_no:12+i,captain_id:'c1',captain:i?LONG:'كابتن المزة',period_from:AT,period_to:LATER,created_at:LATER,status:'closed',snapshot:{delivered:[1],postponed:[1],returns:[1],money:{closing:120000},wages:{orders:15000,total:15000},currency:'ل.س'}}))},
 admin_captain_app_versions:many(12,i=>({captain_id:'c'+i,name:i?LONG:'كابتن المزة',active:true,devices:i%3===2?[]:[{app_version:'3.6.0',version_code:360,channel:'production',model:'Samsung SM-A155F',platform:'android',os_version:'14',last_seen_at:AT}]})),
 admin_captain_payment_requests:{counts:{pending:20,approved:3,rejected:1,all:24},pending_total:40000,captains:[{id:'c1',name:'سامي الخطيب'}],rows:many(20,i=>({id:'q'+i,request_no:1+i,captain_id:'c1',captain:i?LONG:'سامي الخطيب',kind:i%3===2?'expense':'transfer',method:'postal',amount:25000,note:i?LONG:'إيصال رقم 88',proof:'x.jpg',status:'pending',scope:'delivery',created_at:AT}))},
 admin_incentive_board:{total:20,totals:{expected:{'ل.س':489500},tiers:{gold:1},states:{open:2},needs_review:0,objections:0,near_threshold:1,paid:0},rows:many(20,i=>({captain_id:'c'+i,name:i?LONG:'سامي الخطيب',province_id:'p1',province:'دمشق',state:'open',tier:{key:'gold',name:'الذهبية'},ratio_display:91.5,delivered:43,denominator:47,per_order:2000,bonus:10000,expected:96000,currency:'ل.س',needs_review:i%2,objections:0,cycle:{id:'y'+i,starts_at:AT,ends_at:'2026-12-29T08:00:00Z'}}))}};
const PEOPLE={team_directory:{accounts:[],teams:[]},admin_user_directory:{role:'captain',total:120,offset:0,limit:50,counts:{captain:120,marketer:900,supervisor:40,manager:4,deputy:2},rows:many(50,i=>({id:'u'+i,user_id:'x'+i,name:i?LONG:'كابتن سامي',phone:'0944000001',active:i%5!==4,linked:true,warehouse:'مستودع المزة',province:'دمشق',areas:2,due:150000,delivered:12}))},
 admin_team_filters:{supervisors:[{id:'s1',name:'سلمى',teams:60}],managers:[{id:'m1',name:'هدى',teams:40}],deputies:[{id:'d1',name:'لينا',teams:24}]},
 admin_team_directory:{total:120,offset:0,limit:50,summary:{teams:120,active:119,approved:900,capacity:100,team_requests:0},rows:many(50,i=>({id:'t'+i,team_no:i+1,name:i?LONG:'فريق الشام',code:'SHAM20'+i,active:true,marketers:i%3?98:20,capacity:100,pending:i%2,supervisor:'سلمى',manager:'هدى',deputy:'لينا'}))},
 admin_audit:{total:120,offset:0,limit:50,kinds:['products','sales_teams'],rows:many(50,i=>({id:i,kind:i%2?'products':'sales_teams',action:'UPDATE',at:AT,name:i?LONG:'فريق الشام',actor:'admin@example.test',fields:[i%2?'price':'default_margin','name']}))},
 earnings_admin_overview:{settings:{enabled:true,min:20000,fee:5000,manager_rate:2,deputy_rate:1,personal_orders_enabled:true},totals:{positive:400000,held:15000,people:20},negative:many(8,i=>({id:'n'+i,name:i?LONG:'مسوّقة أولى',role:'marketer',balance:-3000,cause:{reason:'مرتجع طلب رقم 12',at:AT}})),
  withdrawals:many(8,i=>({id:'w'+i,request_no:41+i,name:i?LONG:'ريم',requested_at:AT,area:'المزة',captain:i%2?'سامي':null,net:95000,amount:100000,fee:5000,balance:0}))}};
const line=(code,active=true)=>({assignment_id:'a-'+code,code,manager_auth_id:'m1',deputy_auth_id:null,holder:'manager',holder_auth_id:'m1',manager_name:'هدى الشامية',deputy_name:null,holder_name:'هدى الشامية',holder_label:'مديرة المبيعات',active});
const LEADERS={admin_leadership_summary:{applications:20,applications_changed:1,team_requests:0,escalations:12,oldest_escalation:AT,assignments:12,capacity:100,warn:95,full_teams:0,near_teams:0,margin_min:5,margin_max:15},
 admin_supervisor_applications:many(20,i=>({id:'s'+i,user_id:'u'+i,name:i?LONG:'سارة الحلبي',phone:'0933000001',province:'دمشق',status:'pending',reason:null,created_at:AT,decided_at:null,team_name:i?'فريق '+LONG:'فريق الياسمين',team_code:'246810',team_id:null,
  pinned:line('NCMGR001'),current:line('NCMGR001'),assignment_changed:i%4===1,dual_role:false,history:[]})),
 admin_supervisor_escalations:many(12,i=>({id:'x'+i,kind:'late_order',ref_id:'o'+i,order_id:'o'+i,order_no:1042+i,order_status:'مسندة',note:i?LONG+' '+LONG:'الزبونة تنتظر منذ ثلاثة أيام.',supervisor:'هدى المشرفة',supervisor_phone:'0944000001',team:'فريق النخبة',team_code:'135790',marketer:'ريم',still_waiting:true,age_hours:26,created_at:AT,closed_at:null,close_note:null})),
 admin_leader_assignments:{assignments:many(12,i=>({...line('NCMGR0'+(10+i)),label:i?LONG:'خط دمشق',created_at:AT,stopped_at:null,teams:3,pending:i%2})),leaders:[{id:'m1',name:'هدى الشامية',role:'manager'}]}};
const RUN={id:'saved',report_no:32,status:'completed',trigger:'scheduled',attempt:1,requested_at:AT,scheduled_for:AT,as_of:AT,completed_at:AT,version:1,summary:{captains:20,accounts:20,matched:12,difference:6,review:2,issues:9}};
const CUSTODY={admin_custody_audit_status:{configured:true,delayed:false,time:'04:00',timezone:'Asia/Damascus',last_tick_at:AT,daily:{scheduled_for:AT,status:'completed',attempt:1,late:false},next_at:LATER},admin_custody_audit_runs:{rows:[RUN],has_more:false},
 admin_custody_audit_report:{run:RUN,total:20,has_more:false,rows:many(20,i=>({captain_id:'c'+i,name:i?LONG:'كابتن دمشق',active:true,currency:'ل.س',state:i%3?'matched':'difference',source_total:'139290',ledger_total:'139190',operational_total:'139290',ledger_gap:i%3?'0':'-100',operational_gap:i%3?'0':'100',issue_count:i%3?0:1,entry_count:40}))}};
const WAITING={admin_wait_supply_drafts:many(12,i=>({route:'shipping',warehouse_id:'w'+i,warehouse_name:'مستودع حلب',province_id:'p2',province_name:'حلب',captain_name:i?LONG:'كابتن حلب',areas:['العزيزية'],oldest:AT,items:many(5,k=>({product_id:'p'+k,name:k?LONG:'كريم الترطيب',qty:3,waiting:3,covered:0,orders:[{order_id:'o'+k,order_no:70+k,qty:3,since:AT}]}))}))};
const SHELVES={admin_catalogue:{rankings:null,tags:[],products:many(4,i=>product(1+i,{category_id:'g1'})),collections:many(12,i=>({id:'l'+i,name:i?LONG:'هدايا الشتاء',description:'مختارات',kind:i%2?'campaign':'editorial',status:'active',starts_at:AT,ends_at:i%2?LATER:null,product_ids:['1','2'],position:i+1}))},
 commerce_admin_data:{categories:[{id:'g1',name:'العناية بالبشرة',description:'كريمات',position:1,active:true},...many(11,i=>({id:'h'+i,name:LONG,description:LONG,position:2+i,active:i%2===0}))],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}},admin_availability_overview:{}};
const TIERS=[['bronze','البرونزية',80,1000,0],['silver','الفضية',85,1500,0],['gold','الذهبية',90,2000,10000],['platinum','البلاتينية',95,2500,20000]].map(([key,name,min,per_order,bonus])=>({key,name,min,per_order,bonus}));
const PLAN={admin_incentive_plan:{tiers:TIERS,sla_hours:72,currency:'ل.س',note:null,updated_at:AT,updated_by:'admin@example.test',can_edit:true,pays:true,history:[],
 captains:many(20,i=>({captain_id:'c'+i,name:i?LONG:'سامي الخطيب',phone:'0944000001',province:'دمشق',active:true,tiers:null,sla_hours:null,custom:false,can_activate:i%2===0,cycle:i%2?{state:'open',ends_at:LATER}:null}))}};
const PROFIT={admin_profitability_options:{products:[{id:'p1',name:'كريم الترطيب'}],categories:[],provinces:[{id:'v1',name:'دمشق'}],areas:[],captains:[],warehouses:[],teams:[],currency:'ل.س',can_write:false},
 admin_profitability_report:{schema:1,as_of:AT,currency:'ل.س',filters:{},offset:0,limit:40,total:20,has_more:false,rows:many(20,i=>({id:'p'+i,name:i?LONG:'كريم الترطيب',qty:26,free_qty:1,returned_qty:1,orders:2,revenue:200000,cost:80000,unrecovered_cost:0,leadership:6000,delivery_support:7000,investment:0,investment_paid:0,line_discount:0,order_discount:0,missing:i%5===4?1:0,disputes:0,expenses:3000,profit:i%3===2?-80000:80000,margin:40})),
  totals:{products:20,qty:26,revenue:200000,cost:80000,unrecovered_cost:0,leadership:6000,delivery_support:7000,investment:0,expenses:3000,profit:80000,margin:40,missing:0,disputes:0},unallocated:0,costs:[],costs_total:0,orders:[],offers:[],investments:[],coverage:{unrecovered_units:0,missing_dates:0,unknown_reward_cost:0,warnings:[]}}};
const invested=(name,rows)=>({['invest_admin_'+name]:{rows,total:rows.length,offset:0,limit:50,currency:'ل.س'}});
const INVEST={invest_admin_overview:{currency:'ل.س',as_of:AT,settings:{enabled:false,settlement_enabled:false,currency:'ل.س'},totals:{},attention:{},jobs:{}},
 ...invested('deposits',many(20,i=>({id:'d'+i,reference:'NC-DEP-'+(31+i),channel:i%2?'captain_cash':'shamcash',status:i%2?'pending':'pending_review',amount:200000,currency:'ل.س',user_name:i?LONG:'ريم أحمد',user_phone:'0933000031',created_at:AT,duplicates:i%4===2?1:0}))),
 ...invested('wallets',many(20,i=>({user_id:'u'+i,user_name:i?LONG:'ريم أحمد',user_phone:'0933000031',user_role:'marketer',wallet:{available:250000,held:50000,active_principal:300000,recovered_principal:200000,realized_profit:20000,pending_deposits:200000,pending_deposit_count:1}}))),
 ...invested('positions',many(20,i=>({id:'s'+i,reference:'NC-INV-'+(45+i),model:'selected',status:'active',user_name:i?LONG:'ريم أحمد',user_phone:'0933000031',product:{id:'p1',name:i?LONG:'كريم الورد'},pieces:10,progress:{waiting:4,reserved:2,awaiting_settlement:1,settled:3},principal:300000,recovered_principal:90000,realized_profit:20000,currency:'ل.س'}))),
 ...invested('sales',many(20,i=>({order_item_id:'i'+i,order_id:'o'+i,order_no:120+i,order_created_at:AT,product:{id:'p1',name:i?LONG:'كريم الورد'},qty:3,seller_name:i?LONG:'ريم أحمد',seller_role:'marketer',attribution:'seller',state:'open',linked:2,unlinked:1,skipped:[],links:[]})))};
const investTab=name=>async(page,settle)=>{await page.getByRole('tab',{name:new RegExp(name)}).click();await settle();};
const CLUB={admin_marketer_programme:{club_schema:1,claims:[],campaigns:[],collections:[],rewards:[],challenges:[],vouchers:[],tiers:[{id:1,title:'بداية',threshold:0,benefits:''},{id:2,title:'محترفة',threshold:1500,benefits:''}],metrics:{earned:600,available:130,reserved:120,redeemed:30,cost:50000,late:1}},
 admin_club_members:{total:60,rows:many(25,i=>({id:'m'+i,name:i?LONG:'ليلى حداد',phone:'0933123456',team:i?'فريق ريف دمشق الغربي':'فريق دمشق',team_id:'t1',status:i%5===3?'suspended':'approved',available:2450,debt:i%5===2?12:0,tier:{id:2,title:'محترفة'},active_vouchers:1,last_activity:[1,2].includes(i)?AWAY:LATELY}))},
 admin_club_vouchers:{total:60,metrics:{issued:60,active:20,used:20,expired:10,cancelled:10,credited:150000,outstanding:100000},rows:many(25,i=>({id:'v'+i,code:'NC-7A2F-19C'+i%10,title:i?LONG:'هدف العيد',marketer:i?LONG:'ليلى حداد',status:i%2?'active':'used',kind:'fixed',value:15000,amount:15000,order_no:412,source:'goal',goal:'هدف العيد',expires_at:'2027-01-20T09:00:00Z',created_at:AT,used_at:AT}))}};
const clubTab=name=>async(page,settle)=>{await page.locator('.club-nav-menu summary').click();await page.locator('.club-nav-grid').getByRole('button',{name}).click();await settle();};
const tabOf=(box,name)=>async(page,settle)=>{await page.locator(box).getByRole('tab',{name}).click();await settle();};
// The names a filter offers come with the first read of the console, before a section's own answers are in place.
const reread=async(page,settle)=>{await page.locator('.topbar [data-action="refresh"]').click();await settle();};
const shipTab=name=>async(page,settle)=>{await page.locator('.ship-tabs').getByRole('tab',{name}).click();await settle();};
const SECTIONS={
 // Finding 13: the reason and the date, the amount with its sign and its colour, and the balance after it.
 'financial-statements':{
  answers:{admin_financial_people:{rows:[{id:'one',person_type:'user',name:LONG,phone:'0911000012',role:'marketer',team:'الياسمين'}],has_more:false},
   admin_financial_statement:{person:{id:'one',person_type:'user',name:LONG,role:'marketer',team:'الياسمين'},summaries:[{book:'wallet',currency:'ل.س',opening:0,closing:5000,total_in:11000,total_out:6000}],
    kinds:['withdrawal','order_profit','telecom'],next:{at:'2026-12-09T22:42:19Z',key:'l0'},has_more:true,
    rows:[...many(36,movement),movement(36,{kind:'order_profit',amount:11000,reason:null}),movement(37,{kind:'telecom',flow:'reservation',detail:{title:'تعبئة كاش',movement:'حجز',state:'معلّقة',phone:'09••••1212'}}),movement(38,{amount:0})]}},
  async open(page,settle){
   await page.locator('[data-finance-search] [name=search]').fill('مؤسسة');
   await page.locator('[data-finance-search] [type=submit]').click();await settle();
   await page.locator('.finance-person').click();await settle();
  },
  record:'[data-finance-row]',count:39,filters:'statement',form:true,fields:5,
  async more(page){
   const row=page.locator('[data-finance-row]'),first=await row.first().innerText();
   for(const fact of ['حجز طلب قبض','10 كانون الأول 2026','6,000','الرصيد بعدها 5,000'])assert.ok(first.includes(fact),'the first movement says '+fact+': '+first);
   assert.match(await row.first().locator('.finance-out').innerText(),/\u2066-6,000/,'money that left carries its sign');
   assert.match(await row.nth(36).locator('.finance-in').innerText(),/\u2066\+11,000/,'money that came in carries its sign');
   const colour=at=>at.evaluate(e=>getComputedStyle(e).color);
   assert.equal(new Set([await colour(row.first().locator('.finance-out')),await colour(row.nth(36).locator('.finance-in')),await colour(row.first().locator('.record-card-title'))]).size,3,'out, in and the text have their own colours');
   assert.equal(await row.nth(37).locator('.finance-in,.finance-out').count(),0,'a reservation neither came in nor left');
   assert.match(await row.nth(37).innerText(),/يغيّر المتاح فقط/);
   assert.match(await row.nth(38).innerText(),/بلا أثر على الرصيد/);
   // The rest of a movement unfolds in its card, and a reason is text, never HTML.
   await row.first().locator('summary').click();
   assert.match(await row.first().innerText(),/الرصيد قبلها[\s\S]*11,000[\s\S]*المنفّذ/);
   assert.equal(await row.first().locator('b:text-is("طلب قبض")').count(),0);
  }},
catalogue:{
  // Finding 39: picture, name, price, what is available and the edit within reach; the boxes still select.
  answers:{admin_catalogue:{rankings:null,collections:[],tags:[],products:[product(1,{name:LONG+' كريم ليلي'}),product(2,{stock:{on_hand:3,reserved:0}}),
   ...['أحمر','أخضر','أزرق'].map((v,i)=>product(10+i,{name:'منشفة '+v,family_id:id(10),family_name:'منشفة',option_name:'اللون',option_value:v,option_position:i,stock:{on_hand:i*4,reserved:0}})),...many(20,i=>product(20+i))]},admin_availability_overview:{}},
  record:'.cat-lines>.cat-line',count:23,filters:'cat-filters',fields:7,
  async more(page,settle){
   const reset=page.locator('[data-popover="cat-filters"]');await reset.locator('summary').click();await reset.getByRole('button',{name:'مسح الفلاتر'}).click();await reset.locator('.popover-done').click();await settle();
   const row=page.locator('.cat-lines>.cat-line'),text=await row.nth(1).innerText();
   for(const fact of ['منتج 2','100','المتاح 3'])assert.ok(text.includes(fact),'a product says '+fact+': '+text);
   assert.equal(await row.nth(1).locator('img,.cat-line-thumb .icon').count(),1,'a product has its picture');
   const say=()=>page.locator('.cat-lines-all').evaluate(e=>[...document.querySelectorAll('.cat-lines input')].filter(b=>b.checked).length+(e.querySelector('input').checked?' all':''));
   await row.nth(1).locator('.cat-line-pick').click();await settle();
   assert.equal(await say(),'1');assert.match(await page.locator('.bulk-bar').innerText(),/منتج محدد واحد/);
   const acts=page.locator('[data-popover="cat-bulk"]');await acts.locator('summary').click();
   assert.equal(await acts.locator('[data-action="cat-bulk"]:visible').count(),6);assert.equal(await acts.locator('[data-cat-bulk]:visible').count(),3);
   await acts.getByRole('button',{name:'إغلاق'}).click();
   // A family's box takes all its options; its options unfold under it and can leave one by one.
   const family=page.locator('.cat-line-family');
   await family.locator('.cat-line-pick').first().click();await family.locator('.cat-line-more').click();await settle();
   assert.equal(await family.locator('.cat-line-options input:checked').count(),3);
   await family.locator('.cat-line-options .cat-line-pick').first().click();await settle();
   assert.equal(await family.locator('input').first().evaluate(b=>b.indeterminate),true,'part of a family is chosen');
   await page.locator('.cat-lines-all').click();await settle();assert.match(await say(),/ all$/);
   const pick=await row.nth(1).locator('.cat-line-pick').boundingBox(),edit=await row.nth(1).locator('.cat-line-open').boundingBox();
   assert.ok(pick.width>=44&&pick.height>=44&&edit.height>=44,'both targets fit a thumb');
   await row.nth(1).locator('.cat-line-open').click();await settle();
   assert.equal(await page.locator('dialog[open] [name=name]').inputValue(),'منتج 2','the row opens its product');
   await page.keyboard.press('Escape');await settle();
   // The phone's way of seeing the list is its own: a desktop still opens its table.
   await page.setViewportSize({width:1280,height:800});await settle();
   assert.equal(await page.locator('.catalogue-table tbody tr').count()>20,true,'the desktop keeps its table');
  }},
// Finding 55: one compact card for every section with a long list.
 shipping:{answers:SHIPPING,record:'[data-ship-row]',count:14,filters:'ship-filters',fields:4,async more(page,settle){
  const text=await page.locator('[data-ship-row]').first().innerText();
  for(const fact of ['ريم','في الطريق','#101','الشهباء','زاجل','150,000'])assert.ok(text.includes(fact),'a shipment says '+fact+': '+text);
  assert.ok(await page.locator('.ship-tabs').evaluate(e=>e.scrollWidth<=e.clientWidth+1||e.querySelector('[aria-selected=true]').getBoundingClientRect().left>=0));
  await page.locator('[data-ship-row]').first().click();await settle();assert.ok(await page.locator('dialog[open]').isVisible(),'the card opens its order');}},
 'ship-money':{route:'shipping',answers:SHIPPING,open:shipTab('أرصدة الشحن'),record:'[data-ship-row]',count:5},
 'ship-setup':{route:'shipping',answers:SHIPPING,open:shipTab('شركات الشحن'),record:'[data-ship-row]',count:2,async more(page){
  await page.locator('[data-ship-row] summary').click();assert.equal(await page.locator('[data-ship-row][open] [data-action="ship-fees"]').count(),3,'the bands are edited in the card');}},
pickups:{answers:{earnings_admin_pickups:{requests:many(12,pickup),captains:[{id:'c1',name:'سامي'}],provinces:[{id:'p1',name:'دمشق'}],settings:{enabled:true,min:1000,fee:5000},counts:{all:12,pending:4,unassigned:2,paid:4,rejected:4,cancelled:0,pending_amount:400000,pending_net:380000}}},
  record:'[data-pickup-row]',count:12,filters:'pickup-filters',fields:2,async more(page,settle){
  const filters=page.locator('[data-popover="pickup-filters"]');await filters.locator('summary').click();await filters.getByRole('button',{name:'مسح الفلاتر'}).click();await filters.locator('.popover-done').click();await settle();
  const text=await page.locator('[data-pickup-row]').first().innerText();
  for(const fact of ['ريم','#41','دمشق','100,000','الصافي 95,000'])assert.ok(text.includes(fact),'a pickup says '+fact+': '+text);
  await page.locator('[data-pickup-row]').first().click();await settle();assert.ok(await page.locator('dialog[open]').isVisible(),'the card opens its request');}},
 'peer-cash':{answers:PEER('cash'),record:'[data-peer-row]',count:12,filters:'peer-filters',fields:6,async more(page,settle){
  const text=await page.locator('[data-peer-row]').first().innerText();
  for(const fact of ['500,000','كابتن المزة','كابتن كفرسوسة','NC-CASH-81'])assert.ok(text.includes(fact),'a transfer says '+fact+': '+text);
  const tools=page.locator('[data-popover="peer-tools"]');await tools.locator('summary').click();assert.equal(await tools.locator('.pl-menu button:visible').count(),3);}},
 'peer-stock':{answers:PEER('stock'),record:'[data-peer-row]',count:12,filters:'peer-filters',fields:6},
 'peer-requests':{route:'peer-stock',answers:PEER('stock'),async open(page,settle){await page.getByRole('tab',{name:'طلبات التعاون'}).click();await settle();},record:'[data-peer-request]',count:9,filters:'peer-filters',fields:5},
warehouses:{route:'stock',answers:STOCK,open:reread,record:'[data-warehouse-row]',count:6,async more(page){
  // What is about every warehouse waits in two lines above them, and opens in place.
  const count=page.locator('details[data-fold="quick-count"]'),supply=page.locator('details[data-fold="supply"]');
  assert.deepEqual([await count.getAttribute('open'),await supply.getAttribute('open')],[null,null]);assert.match(await supply.locator('summary').innerText(),/لا طلبات مفتوحة/);
  await count.locator('summary').click();assert.ok(await count.getByRole('button',{name:'إيقاف وإخفاء'}).isVisible());
  await supply.locator('summary').click();await supply.getByRole('button',{name:'تقدير التوفر'}).click();assert.ok(await supply.getByRole('button',{name:'تعديل التقدير'}).isVisible(),'it stays open while its tabs are read');}},
 'warehouse-stock':{route:'stock',answers:STOCK,open:inWarehouse(),record:'[data-stock-row]',count:50,filters:'stock-filters',fields:3,async more(page){
  const text=await page.locator('[data-stock-row]').first().innerText();
  for(const fact of ['زيت الأرغان','37','متوفر','NC-0000','الموجود 40','المحجوز 3'])assert.ok(text.includes(fact),'a product says '+fact+': '+text);
  const tools=page.locator('[data-popover="stock-tools"]');await tools.locator('summary').click();assert.equal(await tools.locator('.pl-menu button:visible').count(),2);}},
 'warehouse-movements':{route:'stock',answers:STOCK,open:inWarehouse('movements'),record:'[data-movement-row]',count:30},
 invoices:{answers:STOCK,record:'[data-invoice-row]',count:14,filters:'invoice-filters',fields:3,async more(page,settle){
  const text=await page.locator('[data-invoice-row]').first().innerText();
  for(const fact of ['#101','مستودع المزة','28 تشرين الثاني','4 أصناف','CAP-100'])assert.ok(text.includes(fact),'an invoice says '+fact+': '+text);
  assert.ok(await page.locator('.pl-tools [data-action="invoice-new"]').isVisible());}},
 transfers:{answers:STOCK,record:'[data-transfer-row]',count:14,filters:'transfer-filters',fields:3,async more(page,settle){
  const text=await page.locator('[data-transfer-row]').first().innerText();
  for(const fact of ['مستودع المزة','مناقلة 71','في الطريق 4'])assert.ok(text.includes(fact),'a transfer says '+fact+': '+text);}},
telecom:{answers:TELECOM,record:'.tc-results .record-card',count:50,async more(page,settle){
  const text=await page.locator('.tc-results .record-card').first().innerText();
  for(const fact of ['مريم أحمد العلي','سيريتل كاش','001200','100,000','اختلاف الكلفة'])assert.ok(text.includes(fact),'a transfer says '+fact+': '+text);
  const button=page.locator('[data-tc="filters"]');assert.equal((await button.innerText()).trim(),'فلاتر');await button.click();
  const form=page.locator('.tc-portal dialog[open] .tc-filters');await form.waitFor();
  assert.equal(await form.locator('input:visible,select:visible').count(),6);
  // A wrong range is answered in the window that hides the page, and the keyboard stands on the date.
  await form.locator('[name="from"]').fill('2026-12-20');await form.locator('[name="to"]').fill('2026-12-01');await form.locator('.tc-primary').click();
  const wrong=form.getByRole('alert');assert.ok(await wrong.count()&&await wrong.isVisible(),'the message is not behind the filters');assert.equal(await wrong.innerText(),'تاريخ البداية بعد النهاية.');
  assert.equal(await page.evaluate(()=>document.activeElement.name),'from');for(const name of ['from','to'])await form.locator(`[name="${name}"]`).fill('');
  await form.locator('[name="status"]').selectOption('accept');await form.locator('.tc-primary').click();await settle();
  assert.equal((await button.innerText()).trim(),'فلاتر (1)');
  await page.locator('.tc-results .record-card').first().click();await page.locator('.tc-portal dialog[open]').getByText('تفاصيل التحويل').waitFor();}},
 'telecom-entries':{route:'telecom',answers:TELECOM,async open(page,settle){await page.locator('[data-tc="tab"][data-i="entries"]').click();await settle();},record:'.tc-results .record-card',count:50},
 exchanges:{route:'orders',answers:EXCHANGES,async open(page,settle){await page.locator('[data-action="exchanges"]').first().evaluate(b=>b.click());await page.locator('#exchange-desk .ex-case').first().waitFor();await settle();},
  record:'#exchange-desk .ex-case',count:40,filters:'exchange-filters',fields:3,bar:false,async more(page){
  const text=await page.locator('#exchange-desk .ex-case').first().innerText();
  for(const fact of ['EX-77','#41','ريم أحمد','كريم الترطيب × 2','شحن','وصول منتج خاطئ','المهلة','المتابعة'])assert.ok(text.includes(fact),'a case says '+fact+': '+text);}},
followups:{answers:OPS,record:'[data-ops-followup]',count:20},
 decisions:{tabs:320,answers:OPS,record:'[data-ops-decision]',count:20,async more(page){
  const text=await page.locator('[data-ops-decision]').first().innerText();
  for(const fact of ['#501','السعر','بانتظار الرد','كابتن المزة','زبون مؤجل','خصمًا على المنتج','الرد على الطلب'])assert.ok(text.includes(fact),'a request says '+fact+': '+text);}},
 rounds:{answers:OPS,open:reread,record:'[data-ops-round]',count:20,filters:'round-filters',fields:1,async more(page){
  const text=await page.locator('[data-ops-round]').first().innerText();
  for(const fact of ['#12','كابتن المزة','أُغلقت 29 تشرين الثاني','طلب مسلّم واحد','15,000','العهدة عند الإغلاق','120,000'])assert.ok(text.includes(fact),'a statement says '+fact+': '+text);}},
 versions:{answers:OPS,record:'[data-version-captain]',count:12},
 'captain-requests':{answers:OPS,record:'[data-creq-row]',count:20,filters:'creq-filters',fields:3,async more(page){
  const text=await page.locator('[data-creq-row]').first().innerText();
  for(const fact of ['#1','سامي الخطيب','حوالة بريدية','25,000','إيصال رقم 88','مرفق'])assert.ok(text.includes(fact),'a request says '+fact+': '+text);}},
 incentives:{answers:OPS,record:'[data-inc-row]',count:20,filters:'inc-filters',fields:2,async more(page){
  const text=await page.locator('[data-inc-row]').first().innerText();
  for(const fact of ['سامي الخطيب','الذهبية','91.5','96,000','43 من 47'])assert.ok(text.includes(fact),'a cycle says '+fact+': '+text);}},
 staff:{answers:PEOPLE,async open(page,settle){await page.locator('[data-action="users-role"][data-value="captain"]').click();await settle();},record:'[data-user-row]',count:50,async more(page,settle,mode){
  const card=page.locator('[data-user-row]').first(),text=await card.innerText();
  for(const fact of ['كابتن سامي','0944000001','مستودع المزة','150,000','فعّال'])assert.ok(text.includes(fact),'a captain says '+fact+': '+text);
  // «مسوّقات بلا فريق» is a filter like the others: with nobody left it says so, and one press takes it off.
  mode.answers.admin_user_directory={...PEOPLE.admin_user_directory,role:'marketer',total:2,rows:PEOPLE.admin_user_directory.rows.slice(0,2)};
  mode.answers.admin_marketers_without_team={...PEOPLE.admin_user_directory,role:'marketer',total:0,rows:[]};
  await page.locator('[data-action="users-role"][data-value="marketer"]').click();await settle();
  const alone=page.getByRole('button',{name:'مسوّقات بلا فريق'}),clear=page.getByRole('button',{name:'مسح البحث والفلاتر'}),search=page.locator('#page [data-users-search]');
  for(const word of ['','ريم']){
   await alone.click();await settle();if(word){await search.fill(word);await settle();}
   assert.ok(await clear.count(),'nobody matches'+(word?' with a search':''));await clear.click();await settle();
   assert.deepEqual([await alone.getAttribute('aria-pressed'),await search.inputValue(),await page.locator('[data-user-row]').count()],['false','',2],'the filter is off'+(word?' with its search':''));
  }}},
 teams:{answers:PEOPLE,record:'[data-team-row]',count:50,filters:'team-filters',fields:5,async more(page){
  const text=await page.locator('[data-team-row]').first().innerText();
  for(const fact of ['فريق الشام','#1','SHAM200','20 / 100','سلمى'])assert.ok(text.includes(fact),'a team says '+fact+': '+text);}},
 activity:{answers:PEOPLE,record:'[data-audit-row]',count:50,filters:'audit-filters',fields:4,async more(page){
  const text=await page.locator('[data-audit-row]').first().innerText();
  for(const fact of ['عُدّل فريق الشام بواسطة','admin@example.test','الحقول المتغيرة: اسم الفريق، نسبة المشرفة'])assert.ok(text.includes(fact),'a change says '+fact+': '+text);}},
 // A payment waits here with its three answers beside it, so with a name of two lines it is a little taller.
 rewards:{answers:PEOPLE,open:reread,tallest:180,record:'[data-earn-row]',count:16},
 leadership:{answers:LEADERS,record:'.ld-list [data-ld="open"]',count:20,async more(page,settle){
  const text=await page.locator('.ld-list [data-ld="open"]').first().innerText();
  for(const fact of ['سارة الحلبي','بانتظار القرار','فريق الياسمين','246810','هدى الشامية'])assert.ok(text.includes(fact),'an application says '+fact+': '+text);
  // The third tab is off the screen at first: the row slides, and the open tab is always in sight.
  await page.locator('.ld-tabs').getByRole('tab',{name:'التعيينات والأكواد'}).click();await settle();
  assert.ok(await page.locator('.ld-tabs [aria-selected=true]').evaluate(el=>{const a=el.getBoundingClientRect(),b=el.parentElement.getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1;}),'the open tab is in sight');}},
 'leadership-escalations':{route:'leadership',answers:LEADERS,open:tabOf('.ld-tabs','تصعيدات المشرفات'),record:'.ld-list [data-ld="open"]',count:12,async more(page){
  const text=await page.locator('.ld-list [data-ld="open"]').first().innerText();
  for(const fact of ['#1042','هدى المشرفة','الزبونة تنتظر','بانتظار الرد'])assert.ok(text.includes(fact),'a note says '+fact+': '+text);}},
 'leadership-codes':{route:'leadership',answers:LEADERS,open:tabOf('.ld-tabs','التعيينات والأكواد'),record:'.ld-list [data-ld="open"]',count:12},
 'custody-reconciliation':{answers:CUSTODY,record:'[data-ca-result]',count:20,filters:'custody-filters',fields:1,async more(page){
  const text=await page.locator('[data-ca-result]').first().innerText();
  for(const fact of ['كابتن دمشق','139,290','139,190','-100'])assert.ok(text.replace(/[\u200e\u200f\u2066-\u2069]/g,'').includes(fact)||(fact==='-100'&&/100/.test(text)),'an account says '+fact+': '+text);}},
 'wait-supply':{tabs:390,answers:WAITING,record:'.wsup-card',count:12,async more(page){
  const text=await page.locator('.wsup-card').first().innerText();
  for(const fact of ['كابتن حلب','حلب','كريم الترطيب','5 منتجات'])assert.ok(text.includes(fact),'a draft says '+fact+': '+text);}},
 collections:{route:'catalogue',answers:SHELVES,open:tabOf('[aria-label="أقسام المنتجات"]','المجموعات'),record:'[data-collection-row]',count:12,async more(page){
  const text=await page.locator('[data-collection-row]').first().innerText();
  for(const fact of ['هدايا الشتاء','اختيارات الإدارة','منتجان'])assert.ok(text.includes(fact),'a collection says '+fact+': '+text);}},
 categories:{route:'catalogue',answers:SHELVES,open:async(page,settle)=>{await reread(page,settle);await tabOf('[aria-label="أقسام المنتجات"]','الأصناف')(page,settle);},record:'[data-category-row]',count:12},
 'incentive-settings':{answers:PLAN,record:'[data-incs-captain]',count:20,async more(page,settle){
  const card=page.locator('[data-incs-captain]').first(),text=await card.innerText();
  for(const fact of ['سامي الخطيب','الخطة العامة','لم تُفعَّل بعد','دمشق'])assert.ok(text.includes(fact),'a captain says '+fact+': '+text);
  await card.locator('input').check();await settle();
  await page.getByRole('button',{name:'تفعيل الحوافز (1)'}).waitFor();
  assert.equal(await page.locator('.incs-ladder').isVisible(),false,'the plan waits in one line');
  await page.locator('.incs-plan summary').click();assert.ok(await page.locator('.incs-ladder').isVisible(),'and unfolds with its tiers');
  await page.locator('[data-incs-captain] input').nth(1).check();await settle();await page.getByRole('button',{name:'تفعيل الحوافز (2)'}).waitFor();
  assert.ok(await page.locator('.incs-ladder').isVisible(),'and stays so while another captain is chosen');
  await page.locator('[data-incs-captain] .pl-card-hit').first().click();await page.locator('#sheet').getByText('الباقة البلاتينية').first().waitFor();}},
 profitability:{answers:PROFIT,open:async(page,settle)=>{await page.locator('.profit-tabs').getByRole('button',{name:'المنتجات'}).click();await settle();},record:'.profit-products .record-card',count:20,filters:'profit-filters',fields:18,form:true,async more(page){
  const text=await page.locator('.profit-products .record-card').first().innerText();
  for(const fact of ['كريم الترطيب','80,000','40%','26'])assert.ok(text.includes(fact),'a product says '+fact+': '+text);}},
 'invest-deposits':{route:'investments',answers:INVEST,open:investTab('الإيداعات'),record:'[data-inv-row]',count:20,filters:'inv-deposits-filters',fields:1,async more(page){
  const text=await page.locator('[data-inv-row]').first().innerText();
  for(const fact of ['ريم أحمد','NC-DEP-31','شام كاش','200,000','بانتظار التحقق'])assert.ok(text.includes(fact),'a deposit says '+fact+': '+text);}},
 'invest-wallets':{route:'investments',answers:INVEST,open:investTab('المحافظ'),record:'[data-inv-row]',count:20,async more(page){
  const text=await page.locator('[data-inv-row]').first().innerText();
  for(const fact of ['ريم أحمد','250,000','محجوز','300,000','20,000'])assert.ok(text.includes(fact),'a wallet says '+fact+': '+text);}},
 'invest-positions':{route:'investments',answers:INVEST,open:investTab('المشاركات'),record:'[data-inv-row]',count:20,filters:'inv-positions-filters',fields:1,async more(page){
  const text=await page.locator('[data-inv-row]').first().innerText();
  for(const fact of ['كريم الورد','NC-INV-45','ريم أحمد','300,000','نشطة'])assert.ok(text.includes(fact),'a position says '+fact+': '+text);}},
 'invest-sales':{route:'investments',answers:INVEST,open:investTab('المبيعات'),record:'[data-inv-row]',count:20,filters:'inv-sales-filters',fields:3},
 'club-members':{route:'points',answers:CLUB,open:clubTab('المسوّقات'),record:'[data-member-row]',count:25,tallest:170,narrow:195,async more(page,settle){
  // A long name with a recent activity keeps the common limit; the whole date of a member who has been away (the third one has
  // a debt as well) may add its one line, and nothing more.
  const narrow=page.viewportSize().width<360,rows=await page.locator('[data-member-row]').evaluateAll(l=>l.map(e=>({height:Math.round(e.getBoundingClientRect().height),said:e.innerText})));
  for(const [i,{height,said}] of rows.entries()){const away=[1,2].includes(i);
   assert.match(said,away?/^في \d{1,2} \S+(?: \S+)? \d{4}$/m:/^منذ 29 يوم/m,'the activity of member '+i+': '+said);
   assert.ok(height<=(away?(narrow?195:170):narrow?180:160),'member '+i+' takes '+height+' px');}
  await page.locator('[data-member-row]').nth(1).click({position:{x:60,y:20}});await settle();
  assert.ok(await page.locator('dialog.club-drawer').isVisible(),'the whole card opens the details of the member');}},
 'club-vouchers':{route:'points',answers:CLUB,open:clubTab('القسائم'),record:'[data-voucher]',count:25,narrow:210},
};
// The journeys of the same lists (console-filters-browser.cjs) take the answers from here.
module.exports={SECTIONS};

if(require.main===module)withConsole(async open=>{
 const only=process.env.PHONE_LISTS_ONLY?.split(','),wrong=[];let ran=0;
 for(const viewport of PHONES)for(const [name,s] of Object.entries(SECTIONS)){
  if(only&&!only.includes(name))continue;
  ran++;
  const at=name+' at '+viewport.width;let context;
  try{
   const opened=await open({viewport}),{page,mode,faults,settle}=opened;context=opened.context;
   Object.assign(mode.answers,s.answers);page.setDefaultTimeout(9000);
   await page.evaluate(to=>{location.hash=to;},s.route||name);await settle();
   await s.open?.(page,settle);
   const seen=await look(page,s.record);
   if(process.env.PHONE_LISTS_SAY)console.log(at,JSON.stringify(seen));
   if(process.env.PHONE_LISTS_SHOTS)await page.screenshot({path:process.env.PHONE_LISTS_SHOTS+'/'+name+'-'+viewport.width+'.png'});
   assert.equal(seen.count,s.count,'every record is there');
   assert.ok(seen.end<=seen.bar,'the first record ends at '+seen.end+' px, above the bar at '+seen.bar);
   assert.ok(seen.tallest<=(viewport.width<360&&s.narrow||s.tallest||(viewport.width<360?180:160)),'a record takes '+seen.tallest+' px');
   assert.deepEqual(seen.out,[],'nothing of a record leaves the screen');
   assert.equal(seen.sideways,0,'the page does not scroll sideways');
   // One way to write a day everywhere (console-format.js); the machine's own form is for exported files.
   assert.deepEqual((await page.locator('#page').innerText()).match(/\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}:\d{2})?/g)||[],[],'a date in the form of a machine');
   // The bar holds the only title of the page, whole. The chosen tab and the green button are whole as well.
   assert.deepEqual(await page.evaluate(()=>{
    const title=document.querySelector('.topbar .breadcrumbs b'),out=[];
    if(title.scrollWidth>title.clientWidth+1||title.scrollHeight>title.clientHeight+2)out.push('title: '+title.textContent);
    const whole=e=>{const b=e.getBoundingClientRect();let l=0,r=innerWidth;for(let p=e.parentElement;p&&p.id!=='page';p=p.parentElement){if(getComputedStyle(p).overflowX!=='visible'){const o=p.getBoundingClientRect();l=Math.max(l,o.left);r=Math.min(r,o.right);}}return b.left>=l-1&&b.right<=r+1;};
    for(const e of document.querySelectorAll('#page [role=tab][aria-selected=true],#page .button.primary'))if(e.checkVisibility()&&!e.closest('.record-cards')&&!whole(e))out.push(e.innerText.trim());
    return out;}),[],'cut');
   if(s.tabs===viewport.width){const seen=await page.locator('#page .pl-tools>.segmented [role=tab]').evaluateAll(l=>l.map(e=>{const b=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return b.left>=p.left-1&&b.right<=p.right+1;}));assert.ok(seen.filter(Boolean).length>=2,'two filters are whole beside each other');}
   if(s.filters){
    const fold=page.locator(`details[data-popover="${s.filters}"]`),panel=fold.locator('.popover-panel'),button=fold.locator('summary');
    assert.equal(await fold.count(),1,'one filters button');
    assert.equal((await button.innerText()).trim(),'فلاتر');
    await button.click();
    assert.equal(await panel.locator('select:visible,input:visible').count(),s.fields,'every filter is in the sheet');
    assert.equal(await panel.getByRole('button',{name:'مسح الفلاتر'}).filter({visible:true}).count(),0,'nothing to clear before a filter is on');
    assert.ok(await panel.evaluate(el=>{const b=el.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth;}),'the sheet fits the screen');
    const pick=panel.locator('select:has(option:nth-child(2))').first();
    await pick.selectOption({index:1});await settle();
    if(!s.form)assert.notEqual(await fold.getAttribute('open'),null,'the sheet stays open while a choice is applied');
    await panel.locator('.popover-done').click();await settle();
    assert.equal(await fold.getAttribute('open'),null,'the sheet closes on its results');
    assert.equal((await button.innerText()).trim(),'فلاتر (1)','the button counts what is active');
   }
   await s.more?.(page,settle,mode);
   assert.deepEqual(faults,[],'no page error');
  }catch(error){error.message=at+': '+error.message;wrong.push(error);}
  finally{await context?.close();}
 }
 // A record that opens a form is still a record: who may only read loses the way to the form, not the record.
 const READING=[['categories','catalogue','category:g1'],['captain-requests','captain-requests',null]];
 for(const [name,section,edits] of only?READING.filter(([n])=>only.includes(n)):READING){
  const s=SECTIONS[name],{page,mode,settle,context}=await open({viewport:PHONES[0]});
  try{
   ran++;Object.assign(mode.answers,s.answers,{my_access:{role:'staff',perms:['console:'+section+':read'],is_owner:false},console_section_data:SHELVES.commerce_admin_data});
   await page.goto(page.url().replace(/#.*/,'?reader#'+section));await page.waitForSelector('#page>*');await settle();
   if(edits)await s.open(page,settle);
   assert.equal(await page.locator(s.record).filter({visible:true}).count(),s.count,'reading staff see every record of '+name);
   if(edits)assert.equal(await page.locator(`[data-value="${edits}"]`).filter({visible:true}).count(),0,'and no way to change it');
   else{await page.locator(s.record).first().click();await settle();assert.ok(await page.locator('#sheet[open]').isVisible(),'and open it');
    assert.equal(await page.locator('#sheet :is([data-action="creq-approve"],[data-action="creq-reject"])').filter({visible:true}).count(),0,'without a decision to take');}
  }catch(error){error.message='reading '+name+': '+error.message;wrong.push(error);}
  finally{await context.close();}
 }
 // The small things of a phone: an amount keeps its currency on its line, the time of the figures is read whole, the button
 // of a new record leaves the rows under it while the list is read, no icon stands alone on a row, and a low window (a page
 // read at twice its size) keeps its room for the list.
 const report=PROFIT.admin_profitability_report,SMALL={
  profitability:[{...PROFIT,admin_profitability_report:{...report,unallocated:16000000}}],
  rewards:[PEOPLE],
  investments:[INVEST,async page=>{
   const time=page.locator('.inv-gates-end>small');assert.match(await time.innerText(),/حتى .*\d\d:\d\d/);
   assert.ok(await time.evaluate(e=>{const a=e.getBoundingClientRect(),b=e.closest('.inv-gates').getBoundingClientRect(),c=e.parentElement.querySelector('button').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right&&(a.right<=c.left||a.left>=c.right||a.top>=c.bottom||a.bottom<=c.top);}),'the time of the figures is whole');}],
  'my-goals':[{},async page=>assert.equal(await page.locator('.ga-mark').isVisible(),false,'a lone icon')],
  catalogue:[SECTIONS.catalogue.answers,async(page,settle)=>{
   const add=page.getByRole('button',{name:'منتج جديد'}),wide=(await add.boundingBox()).width;assert.ok(wide>100);
   await page.mouse.wheel(0,600);await settle();assert.ok((await add.boundingBox()).width<=64,'it shortens to its icon');
   await page.mouse.wheel(0,-500);await settle();assert.equal((await add.boundingBox()).width,wide,'and says its name again on the way up');}],
  'incentive-settings':[PLAN,async(page,settle)=>{
   await page.setViewportSize({width:720,height:450});await settle();
   assert.ok(await page.locator('.incs-dock').evaluate(e=>e.getBoundingClientRect().top>=[...document.querySelectorAll('[data-incs-captain]')].at(-1).getBoundingClientRect().bottom-1),'the bar stands under the list, not over it');
   await page.mouse.wheel(0,20000);await settle();
   assert.ok(await page.locator('.incs-dock').evaluate(e=>{const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,hit=document.elementFromPoint(x,y);return b.bottom<=innerHeight&&e.contains(hit);}),'and is reached at its end');}],
 };
 for(const viewport of PHONES)for(const [name,[answers,check]] of Object.entries(SMALL)){
  if(only&&!only.includes(name))continue;ran++;
  const {page,mode,settle,context}=await open({viewport});page.setDefaultTimeout(9000);
  try{
   Object.assign(mode.answers,answers);await reread(page,settle);await page.evaluate(to=>{location.hash=to;},name);await settle();
   assert.deepEqual(await page.evaluate(()=>{const out=[],walk=document.createTreeWalker(document.querySelector('#page'),NodeFilter.SHOW_TEXT);
    for(let n;(n=walk.nextNode());)for(const m of n.data.matchAll(/\d[\d,.]*\s*ل\.س/g)){const r=document.createRange();r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);
     const lines=[...r.getClientRects()].filter(b=>b.width>1);if(lines.length&&(new Set(lines.map(b=>Math.round(b.top/8))).size>1||lines.some(b=>b.left<0||b.right>innerWidth)))out.push(m[0]);}
    return out;}),[],'an amount and its currency on two lines');
   for(const p of await page.locator('#page .panel p').filter({visible:true}).all())assert.ok(await p.evaluate(e=>{const a=e.getBoundingClientRect(),b=e.closest('.panel').getBoundingClientRect(),s=getComputedStyle(e);return b.right-a.right+parseFloat(s.paddingRight)>=8;}),'a text touches the edge of its card');
   await check?.(page,settle);
  }catch(error){error.message=name+' at '+viewport.width+': '+error.message;wrong.push(error);}
  finally{await context.close();}
 }
 // A reading that failed says so alone, with its way to try again: «nothing yet» and a zero are facts nobody has read.
 for(const [name,rpc] of [['pickups','earnings_admin_pickups'],['custody-reconciliation','admin_custody_audit_runs'],['stock','admin_inventory_warehouses']]){
  if(only&&!only.includes(name))continue;ran++;
  const {page,mode,settle,context}=await open({viewport:PHONES[0]});
  try{
   Object.assign(mode.answers,STOCK);await reread(page,settle);mode.fail=r=>r.request().url().endsWith(rpc)?r.fulfill({status:500,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{"message":"boom"}'}):r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(mode.reply(r))});
   await page.evaluate(to=>{location.hash=to;},name);await settle();
   const text=await page.locator('#page').innerText();
   assert.equal(await page.locator('#page [role=alert]').filter({visible:true}).count(),1,'the error stands alone: '+text);
   assert.ok(await page.locator('#page').getByRole('button',{name:'إعادة المحاولة'}).first().isVisible());
   assert.doesNotMatch(text,/بعد(?:\n|$)|(?<!\d)0 ل\.س|^لا طلبات$/m,'nothing is claimed');
   if(name==='pickups')assert.ok(await page.locator('#page [role=alert]').evaluate(e=>e.closest('.panel').getBoundingClientRect().right-e.getBoundingClientRect().right>=10),'the message keeps the padding of its card');
  }catch(error){error.message='a failed reading of '+name+': '+error.message;wrong.push(error);}
  finally{await context.close();}
 }
 for(const error of wrong)console.error(error.message);
 if(wrong.length)throw wrong[0];
 assert.ok(ran,'no section was tried');
 console.log('console phone lists browser: '+Object.keys(SECTIONS).length+' sections at 390 and 320');
}).catch(error=>{console.error(error);process.exit(1);});
