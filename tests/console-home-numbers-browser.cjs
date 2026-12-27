// A number on the home page opens a list of that many: an old search or filter left in the section never narrows it. Home
// once said «63 منتجًا مع نواقص» and opened 11 (finding 40 of the December review).
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const product=(id,name,more)=>({id,name,price:100,price_usd:1,cost:40,max_order_qty:5,active:true,app_published:true,archived_at:null,tags:[],media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:9,reserved:0},...more});
const short={issues:['cover'],status:'published_issues'};
const products=[product('a','زيت',{...short,stock:{on_hand:0,reserved:0}}),product('b','سيروم',short),product('c','ورد',{stock:{on_hand:5,reserved:3}}),product('d','عسل',{active:false,status:'stopped',stock:{on_hand:0,reserved:0}})];
const teams=['الياسمين','الفل','الورد'].map((name,i)=>({id:'t'+i,team_no:i+1,name,code:'A0'+i,join_code:'A0'+i,active:i<2,marketers:1,capacity:100,orders:0}));
const answer=(name,args)=>({
 commerce_admin_data:{categories:[],provinces:[],areas:[],audit:[],teams,memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}},
 commerce_operations_summary:{waiting:[],waiting_count:0,reservations:[]},
 admin_attention:{at:'2026-12-20T10:00:00Z',items:[{id:'not_ready',tone:'amber',count:2,names:'زيت، سيروم',route:'catalogue',filter:{status:'published_issues'}},{id:'low_stock',tone:'red',count:2,names:'زيت، ورد',route:'stock'},{id:'captain_due',tone:'blue',count:1,amount:900,route:'finance'}]},
 admin_products:products,admin_catalogue:{products,collections:[],tags:[]},
 captain_balances:[{captain_id:'c1',name:'سامي',balance:900},{captain_id:'c2',name:'رامي',balance:0}],
 admin_team_directory:(rows=>({rows,total:rows.length,offset:0,limit:50,summary:{teams:3,active:2,near:0,full:0,approved:2,pending:0,capacity:100}}))
  (teams.filter(t=>t.name.includes(args?.p_filters?.search||'')&&(args?.p_filters?.status!=='active'||t.active))),
}[name]??[]);

withConsole(async open=>{
 const {page,mode,settle}=await open();
 mode.fail=route=>{const {pathname}=new URL(route.request().url());return route.fulfill(json(200,answer(pathname.split('/').pop(),route.request().postDataJSON())));};
 const go=async section=>{await page.evaluate(to=>{location.hash=to;},section);await settle();};
 await page.reload();await page.waitForSelector('#page>*');await settle();
 for(const [section,word] of [['catalogue','زيت'],['teams','الياسمين']]){await go(section);await page.locator('#page input[type=search]').first().fill(word);await settle();}
 const opened={};
 for(const [number,rows] of [['مع نواقص','.catalogue-table tbody tr'],['منتجات في التطبيق','.catalogue-table tbody tr'],['المخزون المنخفض ·','.catalogue-table tbody tr'],['فرق فعّالة','.teams-table tbody tr'],['مستحقة على','.finance-table tbody tr']]){
  await go('home');
  const row=page.locator('#page :is(.attention-row,.readiness-item,[data-value=low_stock])').filter({hasText:number}).first(),said=(await row.innerText()).replace(/\s+/g,' ');
  await row.locator('xpath=descendant-or-self::button').first().click();await settle();
  // One and two are written in words: «كابتن واحد»، «منتجان منشوران».
  opened[number]=(/[\u0621-\u064a]ان [\u0621-\u064a]+ان( |$)/.test(said)?2:/ واحدة?( |$)/.test(said)?1:said.match(/(\d+)/)[1])+' → '+await page.locator(rows).count();
 }
 assert.deepEqual(opened,{'مع نواقص':'2 → 2','منتجات في التطبيق':'3 → 3','المخزون المنخفض ·':'2 → 2','فرق فعّالة':'2 → 2','مستحقة على':'1 → 1'},'each number of the home page opens a list of that many');
 console.log('console home numbers browser: each number opens a list of that many, whatever was searched there before');
}).catch(error=>{console.error(error);process.exit(1);});
