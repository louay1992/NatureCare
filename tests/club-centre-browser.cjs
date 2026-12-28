// مركز NatureCare Plus (formerly مركز نادي NatureCare) in the console, against synthetic records and a stubbed backend (no production network). Covers
// each section's main journey: overview, the store (create in the side panel with a live preview, activate, archive with
// a confirmation, duplicate, reorder), the redemption queue, vouchers (manual issue with a summary, cancel and extend),
// members (detail drawer, history, points adjustment with confirmation), the setup sections, loading/empty/error states,
// a 390px phone and reduced motion. CLUB_CENTRE_SHOTS=<dir> saves a screenshot of every state.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
(async()=>{
 const root=path.resolve(__dirname,'..','dist'),shots=process.env.CLUB_CENTRE_SHOTS;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const types={js:'application/javascript',css:'text/css',svg:'image/svg+xml',ttf:'font/ttf'};
 const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;
  if(pathname==='/__club_centre'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/console.css"><link rel="stylesheet" href="/console-feedback.css"></head><body><div id="main" style="padding:24px 16px;max-width:1450px;margin-inline:auto"><div id="club"></div></div><div id="toast"></div></body></html>');return;}
  const f=path.join(root,pathname);res.setHeader('Content-Type',types[f.split('.').pop()]||'application/octet-stream');res.end(await fs.readFile(f));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+server.address().port;
  // fixture: 'full' (records in every list), 'empty' (a new club), 'down' (the programme fails until retried).
  const open=async({fixture='full',section='overview',owner=true,...options}={})=>{
   const page=await browser.newPage({viewport:{width:1440,height:1000},...options}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
   await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await page.goto(origin+'/__club_centre');
   await page.evaluate(async({fixture,section,owner})=>{
    const {createClubCentre}=await import('/console-club-centre.js');
    const day=864e5,now=Date.now(),iso=d=>new Date(now+d*day).toISOString();
    // The points history is grouped by Damascus day, so its times hang from yesterday's noon in Damascus: relative to
    // now, a pair meant for one day split across midnight between 00:00 and 07:12 Damascus and made a fourth group.
    const dam=new Date(now+3*36e5),noon=Date.UTC(dam.getUTCFullYear(),dam.getUTCMonth(),dam.getUTCDate()-1,9),hist=d=>new Date(noon+d*day).toISOString();
    const full=fixture!=='empty';
    const rewards=full?[
     {id:'r1',name:'مجموعة العناية بالبشرة',kind:'product',category:'product',points:1200,quantity:8,active:true,sort_order:1,badge:'featured',product_id:'product-1',ends_at:iso(30),delivery_method:'مع الكابتن',company_cost:45000},
     {id:'r2',name:'رصيد 50,000 ل.س',kind:'cash',category:'cash',points:900,cash:50000,quantity:2,active:true,sort_order:2,badge:'limited',delivery_method:'إلى المحفظة'},
     {id:'r3',name:'حقيبة عرض المنتجات',kind:'gift',category:'sales',points:600,quantity:15,active:false,sort_order:3,badge:'new',delivery_method:'مع الكابتن'},
     {id:'r4',name:'جلسة تصوير للمنتجات',kind:'gift',category:'gift',points:2000,quantity:4,active:true,sort_order:4,ends_at:iso(4),delivery_method:'بالتنسيق'},
     {id:'r6',name:'دفتر ملاحظات المسوّقة',kind:'gift',category:'sales',points:300,quantity:5,active:true,sort_order:6,ends_at:iso(-1),delivery_method:'مع الكابتن'},
     {id:'r5',name:'كوب NatureCare',kind:'gift',category:'gift',points:150,quantity:0,active:false,sort_order:5,archived_at:iso(-10),delivery_method:'مع الكابتن'}]:[];
    const claims=full?[
     {id:'claim-1',state:'pending',stage:'pending',revision:0,request_no:900,reward_name:'مجموعة العناية بالبشرة',marketer:'ليلى حداد',cost:1200,recipient_name:'ليلى حداد',phone:'0933123456',address:'دمشق، المزة، شارع الجلاء',created_at:iso(-4)},
     {id:'claim-2',state:'pending',stage:'pending',revision:0,request_no:901,reward_name:'هدية تحدٍّ',marketer:'رنا خوري',kind:'product',cost:0,recipient_name:'رنا خوري',phone:'0933000111',address:'',created_at:iso(-1)},
     {id:'claim-3',state:'pending',stage:'with_captain',revision:2,request_no:897,reward_name:'حقيبة عرض المنتجات',marketer:'هدى سليمان',cost:600,recipient_name:'هدى',phone:'0944555666',address:'حمص، الإنشاءات',captain:'سامي',created_at:iso(-6)},
     {id:'claim-4',state:'fulfilled',stage:'fulfilled',revision:3,request_no:880,reward_name:'رصيد 50,000 ل.س',marketer:'ميس',kind:'cash',cost:900,created_at:iso(-12)},
     {id:'claim-5',state:'rejected',stage:'rejected',revision:1,request_no:871,reward_name:'كوب NatureCare',marketer:'سلمى',cost:150,created_at:iso(-20)}]:[];
    const goalVouchers=full?[{id:'gv1',code:'NC-7A2F-19C4',marketer:'ليلى حداد',title:'هدف العيد',status:'used',amount:15000,order_no:412,expires_at:iso(10)},{id:'gv2',code:'NC-0B3D-88E1',marketer:'رنا خوري',title:'هدف العيد',status:'active',expires_at:iso(3)}]:[];
    const programme={club_schema:1,claims,tiers:[{id:1,title:'بداية',threshold:0,benefits:'ترحيب'},{id:2,title:'متألقة',threshold:500,benefits:'شحن مجاني مرة شهرياً'},{id:3,title:'محترفة',threshold:1500,benefits:''},{id:4,title:'سفيرة NatureCare',threshold:4000,benefits:''}],
     campaigns:full?[{id:'c1',title:'أسبوع العناية',extra_points:3,active:true,starts_at:iso(-2),ends_at:iso(5),collection_id:'collection-1'}]:[],collections:[{id:'collection-1',name:'العناية'}],
     metrics:full?{earned:18450,available:9320,reserved:1800,redeemed:6150,cost:1250000,late:1,redeemed_30d:900,redeemed_prev_30d:null,claims_by_stage:{pending:2,preparing:0,with_captain:1,fulfilled:1,rejected:1},club_started_at:'2026-12-01T00:00:00Z'}:{earned:0,available:0,reserved:0,redeemed:0,cost:0,late:0},
     cards:[],devices:full?[{marketer:'ليلى حداد',version:'1.3.1',build:'130100',seen_at:iso(-1)},{marketer:'رنا خوري',version:null,seen_at:null}]:[],goal_results:[],voucher_schema:1,voucher_metrics:full?{issued:2,active:1,used:1,expired:0,credited:15000}:{issued:0,active:0,used:0,expired:0,credited:0},vouchers:goalVouchers};
    const progress = offset => ({
     total:51,limit:25,offset,rows:Array.from({length:Math.min(25,51-offset)},(_,i)=>({
      goal_id:'g1',title:'هدف تجريبي',role:'marketer',marketer:'مشاركة '+(offset+i+1),progress:i,target:50,eligible:true,
     })),
    });
    if(fixture==='progress'){
     programme.goal_page={total:51,limit:25,offset:0};
     programme.goal_results=progress(0).rows;
    }
    const tier=(id,title,threshold)=>({id,title,threshold});
    const members=full?[
     {id:'m1',name:'ليلى حداد',phone:'0933123456',status:'approved',team:'فريق دمشق',team_id:'team-1',available:2450,debt:0,tier:tier(3,'محترفة',1500),level_points:2450,active_vouchers:1,last_activity:iso(-1)},
     {id:'m2',name:'رنا خوري',phone:'0933000111',status:'approved',team:'فريق دمشق',team_id:'team-1',available:820,debt:0,tier:tier(2,'متألقة',500),level_points:820,active_vouchers:1,last_activity:iso(-3)},
     {id:'m3',name:'هدى سليمان',phone:'0944555666',status:'suspended',team:'فريق حمص',team_id:'team-2',available:310,debt:12,tier:tier(1,'بداية',0),level_points:90,active_vouchers:0,last_activity:iso(-9)}]:[];
    const vouchers=full?[
     {id:'v1',code:'NC-7A2F-19C4',marketer:'ليلى حداد',member_id:'m1',source:'goal',goal:'هدف العيد',kind:'fixed',value:15000,title:'هدف العيد',status:'used',amount:15000,order_no:412,expires_at:iso(10),used_at:iso(-2)},
     {id:'v2',code:'NC-0B3D-88E1',marketer:'رنا خوري',member_id:'m2',source:'goal',goal:'هدف العيد',kind:'percent',value:10,cap:20000,title:'هدف العيد',status:'active',expires_at:iso(3)},
     {id:'v3',code:'NC-91AA-3C0D',marketer:'هدى سليمان',member_id:'m3',source:'manual',kind:'fixed',value:10000,title:'شكراً لجهدك',reason:'تعويض تأخير',status:'active',expires_at:iso(20)},
     {id:'v4',code:'NC-55E0-AB12',marketer:'ليلى حداد',member_id:'m1',source:'manual',kind:'percent',value:20,cap:null,min_order:100000,title:'قسيمة من NatureCare',reason:'عيد ميلاد',status:'expired',expires_at:iso(-2)}]:[];
    const history=[{at:hist(-0.2),kind:'earned',points:120,title:'طلب #1204',reason:'4 قطع'},{at:hist(-0.3),kind:'adjustment',points:-50,title:'تعديل إداري',reason:'تصحيح طلب مكرر'},{at:hist(-2),kind:'redeemed',points:-1200,title:'مجموعة العناية بالبشرة',ref:'#900'},{at:hist(-2.2),kind:'campaign',points:36,title:'أسبوع العناية'},{at:hist(-40),kind:'expired',points:-80,title:'انتهاء دفعة'}];
    const tables={marketer_programme_settings:[{id:true,level_days:30,validity_days:365}],marketer_rewards:rewards,marketer_sales_goals:[],marketer_home_cards:[]};
    const rewardWheels=fixture==='ranking'?['active','closed','draft'].map((state,i)=>({
     id:'wheel-'+state,state,title:['تحدّي التألّق الشتوي','مهرجان الورد','أيام العناية'][i],
     condition:'orders',threshold:3,starts_at:iso(-12),eligible_from:i===2?null:iso(-10),ends_at:iso(i===1?-1:12),
     spins_per_member:1,prizes:[{kind:'points',label:'نقاط العناية',quantity:100,remaining:57,value:250,points_days:30}]
    })):[];
    if(fixture==='stress'){
     const long='مجموعة العناية الفاخرة بالبشرة والشعر من NatureCare بإصدار الشتاء الخاص للمسوّقات المتميزات في كل المحافظات';
     const person='ليلى عبد الرحمن الحسيني الدمشقية من فريق المزة والمالكي وأبو رمانة';
     for(let i=0;i<5;i++)rewards.push({id:'low'+i,name:long+' '+(i+1),kind:'gift',category:'gift',points:1250+i,quantity:i%3+1,active:true,sort_order:10+i,delivery_method:'مع الكابتن'});
     for(let i=0;i<4;i++)rewards.push({id:'end'+i,name:'عرض منتهٍ بعنوان طويل جداً لاختبار الالتفاف '+(i+1),kind:'gift',category:'sales',points:300,quantity:9,active:true,sort_order:20+i,ends_at:iso(-1-i),delivery_method:'مع الكابتن'});
     for(let i=0;i<6;i++)claims.push({id:'late'+i,state:'pending',stage:'pending',revision:0,request_no:950+i,reward_name:long,marketer:person,cost:12500,recipient_name:person,phone:'0933'+String(100000+i),address:'دمشق، المزة، شارع الجلاء، بناء رقم 12، الطابق الثالث، قرب الحديقة',created_at:iso(-5-i)});
     for(let i=0;i<5;i++)vouchers.push({id:'exp'+i,code:'NC-EX'+i+'0-'+String(1000+i),marketer:person,member_id:'m1',source:'manual',kind:'fixed',value:5000,title:long,reason:'تعويض',status:'active',expires_at:iso(1+i)});
     programme.metrics.claims_by_stage.pending+=6;programme.metrics.late=7;
     members.push({id:'m9',name:person,phone:'0933999999',status:'approved',team:'فريق دمشق الكبير للمسوّقات المتميزات',team_id:'team-1',available:123456,debt:0,tier:tier(4,'سفيرة NatureCare',4000),level_points:9000,active_vouchers:5,last_activity:iso(-1)});
    }
    window.clubCalls=[];window.fail={programme:fixture==='down'?1:0,members:0,issue:0,vouchers:fixture==='legacy'};window.delay=0;
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const backend={read:async name=>structuredClone(tables[name]??[]),
     rpc:async(name,args)=>{window.clubCalls.push([name,structuredClone(args??null)]);await sleep(window.delay);
      if(name==='admin_marketer_programme'){if(window.fail.programme>0){window.fail.programme--;throw Error('تعذّر الاتصال بالخادم.');}return structuredClone(programme);}
      if(name==='admin_club_goal_page'){
       if(window.fail.progress){window.fail.progress=false;throw Error('timeout');}
       if(window.fail.denied)throw Error('غير مسموح');
       return progress(args.p_offset);
      }
      if(name==='admin_reward_wheels')return structuredClone(rewardWheels);
      if(name==='admin_wheel_leaderboard'){
       if(window.fail.boardDenied){window.fail.boardDenied=false;throw Error('غير مسموح');}
       if(window.fail.board){window.fail.board=false;throw Error('failed');}
       const offset=args.p_offset,limit=20,tied=args.p_campaign==='wheel-closed';
       const entries=Array.from({length:window.fail.emptyBoard&&tied?0:22},(_,i)=>{
        const rank=i<2?i+1:i<4?(tied?2:3):5,opportunities=10-rank;
        const awards=i===0?[{label:'قسيمة توصيل',count:2},{label:'نقاط العناية',count:5},{label:'مجموعة الورد',count:1}]:
         i===2?[{label:'زيت اللوز',count:2}]:i===20?[{label:'<img src=x>',count:1}]:i===1?[{label:'رصيد مالي',count:4}]:[];
        return {rank,grade:opportunities*100,name:i===2?null:['ليلى','هدى','سمر','ريما'][i]??'نور',opportunities,
         spins:i<2?opportunities-1:i===2?2:1,paid:awards.reduce((n,a)=>n+a.count,0),awards};
       });
       return {offset,limit,total:entries.length,eligible_from:iso(-10),podium:entries.slice(0,3),rows:entries.slice(offset,offset+limit)};
      }
      if(name==='admin_reward_wheel_create'){
       if(!owner)throw Error('صلاحية المالك مطلوبة');
       const existing=rewardWheels.find(w=>w.operation===args.p_config.operation);
       if(existing)return existing.id;
       const c=structuredClone(args.p_config),id='wheel-1';
       rewardWheels.push({...c,id,state:'draft',prizes:c.prizes.map((p,i)=>({...p,id:`prize-${i}`,remaining:p.quantity}))});
       if(window.fail.wheelReply)throw Error('انقطع الاتصال بعد حفظ المسودة.');
       return id;
      }
      if(name==='admin_reward_wheel_set_state'){
       if(!owner)throw Error('صلاحية المالك مطلوبة');
       rewardWheels.find(w=>w.id===args.p_campaign).state=args.p_state;
       return null;
      }
      if(name==='club_reward_action'){const c=programme.claims.find(x=>x.id===args.p_claim);if(args.p_revision!==c.revision)throw Error('تغيّر الطلب. حدّثي الصفحة.');if(args.p_recipient)Object.assign(c,{recipient_name:args.p_recipient.name,phone:args.p_recipient.phone,address:args.p_recipient.address});
       c.stage=args.p_action==='prepare'?'preparing':args.p_action==='dispatch'?'with_captain':'rejected';if(c.stage==='rejected')c.state='rejected';c.revision++;c.captain='سامي';return {ok:true};}
      if(name==='admin_club_members'){if(window.fail.members>0){window.fail.members--;throw Error('تعذّر تحميل المسوّقات.');}if(args.p_limit<1||args.p_limit>200)throw Error('حدود الصفحة غير صالحة');const q=(args.p_query||'').trim();const rows=members.filter(m=>(!q||m.name.includes(q)||m.team.includes(q)||m.phone.includes(q))&&(!args.p_team||m.team_id===args.p_team));return {total:rows.length,offset:args.p_offset,limit:args.p_limit,rows:structuredClone(rows.slice(args.p_offset,args.p_offset+args.p_limit))};}
      if(name==='admin_club_member'){const m=members.find(x=>x.id===args.p_marketer);return {member:{id:m.id,name:m.name,phone:m.phone,status:m.status,team_id:m.team_id,team:m.team},summary:{available:m.available,reserved:120,earned:5200,reversed:40,redeemed:2600,expired:80,expiring_30:35,next_expiry:iso(20),adjusted_in:150,adjusted_out:30,debt:m.debt,expected:25,vouchers_active:1,vouchers_credited:15000,level_days:30,level_points:m.level_points,tier:m.tier,next_tier:{id:4,title:'سفيرة NatureCare',threshold:4000,gap:4000-m.level_points}},vouchers:structuredClone(vouchers.filter(v=>v.member_id===m.id)),history:structuredClone(history)};}
      if(name==='admin_club_adjust_points'){if(!args.p_operation)throw Error('محاولة غير صالحة');const m=members.find(x=>x.id===args.p_marketer);if(window.adjustRace>0){window.adjustRace--;throw Error('الرصيد المتاح أقل من النقاط المطلوب خصمها');}if(args.p_points<0&&-args.p_points>m.available)throw Error('الرصيد المتاح أقل من النقاط المطلوب خصمها');const applied=Math.abs(args.p_points),debt=0;m.available+=args.p_points;m.level_points=Math.max(0,m.level_points+args.p_points);m.tier=[tier(1,'بداية',0),tier(2,'متألقة',500),tier(3,'محترفة',1500),tier(4,'سفيرة NatureCare',4000)].filter(t=>m.level_points>=t.threshold).at(-1);history.unshift({at:new Date().toISOString(),kind:'adjustment',points:args.p_points,amount:null,title:args.p_points<0?'خصم نقاط من الإدارة':'إضافة نقاط من الإدارة',reason:args.p_reason,ref:'adj',order_no:null});return {adjustment_id:'adj',points:args.p_points,expires_at:args.p_expires_at,applied,debt_added:debt,available:m.available,debt:m.debt};}
      if(name==='admin_club_vouchers'){if(window.fail.vouchers)throw Error('Could not find the function public.admin_club_vouchers in the schema cache');const q=(args.p_query||'').trim();const base=vouchers.filter(v=>(!q||v.code.includes(q)||v.marketer.includes(q))&&(!args.p_source||v.source===args.p_source));const rows=base.filter(v=>!args.p_status||v.status===args.p_status);const count=s=>base.filter(v=>v.status===s).length;return {total:rows.length,offset:args.p_offset,limit:args.p_limit,metrics:{issued:base.length,active:count('active'),used:count('used'),expired:count('expired'),cancelled:count('cancelled'),credited:base.filter(v=>v.status==='used').reduce((s,v)=>s+Number(v.amount||0),0),outstanding_fixed:base.filter(v=>v.status==='active'&&v.kind==='fixed').reduce((s,v)=>s+Number(v.value||0),0),manual:base.filter(v=>v.source==='manual').length,goal:base.filter(v=>v.source==='goal').length},rows:structuredClone(rows.slice(args.p_offset,args.p_offset+args.p_limit))};}
      if(name==='admin_club_issue_vouchers'){if(!args.p_operation)throw Error('محاولة غير صالحة');if(window.fail.issue>0){window.fail.issue--;throw Error('تعذّر إصدار القسائم.');}if(window.issuedOps?.[args.p_operation])return {...window.issuedOps[args.p_operation],replayed:true};const ids=[...new Set([...args.p_marketers,...members.filter(m=>args.p_team&&m.team_id===args.p_team&&m.status==='approved').map(m=>m.id)])];if(!ids.length)throw Error('اختاري مسوّقة واحدة على الأقل');const issued=ids.map((id,i)=>({id:'nv'+i,code:'NC-NEW0-'+String(1000+i),marketer_id:id}));for(const x of issued){const m=members.find(y=>y.id===x.marketer_id);vouchers.unshift({id:x.id,code:x.code,marketer:m?.name,member_id:x.marketer_id,source:'manual',kind:args.p_kind,value:args.p_value,cap:args.p_cap,min_order:args.p_min_order,title:args.p_title||'قسيمة من NatureCare',reason:args.p_reason,status:'active',expires_at:args.p_expires_at});}const result={issued,count:issued.length};(window.issuedOps??={})[args.p_operation]=result;return result;}
      if(name==='admin_club_voucher_action'){if(!args.p_operation)throw Error('محاولة غير صالحة');const v=vouchers.find(x=>x.id===args.p_voucher);if(args.p_action==='cancel'){if(!args.p_reason)throw Error('اكتبي سبب الإلغاء');Object.assign(v,{status:'cancelled',state:'cancelled',cancel_reason:args.p_reason});}else{if(Date.parse(args.p_expires_at)<=Date.parse(v.expires_at))throw Error('اختاري تاريخاً بعد الصلاحية الحالية وبعد ساعة من الآن، وخلال سنتين');Object.assign(v,{expires_at:args.p_expires_at,status:'active'});}return {voucher:structuredClone(v)};}
      if(name==='admin_club_reorder_rewards'){const all=tables.marketer_rewards;const rest=all.filter(r=>!args.p_ids.includes(r.id)).sort((a,b)=>a.sort_order-b.sort_order);const order=[...args.p_ids.map(id=>all.find(r=>r.id===id)),...rest];order.forEach((r,i)=>{r.sort_order=(i+1)*10;});return order.map(r=>({id:r.id,sort_order:r.sort_order}));}
      if(name==='admin_club_duplicate_reward'){if(!args.p_operation)throw Error('محاولة غير صالحة');const r=tables.marketer_rewards.find(x=>x.id===args.p_id);const copy={...r,id:'copy-'+r.id,name:r.name+' (نسخة)',active:false,archived_at:null,sort_order:r.sort_order+1};tables.marketer_rewards.push(copy);return {reward:copy};}
      if(name==='admin_club_archive_reward'){const r=tables.marketer_rewards.find(x=>x.id===args.p_id);Object.assign(r,{archived_at:args.p_archived?new Date().toISOString():null,active:false});return {reward:structuredClone(r)};}
      throw Error('unknown rpc '+name);},
     client:{from:table=>({upsert:async row=>{window.clubCalls.push([table,structuredClone(row)]);await sleep(window.delay);const list=tables[table]??(tables[table]=[]);const i=list.findIndex(x=>x.id===row.id);if(i>=0)list[i]={...list[i],...row};else list.push(row);if(table==='marketer_point_campaigns'){const j=programme.campaigns.findIndex(x=>x.id===row.id);if(j>=0)programme.campaigns[j]=row;else programme.campaigns.push(row);}return {error:null};}})}};
    const data={provinces:[{id:'pr1',name:'دمشق',active:true}],products:[{id:'product-1',name:'سيروم الورد',active:true}],teams:[{id:'team-1',name:'فريق دمشق',active:true},{id:'team-2',name:'فريق حمص',active:true}],captains:[{id:'captain-1',name:'سامي',active:true}],
     salesResults:{rewards:full?[{name:'ليلى حداد',role:'marketer',points:2450},{name:'رنا خوري',role:'marketer',points:820},{name:'سعاد',role:'supervisor',points:610},{name:'هدى سليمان',role:'marketer',points:310}]:[]}};
    try{localStorage.clear();}catch{}
    const {createMessages}=await import('/console-feedback.js');
    window.club=createClubCentre({backend,notify:createMessages().notify,data:()=>data,section,canManageRewardWheels:()=>owner,verifyOwner:async()=>{
     window.ownerChecks=(window.ownerChecks??0)+1;return !window.fail.ownerCheck;
    }});window.club.mount(document.querySelector('#club'));
   },{fixture,section,owner});
   return {page,errors,club:page.locator('#club'),drawer:page.locator('dialog.club-drawer'),confirm:page.locator('dialog.club-confirm'),toast:page.locator('#toast .nc-message')};
  };
  const shot=async(page,name,{full=true}={})=>{if(!shots)return;if(full)await page.evaluate(()=>window.scrollTo(0,0));// a sticky bar would otherwise sit mid-page in a full capture
  await page.waitForTimeout(450);await page.screenshot({path:path.join(shots,name+'.png'),fullPage:full});};
  const calls=(page,name)=>page.evaluate(n=>window.clubCalls.filter(x=>x[0]===n).map(x=>x[1]),name);
  const tab=(club,name)=>club.getByRole('navigation',{name:'أقسام NatureCare Plus'}).getByRole('button',{name,exact:true});

  // 1. Overview: KPIs with a qualifying line, one warning tile, the claims bar, attention items.
  let {page,errors,club,drawer,confirm,toast}=await open();
  await club.getByRole('heading',{name:'NatureCare Plus',level:1,exact:true}).waitFor();
  // The NatureCare Plus mark: the console's leaf mark and wordmark with «Plus» above, hidden from screen readers (the
  // heading carries the name). Its entrance plays on the first attachment only; a repaint shows it settled.
  const mark=club.locator('[data-plus-mark]');
  assert.equal(await mark.getAttribute('aria-hidden'),'true');
  assert.deepEqual(await mark.evaluate(m=>[m.querySelector('small').textContent,m.querySelector('b').textContent,!!m.querySelector('.brand-mark svg'),getComputedStyle(m.querySelector('.plus-word')).direction]),['Plus','NatureCare',true,'ltr']);
  assert.ok(await mark.evaluate(m=>{const r=n=>m.querySelector(n).getBoundingClientRect();return r('small').bottom<=r('b').top+1&&Math.abs(r('small').right-r('b').right)<2&&r('.brand-mark').left>=r('b').right;}),
   'the leaf mark leads as in the sidebar logo, and «Plus» sits above the wordmark at its end beside the mark');
  assert.equal(await mark.evaluate(m=>m.classList.contains('is-entering')),true);
  await page.evaluate(()=>window.club.mount(document.querySelector('#club')));
  assert.equal(await mark.evaluate(m=>m.classList.contains('is-entering')),false,'a repaint does not replay the entrance');
  // Known totals for this fixture, worked out by hand: available 9,320 of 18,450 earned; redeemed in 30 days 900 from the
  // server's redeemed_30d, no previous window (the club started 1 December: redeemed_prev_30d is null, shown as «—»); 2 claims waiting, 3 open, 1 late (#900, 4 days); 2 active vouchers, 10,000 ل.س
  // outstanding, 1 expiring within 7 days (NC-0B3D-88E1); 3 live offers, 1 with 3 or fewer left (رصيد 50,000), 1 active
  // offer past its window (دفتر ملاحظات). Four problems in all.
  await club.locator('.club-kpi').first().waitFor();await page.waitForFunction(()=>document.querySelector('.club-money'));
  const kpi=async label=>(await club.locator('.club-kpi',{hasText:label}).innerText()).replace(/\s+/g,' ');
  assert.equal(await club.locator('.club-kpi').count(),5,'five numbers answer the question');
  assert.match(await kpi('النقاط المتاحة'),/9,320 من 18\.5 ألف مكتسبة/);
  assert.equal(await club.locator('.club-kpi',{hasText:'النقاط المتاحة'}).locator('[title*="18,450"]').count(),1,'compact on the card, exact in the tooltip');
  assert.match(await kpi('مستبدلة · 30 يومًا'),/900 — قبلها/,'no fake zero for a window before the club');
  assert.match(await kpi('طلبات بانتظار التجهيز'),/2 المفتوحة 3 المتأخرة 1$/);
  assert.match(await kpi('القسائم الفعّالة'),/2 10 آلاف ل\.س لم تُستخدم 1 تنتهي خلال أسبوع$/);
  assert.match(await kpi('عروض تقارب النفاد'),/1 من 3 عروض 1 يقارب النفاد 1 انتهت مدته$/);
  assert.equal(await club.locator('.club-kpi .club-flag-row, .club-kpi [data-club-act]:not([data-club-act="attention"])').count(),0,'tiles carry counts, the list carries the actions');
  assert.equal(await club.locator('.club-segments i').count(),4);assert.match(await club.locator('.club-ov-stage h2').innerText(),/5/,'the stage total comes from claims_by_stage');
  assert.equal(await club.locator('.club-attention li[data-attention]').count(),4,'every problem rule fires once');
  assert.deepEqual(await club.locator('.club-attention li[data-attention]').evaluateAll(rows=>rows.map(r=>r.dataset.attention+':'+r.querySelector('.club-flag').textContent.trim()+':'+r.querySelector('button').textContent.trim())),
   ['claim:منذ 4 أيام:مراجعة الطلب','low:متبقٍّ 2:تعديل الكمية','ended:انتهى '+await page.evaluate(()=>new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',day:'numeric',month:'long'}).format(new Date(Date.now()-864e5)))+':أرشفة','voucher:بعد 3 أيام:تمديد']);
  // An amber count opens its rows in the list (filtered), with focus on the list.
  await club.locator('.club-kpi',{hasText:'عروض تقارب النفاد'}).getByRole('button',{name:/يقارب النفاد/}).click();
  assert.deepEqual(await club.locator('.club-attention li[data-attention]').evaluateAll(r=>r.map(x=>x.dataset.attention)),['low']);
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'club-attention-title');
  await club.locator('.club-attention-panel').getByRole('button',{name:'عرض الكل'}).click();await page.waitForFunction(()=>document.querySelectorAll('.club-attention li[data-attention]').length===4);
  assert.equal(await club.locator('.club-body').evaluate(b=>/[٠-٩]/.test(b.innerText)),false,'Latin digits only');
  assert.equal(await club.locator('.club-segments i').count(),4,'one segment per stage with claims');
  // Wordless: no sentence on the overview outside tooltips (only names, numbers, units, short baselines and verbs).
  const words=await club.locator('.club-body').evaluate(b=>[...b.querySelectorAll('p,small,span,h2,h3,strong,b,li>div')].filter(e=>!e.closest('details,.club-empty')&&e.children.length===0).map(e=>e.textContent.trim()).filter(t=>t.split(/\s+/).length>6));
  assert.deepEqual(words,[],'no sentences on the overview');
  await club.getByText('عرض كجدول').click();await club.locator('.club-table-toggle table').waitFor();
  assert.equal(await tab(club,'طلبات الاستبدال').innerText().then(t=>/2/.test(t)),true,'the pending count rides on the tab');
  await shot(page,'01-overview-1440');
  await page.setViewportSize({width:1024,height:900});await shot(page,'01-overview-1024');await page.setViewportSize({width:1440,height:1000});

  // 2. Store: visual cards, filters, search with a useful empty state, create in the side panel with a live preview.
  await tab(club,'متجر النقاط').click();
  await club.locator('.club-offer').first().waitFor();
  assert.equal(await club.locator('.club-offer').count(),5,'archived offers stay out of the default view');
  assert.match(await club.locator('.club-offer[data-offer="r6"]').innerText(),/انتهت مدته/);
  assert.equal(await club.locator('.club-offer[data-offer="r6"] .club-switch-state').innerText(),'مفعّل · خارج الفترة','the switch words agree with the badge');
  assert.equal(await club.locator('.club-offer[data-offer="r1"] .club-word').innerText(),'مميّز');
  assert.match(await club.locator('.club-offer[data-offer="r2"] .club-stock').innerText(),/متبقٍّ 2/);
  assert.equal(await club.locator('.club-offer[data-offer="r2"] .club-stock.low').count(),1,'low stock is flagged with text and an icon');
  await shot(page,'02-store-1440');
  await club.getByRole('searchbox',{name:'بحث في العروض'}).fill('لا يوجد');
  await club.getByText('لا نتائج مطابقة',{exact:true}).waitFor();
  assert.equal(await club.getByRole('searchbox',{name:'بحث في العروض'}).evaluate(e=>e===document.activeElement),true,'typing keeps focus in the search');
  await club.getByRole('button',{name:'مسح البحث والفلاتر',exact:true}).click();
  await club.getByRole('button',{name:/^مؤرشفة/}).click();await club.locator('.club-offer[data-offer="r5"]').waitFor();assert.equal(await club.locator('.club-offer').count(),1);
  await club.getByRole('button',{name:/^الكل/}).click();
  const opener=club.getByRole('button',{name:'عرض جديد',exact:true});
  await opener.click();
  const form=drawer.locator('[data-programme-form="reward"]');await form.waitFor();
  assert.equal(await drawer.evaluate(d=>d.open&&d.contains(document.activeElement)),true,'focus moves into the side panel');
  await form.getByLabel('اسم العرض',{exact:true}).fill('مجموعة السفر');
  await drawer.locator('.club-phone-card').getByText('مجموعة السفر',{exact:true}).waitFor();
  assert.equal(await form.getByLabel('مبلغ جائزة الرصيد (ل.س)',{exact:true}).isVisible(),true,'cash amount shows for a cash offer');
  await form.getByLabel('نوع الجائزة',{exact:true}).selectOption('product');
  assert.equal(await form.getByLabel('مبلغ جائزة الرصيد (ل.س)',{exact:true}).isVisible(),false,'progressive disclosure');
  await form.getByLabel('منتج الجائزة',{exact:true}).selectOption('product-1');
  await form.getByLabel('قسم المتجر',{exact:true}).selectOption('sales');await form.getByLabel('شارة العرض',{exact:true}).selectOption('new');
  await form.getByLabel('تكلفة النقاط',{exact:true}).fill('');
  await drawer.getByRole('button',{name:'حفظ العرض',exact:true}).click();
  await form.locator('.club-field-error',{hasText:'هذا الحقل مطلوب.'}).waitFor();
  assert.equal(await form.getByLabel('تكلفة النقاط',{exact:true}).evaluate(e=>e===document.activeElement&&e.getAttribute('aria-invalid')==='true'),true,'the error sits next to its field');
  await form.getByLabel('تكلفة النقاط',{exact:true}).fill('750');
  await drawer.locator('.club-phone-points').getByText('750 نقطة').waitFor();
  await form.getByLabel('إتاحة العرض').check();
  await shot(page,'03-store-editor-1440',{full:false});
  await drawer.getByRole('button',{name:'حفظ العرض',exact:true}).click();
  await toast.getByText('أُضيف «مجموعة السفر» إلى المتجر.',{exact:true}).waitFor();
  const saved=(await calls(page,'marketer_rewards')).at(-1);
  assert.deepEqual([saved.name,saved.kind,saved.category,saved.badge,saved.points,saved.active,saved.product_id,saved.cash],['مجموعة السفر','product','sales','new',750,true,'product-1',0]);
  assert.equal('sort_order' in saved||'archived_at' in saved,false,'the server places new offers last and owns archiving');
  await page.waitForFunction(()=>!document.querySelector('dialog.club-drawer').open);
  assert.equal(await opener.evaluate(e=>e===document.activeElement),true,'focus returns to the opener');
  // Escape closes; dirty edits ask first.
  await club.locator('.club-offer[data-offer="r3"]').getByRole('button',{name:'تعديل حقيبة عرض المنتجات',exact:true}).click();await form.waitFor();
  await form.getByLabel('اسم العرض',{exact:true}).fill('حقيبة عرض جديدة');await page.keyboard.press('Escape');
  await confirm.getByRole('heading',{name:'تجاهل التعديلات؟'}).waitFor();await confirm.getByRole('button',{name:'تجاهل التعديلات',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('dialog.club-drawer').open);
  // Activate from the card, archive with a confirmation that names the offer, duplicate, reorder.
  await club.locator('.club-offer[data-offer="r3"] .club-switch input').check();
  await toast.getByText('«حقيبة عرض المنتجات» معروض الآن في المتجر.',{exact:true}).waitFor();
  assert.equal((await calls(page,'marketer_rewards')).at(-1).active,true);
  await club.locator('.club-offer[data-offer="r4"] summary').click();await club.locator('.club-offer[data-offer="r4"]').getByRole('button',{name:'أرشفة العرض'}).click();
  await confirm.getByRole('heading',{name:'أرشفة «جلسة تصوير للمنتجات»؟'}).waitFor();await confirm.getByRole('button',{name:'رجوع',exact:true}).click();
  assert.equal((await calls(page,'marketer_rewards')).at(-1).id,'r3','keeping it changes nothing');
  await club.locator('.club-offer[data-offer="r4"] summary').click();await club.locator('.club-offer[data-offer="r4"]').getByRole('button',{name:'أرشفة العرض'}).click();await confirm.getByRole('button',{name:'أرشفة العرض',exact:true}).click();
  await toast.getByText('أُرشف «جلسة تصوير للمنتجات» واختفى من متجر المسوّقات.',{exact:true}).waitFor();assert.deepEqual((await calls(page,'admin_club_archive_reward')).at(-1),{p_id:'r4',p_archived:true});
  await club.locator('.club-offer[data-offer="r4"]').waitFor({state:'detached'});
  await club.locator('.club-offer[data-offer="r1"] summary').click();await club.locator('.club-offer[data-offer="r1"]').getByRole('button',{name:'تكرار العرض'}).click();
  await toast.getByText('نُسخ «مجموعة العناية بالبشرة» كمسودة بعده مباشرة.',{exact:true}).waitFor();const dup=(await calls(page,'admin_club_duplicate_reward')).at(-1);assert.equal(dup.p_id,'r1');assert.match(dup.p_operation,/^[0-9a-f-]{36}$/);
  await club.locator('.club-offer[data-offer="copy-r1"]').waitFor();
  await club.locator('.club-offer[data-offer="r2"] summary').click();await club.locator('.club-offer[data-offer="r2"]').getByRole('button',{name:'نقل للأمام'}).click();
  await toast.getByText('حُفظ ترتيب المتجر.',{exact:true}).waitFor();
  assert.deepEqual((await calls(page,'admin_club_reorder_rewards')).at(-1).p_ids.slice(0,2),['r2','r1']);
  await club.locator('.club-offer[data-offer="r3"]').dragTo(club.locator('.club-offer[data-offer="r2"]'));
  await page.waitForFunction(()=>window.clubCalls.filter(x=>x[0]==='admin_club_reorder_rewards').length===2);
  assert.equal((await calls(page,'admin_club_reorder_rewards')).at(-1).p_ids[0],'r3','drag to reorder');
  // Points validity.
  await club.getByLabel('عدد أيام الصلاحية',{exact:true}).fill('180');await club.getByRole('button',{name:'حفظ الصلاحية',exact:true}).click();
  await toast.getByText('تنتهي النقاط الجديدة بعد 180 يومًا.',{exact:true}).waitFor();assert.equal((await calls(page,'marketer_programme_settings')).at(-1).validity_days,180);

  // 3. Redemption queue: grouped by stage, filters and search, the decision flow, a confirmed cancellation.
  await tab(club,'طلبات الاستبدال').click();
  const c1=club.locator('article[data-claim="claim-1"]'),c2=club.locator('article[data-claim="claim-2"]');
  await c1.waitFor();assert.deepEqual(await club.locator('.club-group-title').allInnerTexts().then(t=>t.map(x=>x.replace(/\s+/g,' ').trim())),['قيد المراجعة 2','مع الكابتن 1']);
  await c1.getByText('متأخر').waitFor();
  assert.equal(await club.locator('.club-claim-panel').count(),0,'claims start as one-line rows');
  await c1.getByRole('button',{name:'تجهيز',exact:true}).click();assert.equal(await c1.getByRole('button',{name:'تجهيز',exact:true}).getAttribute('aria-expanded'),'true');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.club_act??document.activeElement?.dataset.clubAct),'toggle-claim','focus stays on the disclosure');
  await shot(page,'04-claims-1440');
  await c1.getByRole('button',{name:'تجهيز وإسناد الجائزة',exact:true}).click();
  await c1.locator('.club-field-error',{hasText:'اختيار الكابتن'}).waitFor();
  await c1.getByLabel('كابتن ومستودع التجهيز',{exact:true}).selectOption('captain-1');await c1.getByRole('button',{name:'تجهيز وإسناد الجائزة',exact:true}).click();
  await c1.getByRole('button',{name:'تسليمها للكابتن',exact:true}).waitFor();assert.equal((await calls(page,'club_reward_action')).at(-1).p_captain,'captain-1');
  await toast.getByText('أُسندت الجائزة للتجهيز.',{exact:true}).waitFor();
  await c2.getByRole('button',{name:'تجهيز',exact:true}).click();assert.equal(await club.locator('.club-claim-panel').count(),1,'one claim open at a time');
  await c2.getByText('لا يوجد عنوان استلام لهذا الطلب. يلزم إدخال بيانات المستلمة قبل التجهيز.',{exact:true}).waitFor();
  await c2.getByRole('button',{name:'إلغاء ورد النقاط',exact:true}).click();
  await confirm.getByRole('heading',{name:'إلغاء طلب #901؟'}).waitFor();await confirm.getByRole('button',{name:'رجوع',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('dialog.club-confirm').open);
  assert.equal((await calls(page,'club_reward_action')).length,1,'keeping the claim sends nothing');
  await club.getByRole('searchbox',{name:'بحث في الطلبات'}).fill('0944');
  await page.waitForFunction(()=>document.querySelectorAll('article.club-claim').length===1);await club.locator('article[data-claim="claim-3"]').waitFor();
  await club.getByRole('searchbox',{name:'بحث في الطلبات'}).fill('');
  await club.getByRole('button',{name:/^تم الاستلام/}).click();await club.locator('article[data-claim="claim-4"]').waitFor();assert.equal(await club.locator('article.club-claim').count(),1);

  // 4. Vouchers: metrics, filters, manual issue with a summary and success, then cancel and extend.
  await tab(club,'القسائم').click();
  await club.locator('li[data-voucher="v3"]').waitFor();
  assert.match(await club.locator('.club-mini-kpis').innerText(),/صدرت\s*4/);
  assert.equal(await club.getByRole('button',{name:/^منتهية/}).innerText().then(t=>t.replace(/\s+/g,'')),'منتهية1','metrics label the status chips');
  await club.getByRole('button',{name:/^فعّالة/}).click();
  await page.waitForFunction(()=>window.clubCalls.filter(x=>x[0]==='admin_club_vouchers').at(-1)[1].p_status==='active');await club.locator('li[data-voucher="v1"]').waitFor({state:'detached'});
  await club.getByRole('combobox',{name:'المصدر'}).selectOption('manual');
  await page.waitForFunction(()=>window.clubCalls.filter(x=>x[0]==='admin_club_vouchers').at(-1)[1].p_source==='manual');
  await club.getByRole('combobox',{name:'المصدر'}).selectOption('');await club.getByRole('button',{name:/^الكل/}).click();
  await club.locator('li[data-voucher="v1"]').waitFor();
  assert.deepEqual(await club.locator('.club-body button').evaluateAll(b=>b.filter(x=>x.offsetParent&&!x.classList.contains('club-code-chip')&&x.getBoundingClientRect().height<43.5).map(x=>x.textContent.trim())),[],'44px targets');
  await shot(page,'05-vouchers-1440');
  await club.getByRole('button',{name:'إصدار قسيمة',exact:true}).first().click();
  const issue=drawer.locator('[data-club-form="issue"]');await issue.waitFor();
  await drawer.getByRole('button',{name:'مراجعة الإصدار',exact:true}).click();
  await issue.locator('.club-field-error').first().waitFor();
  await issue.getByLabel('فريق كامل').check();await issue.getByLabel('الفريق',{exact:true}).selectOption('team-1');
  await drawer.getByText('مسوّقات الفريق المفعّلات: 2',{exact:true}).waitFor();
  await issue.getByLabel('مسوّقة واحدة').check();
  await issue.getByRole('searchbox',{name:'بحث عن مسوّقة'}).fill('ليلى');
  await issue.getByRole('radio',{name:/ليلى حداد/}).check();
  await issue.getByLabel('عدة مسوّقات').check();
  await issue.getByRole('searchbox',{name:'بحث عن مسوّقة'}).fill('093');
  await issue.getByRole('checkbox',{name:/رنا خوري/}).check();
  await drawer.getByText('المختارات (2): ليلى حداد، رنا خوري',{exact:true}).waitFor();
  assert.equal(await issue.getByLabel('الحد الأعلى للخصم (ل.س)',{exact:true}).count(),0,'the cap appears only for a percentage');
  await issue.getByLabel('نسبة من طلب').check();
  await issue.getByLabel('النسبة %',{exact:true}).fill('15');await issue.getByLabel('الحد الأعلى للخصم (ل.س)',{exact:true}).fill('25000');
  await issue.getByLabel('العنوان الظاهر للمسوّقة',{exact:true}).fill('شكراً لجهدك في كانون');await issue.getByLabel('سبب الإصدار (يصل المسوّقة)',{exact:true}).fill('أفضل مبيعات الأسبوع');
  await shot(page,'06-voucher-issue-1440',{full:false});
  await drawer.getByRole('button',{name:'مراجعة الإصدار',exact:true}).click();
  await drawer.getByRole('heading',{name:'المراجعة قبل الإصدار'}).waitFor();
  assert.match(await drawer.locator('.club-review').innerText(),/قسيمتان[\s\S]*15% من طلب قادم، حتى 25,000 ل\.س[\s\S]*ليلى حداد، رنا خوري[\s\S]*50,000 ل\.س/);
  await shot(page,'07-voucher-review-1440',{full:false});
  await page.evaluate(()=>{window.fail.issue=1;});
  await drawer.getByRole('button',{name:'إصدار قسيمتين',exact:true}).click();
  await drawer.getByText('تعذّر إصدار القسائم.',{exact:true}).waitFor();
  await page.evaluate(()=>{window.delay=300;});await drawer.getByRole('button',{name:'إصدار قسيمتين',exact:true}).dblclick();
  await drawer.getByRole('heading',{name:'صدرت قسيمتان'}).waitFor();await page.evaluate(()=>{window.delay=0;});
  assert.equal(await drawer.evaluate(d=>d.open),true,'the second click of a double click does not close the success view');
  const issued=await calls(page,'admin_club_issue_vouchers');
  assert.equal(issued.length,2);assert.equal(issued[0].p_operation,issued[1].p_operation,'a retry reuses the operation id');
  assert.deepEqual([issued[1].p_marketers,issued[1].p_team,issued[1].p_kind,issued[1].p_value,issued[1].p_cap,issued[1].p_title,issued[1].p_reason],[['m1','m2'],null,'percent',15,25000,'شكراً لجهدك في كانون','أفضل مبيعات الأسبوع']);
  await shot(page,'08-voucher-issued-1440',{full:false});
  // The replacement footer ignores clicks for 450 ms after a successful issue.
  // A separate deliberate dismissal must also work in CI without screenshot delays.
  if(!shots)await page.waitForTimeout(460);
  await drawer.locator('.club-drawer-foot').getByRole('button',{name:'إغلاق'}).click();await page.waitForFunction(()=>!document.querySelector('dialog.club-drawer').open);
  await club.locator('li[data-voucher="nv0"]').waitFor();
  await club.locator('li[data-voucher="v3"]').getByRole('button',{name:'إلغاء القسيمة',exact:true}).click();
  await confirm.getByRole('heading',{name:'إلغاء القسيمة NC-91AA-3C0D؟'}).waitFor();
  await confirm.getByRole('button',{name:'إلغاء القسيمة NC-91AA-3C0D',exact:true}).click();
  await confirm.locator('.club-field-error').waitFor();
  await confirm.getByLabel('سبب الإلغاء (يظهر في السجل)').fill('صدرت بالخطأ');await confirm.getByRole('button',{name:'إلغاء القسيمة NC-91AA-3C0D',exact:true}).click();
  await toast.getByText('أُلغيت القسيمة NC-91AA-3C0D.',{exact:true}).waitFor();
  assert.deepEqual(((x)=>[x.p_voucher,x.p_action,x.p_reason])((await calls(page,'admin_club_voucher_action')).at(-1)),['v3','cancel','صدرت بالخطأ']);
  await club.locator('li[data-voucher="v2"]').getByRole('button',{name:'تمديد',exact:true}).click();
  await confirm.getByLabel('سبب التمديد (اختياري، يصل المسوّقة)').fill('إجازة المسوّقة');await confirm.getByRole('button',{name:'تمديد الصلاحية',exact:true}).click();
  await toast.getByText(/^مُدّدت القسيمة NC-0B3D-88E1 حتى/).waitFor();assert.equal((await calls(page,'admin_club_voucher_action')).at(-1).p_action,'extend');assert.ok((await calls(page,'admin_club_voucher_action')).at(-1).p_expires_at);

  // 5. Members: list, search, team filter, the detail drawer with history, and a confirmed deduction.
  await tab(club,'المسوّقات').click();
  await club.locator('tr[data-member-row="m3"]').waitFor();
  await club.getByRole('combobox',{name:'الفريق'}).selectOption('team-2');await club.locator('tr[data-member-row="m1"]').waitFor({state:'detached'});
  await club.getByRole('combobox',{name:'الفريق'}).selectOption('');await club.locator('tr[data-member-row="m1"]').waitFor();
  await club.getByRole('searchbox',{name:'بحث في المسوّقات'}).fill('0999');await club.getByText('لا نتائج مطابقة',{exact:true}).waitFor();
  await club.getByRole('button',{name:'مسح البحث والفلاتر',exact:true}).click();await club.locator('tr[data-member-row="m1"]').waitFor();
  await shot(page,'09-members-1440');
  await club.locator('tr[data-member-row="m1"]').getByRole('button',{name:'التفاصيل',exact:true}).click();
  await drawer.getByText('سجل النقاط',{exact:true}).waitFor();
  assert.equal(await drawer.locator('[data-member-available]').innerText(),'2,450');
  assert.equal(await drawer.locator('.club-history-figure b.minus').count(),3);assert.equal(await drawer.locator('.club-history h4').count(),3,'history grouped by day');
  await drawer.getByText(/يتبقى 1,550 لمستوى «سفيرة NatureCare»/).waitFor();
  await drawer.getByText('قسائمها').waitFor();assert.equal(await drawer.locator('.club-member-vouchers .club-row').count(),3);
  await shot(page,'10-member-drawer-1440',{full:false});
  await drawer.getByRole('button',{name:'تعديل النقاط',exact:true}).click();
  await drawer.getByLabel('خصم نقاط').check();await drawer.getByLabel('عدد النقاط',{exact:true}).fill('5000');await drawer.getByLabel('السبب (إلزامي)',{exact:true}).fill('تصحيح');
  await drawer.getByText('الرصيد المتاح 2,450 نقطة فقط',{exact:true}).waitFor();
  assert.equal(await drawer.getByRole('button',{name:'مراجعة التعديل',exact:true}).isDisabled(),true,'a deduction above the balance cannot be confirmed');
  await drawer.getByRole('button',{name:'خصم الكل (2,450)',exact:true}).click();
  assert.equal(await drawer.getByLabel('عدد النقاط',{exact:true}).inputValue(),'2450');
  assert.equal(await drawer.locator('[data-adjust-preview]').innerText(),'الرصيد بعد التعديل: لا نقاط · المستوى: محترفة ← بداية','manual points move the tier');
  assert.equal(await drawer.getByRole('button',{name:'مراجعة التعديل',exact:true}).isDisabled(),false);
  await drawer.getByLabel('عدد النقاط',{exact:true}).fill('50');
  assert.equal(await drawer.locator('[data-adjust-preview]').innerText(),'الرصيد بعد التعديل: 2,400 نقطة · المستوى: محترفة');
  await drawer.getByLabel('إضافة نقاط').check();await drawer.getByLabel('عدد النقاط',{exact:true}).fill('1600');
  assert.equal(await drawer.locator('[data-adjust-preview]').innerText(),'الرصيد بعد التعديل: 4,050 نقطة · المستوى: محترفة ← سفيرة NatureCare');
  await drawer.getByLabel('خصم نقاط').check();await drawer.getByLabel('عدد النقاط',{exact:true}).fill('50');
  await drawer.getByRole('button',{name:'مراجعة التعديل',exact:true}).click();
  await drawer.getByText('الرصيد بعد التعديل').waitFor();assert.match(await drawer.locator('.club-review').innerText(),/2,400[\s\S]*محترفة \(دون تغيير\)/);
  await shot(page,'11-member-adjust-confirm-1440',{full:false});
  await page.evaluate(()=>{window.adjustRace=1;});await drawer.getByRole('button',{name:'خصم 50 نقطة',exact:true}).click();
  await drawer.getByText('الرصيد المتاح أقل من النقاط المطلوب خصمها',{exact:true}).waitFor();
  await page.evaluate(()=>{window.delay=300;});await drawer.getByRole('button',{name:'خصم 50 نقطة',exact:true}).dblclick();
  await toast.getByText('خُصمت 50 نقطة من رصيد ليلى حداد.',{exact:true}).waitFor();await page.evaluate(()=>{window.delay=0;});
  assert.equal((await calls(page,'admin_club_adjust_points')).length,2,'a double click sends one adjustment');
  await page.waitForFunction(()=>document.querySelector('[data-member-available]')?.textContent==='2,400');
  const adjusts=await calls(page,'admin_club_adjust_points'),adjust=adjusts.at(-1);assert.equal(adjusts[0].p_operation,adjust.p_operation,'the retry after a refusal keeps the operation id');assert.deepEqual([adjust.p_marketer,adjust.p_points,adjust.p_reason],['m1',-50,'تصحيح']);assert.ok(adjust.p_operation);
  await drawer.getByRole('button',{name:'إصدار قسيمة لها',exact:true}).click();
  await drawer.getByText('المختارة: ليلى حداد',{exact:true}).waitFor();
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog.club-drawer').open);
  assert.equal(await club.locator('tr[data-member-row="m1"] .club-num').innerText(),'2,400','the list reflects the new balance');

  // 6. Setup sections: tiers, campaigns (side panel), goals with the wizard, cards and devices stay reachable.
  await tab(club,'المستويات').click();await club.locator('form[data-tier="2"]').getByLabel('مزايا المستوى المعلنة').fill('شحن مجاني مرتين شهرياً');
  await club.locator('form[data-tier="2"]').getByRole('button',{name:'حفظ المستوى'}).click();await toast.getByText('حُفظ مستوى «متألقة».',{exact:true}).waitFor();
  assert.equal((await calls(page,'marketer_club_tiers')).at(-1).benefits,'شحن مجاني مرتين شهرياً');
  await shot(page,'12-tiers-1440');
  await tab(club,'حملات النقاط').click();await club.getByRole('button',{name:'حملة جديدة',exact:true}).click();
  const cf=drawer.locator('[data-programme-form="campaign"]');await cf.waitFor();
  await cf.getByLabel('اسم الحملة',{exact:true}).fill('أسبوع الورد');await cf.getByLabel('أو مجموعة محددة',{exact:true}).selectOption('collection-1');
  await cf.getByLabel('البداية بتوقيت دمشق',{exact:true}).fill('2026-12-01T09:00');assert.equal(await cf.locator('.field',{hasText:'البداية بتوقيت دمشق'}).locator('[data-date-preview]').innerText(),'1 كانون الأول 2026، 09:00','date preview in Latin digits');await cf.getByLabel('النهاية بتوقيت دمشق',{exact:true}).fill('2026-12-05T21:00');await cf.getByLabel('تفعيل الحملة').check();
  await drawer.getByRole('button',{name:'حفظ الحملة',exact:true}).click();await toast.getByText('حُفظت حملة «أسبوع الورد».',{exact:true}).waitFor();
  assert.equal((await calls(page,'marketer_point_campaigns')).at(-1).starts_at,'2026-12-01T06:00:00.000Z');
  await club.getByText('أسبوع الورد',{exact:true}).waitFor();
  await shot(page,'13-campaigns-1440');
  await tab(club,'الأهداف').click();await club.getByRole('button',{name:'هدف جديد',exact:true}).click();
  await club.getByRole('list',{name:'خطوات إنشاء الهدف'}).waitFor();await club.getByRole('button',{name:'رجوع',exact:true}).click();
  await club.getByRole('button',{name:'هدف جديد',exact:true}).waitFor();
  await club.getByText('NC-7A2F-19C4 · ليلى حداد',{exact:true}).waitFor();
  await shot(page,'14-goals-1440');
  await tab(club,'الإعلانات').click();await club.getByText('أداء إعلانات الرئيسية',{exact:true}).waitFor();
  await tab(club,'الأجهزة').click();await club.getByText('ليلى حداد',{exact:true}).waitFor();await club.getByRole('combobox',{name:'فلتر الأجهزة'}).selectOption('unknown');
  await club.getByText('رنا خوري',{exact:true}).waitFor();assert.equal(await club.locator('.club-row').count(),1);
  assert.deepEqual(errors,[]);
  await page.close();

  // Every reward exposes its own required terms, preserving coverage on rerender.
  for (const kind of ['delivery_min','gift_min','product_delivery','invoice_percent','product_amount','product_credit']) {
    ({page,errors,club,drawer,toast}=await open({section:'reward-wheels'}));
    await club.getByRole('button',{name:'حملة جديدة',exact:true}).click();
    const form=drawer.locator('form[data-programme-form="reward-wheel"]');
    await form.getByLabel('نوع الجائزة').selectOption(kind);
    await form.getByLabel('صلاحية القسيمة من الفوز (بالأيام)').fill('14');
    if(['delivery_min','product_delivery'].includes(kind)) await form.getByRole('checkbox',{name:'دمشق'}).check();
    if(['gift_min','product_delivery'].includes(kind)) await form.getByLabel('منتج الجائزة').selectOption('product-1');
    if(!['product_delivery','product_credit'].includes(kind)) await form.getByLabel('قناة الاستخدام').selectOption('both');
    await form.getByLabel('الاسم الظاهر').fill('جائزة جديدة');
    await form.getByRole('button',{name:'إضافة جائزة',exact:true}).click();
    const first=form.getByRole('group',{name:'الجائزة 1',exact:true});
    assert.equal(await first.getByLabel('صلاحية القسيمة من الفوز (بالأيام)').inputValue(),'14');
    if(kind==='invoice_percent') await first.getByLabel('الحد الأعلى لفاتورة المنتجات (ل.س)').waitFor();
    if(kind==='product_amount') await first.getByLabel('الحد الأدنى لسعر المنتج الواحد (ل.س)').waitFor();
    if(kind==='product_credit') assert.equal(await first.getByLabel('قناة الاستخدام').count(),0);
    if(['delivery_min','product_delivery'].includes(kind)) assert.equal(await first.getByRole('checkbox',{name:'دمشق'}).isChecked(),true);
    await form.getByRole('group',{name:'الجائزة 2',exact:true}).getByRole('button',{name:'حذف الجائزة',exact:true}).click();
    await form.getByLabel('اسم الحملة').fill('ستة أنواع '+kind);
    await form.getByLabel('البداية بتوقيت دمشق').fill('2032-12-01T09:00');
    await form.getByLabel('النهاية بتوقيت دمشق').fill('2032-12-05T21:00');
    await form.getByLabel('عدد الطلبات المطلوبة').fill('1');
    await form.getByLabel('الكمية المخصصة').fill('3');
    if(kind==='invoice_percent') { await form.getByLabel('نسبة الخصم (%)').fill('10'); await form.getByLabel('الحد الأعلى لفاتورة المنتجات (ل.س)').fill('500000'); }
    if(kind==='product_amount') { await form.getByLabel('قيمة القسيمة (ل.س)').fill('50000'); await form.getByLabel('الحد الأدنى لسعر المنتج الواحد (ل.س)').fill('500000'); }
    if(kind==='product_credit') await form.getByLabel('قيمة القسيمة (ل.س)').fill('100000');
    if(kind==='delivery_min') await form.getByLabel('الحد الأدنى للمنتجات المدفوعة (ل.س)').fill('500000');
    if(kind==='gift_min') await form.getByLabel('الحد الأدنى للمنتجات الأخرى (ل.س)').fill('500000');
    if(['product_delivery','gift_min','delivery_min'].includes(kind)) await form.locator('[name="prize_unit_cost-0"]').fill('25000');
    await shot(page,'reward-voucher-'+kind);
    await form.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
    await toast.getByText('حُفظت الحملة كمسودة.',{exact:true}).waitFor();
    const config=(await calls(page,'admin_reward_wheel_create')).at(-1).p_config;
    assert.equal(config.prizes[0].kind,kind); assert.equal(config.prizes[0].terms.valid_days,14);
    assert.deepEqual(config.prizes[0].terms.channels,['product_delivery','product_credit'].includes(kind)?['personal']:['customer','personal']);
    assert.deepEqual(errors,[]); await page.close();
  }

  // Wheel leaderboard: a read-only admin can open both live and closed campaigns, never a draft.
  for(const mobile of [false,true]){
   ({page,errors,club,drawer}=await open({fixture:'ranking',section:'reward-wheels',owner:!mobile,...(mobile?{viewport:{width:390,height:844},reducedMotion:'reduce'}:{})}));
   const rankings=club.getByRole('button',{name:'سجل الفائزات',exact:true});
   await rankings.first().waitFor();assert.equal(await rankings.count(),2);
   assert.equal(await club.getByRole('button',{name:'تفعيل الحملة',exact:true}).count(),mobile?0:1);
   assert.equal(await club.getByText(/بداية احتساب الطلبات بتوقيت دمشق/).count(),2);
   assert.deepEqual(await calls(page,'admin_wheel_leaderboard'),[]);
   await rankings.nth(mobile?1:0).click();
   const podium=drawer.locator('.wheel-podium li'),winners=drawer.locator('.wheel-winners li');
   await winners.first().waitFor();assert.equal(await winners.count(),20);
   assert.deepEqual(await podium.evaluateAll(list=>list.map(x=>x.dataset.place)),mobile?['1','2','2']:['1','2','3']);
   assert(await podium.evaluateAll(list=>list.every(x=>x.getBoundingClientRect().top>=x.parentElement.getBoundingClientRect().top)),'podium must not collapse with long lists');
   assert.equal(await drawer.getByText('الخصوصية مفعّلة',{exact:true}).count(),2);
   assert.equal(await winners.nth(3).locator('.wheel-payouts').count(),0);
   assert.deepEqual(await winners.first().locator('dd').allTextContents(),['9','8','8','900']);
   assert(await drawer.locator('.club-drawer-body').evaluate(x=>x.scrollWidth<=x.clientWidth));
   await shot(page,mobile?'wheel-board-mobile':'wheel-board',{full:false});
   const next=drawer.getByRole('button',{name:'التالي',exact:true});
   await page.evaluate(()=>{window.fail.board=true;});
   await next.click();await drawer.getByRole('alert').waitFor();
   assert.equal(await winners.count(),20,'failed page switch keeps the confirmed page');
   await drawer.getByRole('button',{name:'إعادة المحاولة'}).click();
   await drawer.locator('[aria-current="page"][data-value="2"]').waitFor();
   assert.equal(await winners.count(),2);
   assert.equal(await winners.locator('img').count(),0);
   assert.match(await winners.first().innerText(),/<img src=x>/);
   assert.deepEqual(await calls(page,'admin_wheel_leaderboard'),[0,20,20].map(p_offset=>({p_campaign:mobile?'wheel-closed':'wheel-active',p_offset})));
   await page.evaluate(()=>{window.fail.boardDenied=true;});
   await drawer.getByRole('button',{name:'السابق',exact:true}).click();
   await drawer.getByRole('alert').waitFor();
   assert.equal(await winners.count(),0,'permission loss clears the cached page');
   assert.equal(await podium.count(),0);
   await drawer.getByRole('button',{name:'إعادة المحاولة'}).click();
   await winners.first().waitFor();
   await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
   assert.equal(await winners.count(),0);
   await page.evaluate(()=>{window.delay=500;});
   await rankings.first().click();await drawer.getByText('جارٍ تحميل سجل الفائزات…').waitFor();
   await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
   await page.evaluate(()=>{window.delay=0;window.fail.emptyBoard=true;});
   await rankings.last().click();await drawer.getByText('لا فائزات بعد').waitFor();
   await page.waitForTimeout(520);assert.equal(await winners.count(),0,'late first response ignored');
   assert.deepEqual(errors,[]);await page.close();
  }

  // New campaigns: repeated grants, independently funded guarantee, controlled early chance,
  // redeemable product stock and one charge for the highest cost option of the bundle.
  // Custom schedule: change the cap, edit decimals, verify the remainder and submitted payload.
  for (const width of [1440,375]) {
    ({page,errors,club,drawer,toast}=await open({section:'reward-wheels',viewport:{width,height:width===375?790:1020}}));
    await club.getByRole('button',{name:'حملة جديدة',exact:true}).click();
    const form=drawer.locator('form[data-programme-form="reward-wheel"]'),input=name=>form.locator('[name="'+name+'"]');
    await input('title').fill('جوائز المحترفين');
    await input('starts_at').fill('2032-12-01T09:00');
    await input('ends_at').fill('2032-12-05T21:00');
    await input('threshold').fill('3');
    await input('milestone').selectOption('schedule');
    assert.equal(await input('rate_grand-0').count(),0);
    await input('max_spins').fill('6');
    assert.equal(await form.locator('[data-remainder]').count(),6);
    await input('rate_choice-5').fill('20');
    await input('max_spins').fill('5');
    await input('rate_grand-4').fill('50');
    await input('rate_choice-4').fill('51');
    assert.match(await form.locator('[data-rate-error]').innerText(),/100/);
    await input('rate_choice-4').fill('50');
    assert.deepEqual(await form.locator('[data-remainder]').allInnerTexts(),['100%','95%','50%','20%','0%']);
    await input('grand_qty').fill('12');
    await input('choice_qty').fill('10');
    await input('prize_quantity-0').fill('30');
    for(const [i,role] of ['regular','grand','choice','choice'].entries()){
      if(i)await form.locator('[data-club-act="add-reward-wheel-prize"][data-id="'+role+'"]').click();
      await input('prize_label-'+i).fill(['نقاط','الجائزة الكبرى','رصيد نقاط','هدية نقاط'][i]);
      await input('prize_value-'+i).fill(String(100*(i+1)));
      await input('prize_unit_cost-'+i).fill(String(1000*(i+1)));
    }
    await form.getByRole('button',{name:'معاينة الدورة 2',exact:true}).click();
    await form.locator('.wheel-rates').evaluate(el=>el.scrollIntoView({block:'center'}));
    assert.deepEqual(await form.locator('.wheel-legend b').allInnerTexts().then(a=>a.map(s=>parseFloat(s))),[95,2.5,2.5]);
    assert.ok(await form.locator('.wheel-rates').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await shot(page,'turns-'+width,{full:false});
    await form.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
    await toast.getByText('حُفظت الحملة كمسودة.',{exact:true}).waitFor();
    const config=(await calls(page,'admin_reward_wheel_create'))[0].p_config;
    assert.deepEqual(config.bloom.turn_odds.map(p=>[p.grand,p.choice]),[[0,0],[2.5,2.5],[25,25],[40,40],[50,50]]);
    assert.equal(config.bloom.budget,94000);
    assert.deepEqual(config.prizes.map(p=>p.role),['regular','grand','choice','choice']);
    assert.deepEqual(errors,[]);await page.close();
  }

  for (const type of ['choice','grand']) {
    ({page,errors,club,drawer,toast}=await open({section:'reward-wheels',...(type==='grand'?{viewport:{width:375,height:760},reducedMotion:'reduce'}:{})}));
    await club.getByRole('button',{name:'حملة جديدة',exact:true}).click();
    const form=drawer.locator('form[data-programme-form="reward-wheel"]'),input=name=>form.locator('[name="'+name+'"]');
    const save=()=>form.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
    await input('title').fill('زهرة العيد <رمز>');
    await input('season').selectOption('eid');
    await input('starts_at').fill('2032-12-01T09:00');
    await input('ends_at').fill('2032-12-05T21:00');
    await input('threshold').fill('3');
    await input('max_spins').fill('6');
    await input('grace_days').fill('10');
    await input('milestone').selectOption(type);
    await input('guarantee_at').fill('4');
    await input('guarantee_quantity').fill('1');
    await input('early_percent').fill('5');
    await input('prize_label-0').fill('نقاط العيد');
    await input('prize_value-0').fill('10');
    await input('prize_quantity-0').fill('20');
    await input('prize_unit_cost-0').fill('50');
    await input('overhead').fill('250');
    await save();
    await form.locator('[name="guarantee_quantity"][aria-invalid="true"]').waitFor();
    await input('guarantee_quantity').fill('5');
    await save();
    await form.locator('[name="prize_role-0"][aria-invalid="true"]').waitFor();
    const addSpecial=()=>form.locator('[data-club-act="add-reward-wheel-prize"][data-id="special"]').click();
    await addSpecial();
    await input('prize_kind-1').selectOption('product_delivery');
    await input('prize_label-1').fill('سيروم الورد');
    await input('prize_product_id-1').selectOption('product-1');
    await input('prize_provinces-1').check();
    await input('prize_units-1').fill('2');
    await input('prize_wheel_stock-1').selectOption('yes');
    await input('prize_sale_profit-1').fill('3000');
    await input('prize_unit_cost-1').fill('5000');
    if(type==='choice'){
      await save();
      await form.locator('[name="prize_role-0"][aria-invalid="true"]').waitFor();
      await addSpecial();
      await input('prize_kind-2').selectOption('cash');
      await input('prize_label-2').fill('مكافأة مالية');
      await input('prize_value-2').fill('4000');
      await input('cash_budget').fill('20000');
    }
    await input('budget').fill('30000');
    await save();
    await form.locator('[name="budget"][aria-invalid="true"]').waitFor();
    assert.equal((await calls(page,'admin_reward_wheel_create')).length,0);
    await input('budget').fill('32000');
    assert.equal(await form.locator('[data-wheel-total]').innerText(),'31,250 ل.س');
    const preview=form.locator('[data-wheel-preview]');
    await preview.getByRole('button',{name:'المبكرة'}).click();
    assert.deepEqual(await preview.locator('.wheel-legend b').allInnerTexts().then(a=>a.map(s=>parseInt(s,10))),[95,5]);
    assert.equal(await preview.locator('h3').first().innerText(),'زهرة العيد <رمز>');
    assert.equal(await drawer.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&Array.from(e.querySelectorAll('.wheel-body,.wheel-proof')).every(d=>d.scrollWidth<=d.clientWidth+1)),true);
    await shot(page,'wheel-'+type,{full:false});
    await preview.getByRole('button',{name:'الضمان'}).click();
    assert.equal(await preview.locator('.wheel-legend b').count(),1);
    assert.equal(parseInt(await preview.locator('.wheel-legend b').innerText(),10),100);
    await save();
    await toast.getByText('حُفظت الحملة كمسودة.',{exact:true}).waitFor();
    const config=(await calls(page,'admin_reward_wheel_create'))[0].p_config;
    assert.deepEqual(config.bloom,{max_spins:6,grace_days:10,season:'eid',guarantee_at:4,early_from:2,early_percent:5,budget:32000,overhead:250});
    assert.equal(config.spins_per_member,1);
    assert.equal(config.cash_budget,type==='choice'?20000:0);
    assert.deepEqual(config.prizes.map(p=>[p.role,p.quantity,p.unit_cost]),[['regular',20,50],[type,5,6000],...(type==='choice'?[[type,5,4000]]:[])]);
    assert.deepEqual(config.prizes[1].terms,{valid_days:30,channels:['personal'],product_id:'product-1',units:2,provinces:['pr1'],wheel_stock:true,sale_profit:3000});
    await club.getByText('التدويرات المنفّذة',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);await page.close();
  }

  // Reward wheel campaign: create a draft with a product condition and a funded pool, recover a dropped reply,
  // then change the campaign state explicitly. A non-owner can read the list without seeing the write actions.
  ({page,errors,club,drawer,confirm,toast}=await open({section:'reward-wheels'}));
  await club.getByRole('button',{name:'حملة جديدة',exact:true}).click();
  const wheelForm=drawer.locator('form[data-programme-form="reward-wheel"]');
  await wheelForm.getByText(/أيّهما أحدث/).waitFor();
  await wheelForm.getByLabel('اسم الحملة').fill('قرص اختبار');
  await wheelForm.getByLabel('البداية بتوقيت دمشق').fill('2032-12-01T09:00');
  await wheelForm.getByLabel('النهاية بتوقيت دمشق').fill('2032-12-05T21:00');
  await wheelForm.getByLabel('شرط كسب الدورة').selectOption('product');
  await wheelForm.getByLabel('المنتج المطلوب').selectOption('product-1');
  await wheelForm.getByLabel('عدد القطع المطلوبة').fill('2');
  await wheelForm.getByLabel('الاسم الظاهر').fill('نقاط الحملة');
  await wheelForm.getByLabel('عدد النقاط للجائزة').fill('50');
  await wheelForm.locator('[name="prize_unit_cost-0"]').fill('500');
  await wheelForm.getByLabel('الكمية المخصصة').fill('4');
  await wheelForm.getByRole('button',{name:'إضافة جائزة',exact:true}).click();
  const cashPrize=wheelForm.getByRole('group',{name:'الجائزة 2',exact:true});
  await cashPrize.getByLabel('نوع الجائزة').selectOption('cash');
  await cashPrize.getByLabel('الاسم الظاهر').fill('رصيد الحملة');
  await cashPrize.getByLabel('قيمة الجائزة (ل.س)').fill('2500');
  await cashPrize.getByLabel('الكمية المخصصة').fill('2');
  await wheelForm.getByLabel('سقف الجوائز المالية المموّلة (ل.س)').fill('4000');
  await wheelForm.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
  await wheelForm.getByText('سقف الجوائز المالية المطلوب 5,000 ل.س.',{exact:true}).waitFor();
  assert.equal((await calls(page,'admin_reward_wheel_create')).length,0);
  await wheelForm.getByLabel('سقف الجوائز المالية المموّلة (ل.س)').fill('5000');
  await page.evaluate(()=>{window.fail.wheelReply=true;});
  await wheelForm.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
  await wheelForm.getByText('انقطع الاتصال بعد حفظ المسودة.',{exact:true}).waitFor();
  await wheelForm.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
  await toast.getByText('حُفظت الحملة كمسودة.',{exact:true}).waitFor();
  const writes=await calls(page,'admin_reward_wheel_create');
  assert.equal(writes.length,2);
  assert.deepEqual(writes[0],writes[1],'retry uses the same operation and values');
  const config=writes[0].p_config;
  assert.deepEqual([config.product_id,config.goal_id,config.threshold,config.cash_budget,config.starts_at],['product-1',null,2,5000,'2032-12-01T06:00:00.000Z']);
  await club.getByText('رصيد الحملة',{exact:false}).waitFor();
  await page.evaluate(()=>{window.fail.ownerCheck=true;});
  await club.getByRole('button',{name:'تفعيل الحملة',exact:true}).click();
  await confirm.getByText(/أيّهما أحدث/).waitFor();
  await confirm.getByRole('button',{name:'تفعيل الحملة',exact:true}).click();
  await page.waitForFunction(()=>window.ownerChecks===1);
  assert.deepEqual(await calls(page,'admin_reward_wheel_set_state'),[],'cash campaigns need strong owner verification');
  await page.evaluate(()=>{window.fail.ownerCheck=false;});
  await club.getByRole('button',{name:'تفعيل الحملة',exact:true}).click();
  await confirm.getByText(/أيّهما أحدث/).waitFor();
  await confirm.getByRole('button',{name:'تفعيل الحملة',exact:true}).click();
  await club.getByRole('button',{name:'إغلاق الحملة',exact:true}).click();
  await confirm.getByRole('button',{name:'إغلاق الحملة',exact:true}).click();
  await club.getByText('مغلقة',{exact:true}).waitFor();
  assert.deepEqual(await calls(page,'admin_reward_wheel_set_state'),[{p_campaign:'wheel-1',p_state:'active'},{p_campaign:'wheel-1',p_state:'closed'}]);
  assert.equal(await page.evaluate(()=>window.ownerChecks),2,'closing stops draws without the extra verification');
  assert.deepEqual(errors,[]);await page.close();
  ({page,errors,club}=await open({section:'reward-wheels',owner:false}));
  await club.getByText('لا حملات جوائز',{exact:true}).waitFor();
  assert.equal(await club.getByRole('button',{name:'حملة جديدة',exact:true}).count(),0);
  assert.deepEqual(errors,[]);await page.close();

  // 7. Empty club: every list offers its first action.
  ({page,errors,club}=await open({fixture:'empty',section:'store'}));
  await club.getByRole('button',{name:'إنشاء أول عرض',exact:true}).waitFor();await shot(page,'15-store-empty-1440');
  await tab(club,'نظرة عامة').click();await club.getByText('كل شيء جاهز لأول عرض في NatureCare Plus',{exact:true}).waitFor();
  assert.match((await club.locator('.club-kpi',{hasText:'مستبدلة'}).innerText()).replace(/\s+/g,' '),/30 يومًا — —$/,'missing server metrics read «—»');
  assert.match((await club.locator('.club-kpi',{hasText:'طلبات بانتظار'}).innerText()).replace(/\s+/g,' '),/التجهيز — —$/);
  await tab(club,'طلبات الاستبدال').click();await club.getByText('لا طلبات استبدال بعد',{exact:true}).waitFor();
  await tab(club,'القسائم').click();await club.getByRole('button',{name:'إصدار أول قسيمة',exact:true}).waitFor();
  await tab(club,'المسوّقات').click();await club.getByText('لا مسوّقات في NatureCare Plus بعد',{exact:true}).waitFor();
  await tab(club,'حملات النقاط').click();await club.getByRole('button',{name:'إطلاق أول حملة',exact:true}).waitFor();
  assert.deepEqual(errors,[]);await page.close();

  // Subsequent goal pages are independent of the overview. Keep the last good rows on a temporary failure.
  ({page,errors,club}=await open({fixture:'progress',section:'goals',viewport:{width:390,height:844},reducedMotion:'reduce'}));
  {
   const panel=club.locator('[data-goal-progress]'), pager=panel.locator('[data-pager]'), rows=panel.locator('.list-row');
   await pager.waitFor();
   assert.equal(await rows.count(),25);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=390),true);
   await page.evaluate(()=>{window.fail.progress=true;});
   await pager.locator('[data-value="next"]').click();
   await pager.getByRole('alert').waitFor();
   assert.equal(await rows.count(),25);
   await pager.getByRole('button',{name:'إعادة المحاولة'}).click();
   await rows.first().filter({hasText:'مشاركة 26'}).waitFor();
   await pager.locator('[data-value="next"]').click();
   await rows.first().filter({hasText:'مشاركة 51'}).waitFor();
   assert.equal(await rows.count(),1);
   assert.deepEqual((await calls(page,'admin_club_goal_page')).map(c=>c.p_offset),[25,25,50]);
   assert.equal((await calls(page,'admin_marketer_programme')).length,1);
   await page.evaluate(()=>{window.fail.denied=true;});
   await pager.locator('[data-value="prev"]').click();
   await panel.getByRole('alert').waitFor();
   assert.equal(await rows.count(),0);
   assert.deepEqual(errors,[]);await page.close();
  }

  // 8. Errors: the programme fails with a retry; members fail with a retry; an older server keeps goal vouchers readable.
  ({page,errors,club}=await open({fixture:'down'}));
  await club.getByText('تعذّر الاتصال بالخادم.',{exact:true}).waitFor();await shot(page,'16-error-1440');
  await club.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();await club.getByText('النقاط المتاحة',{exact:true}).waitFor();
  await page.evaluate(()=>{window.fail.members=1;});await tab(club,'المسوّقات').click();await club.getByText('تعذّر تحميل المسوّقات.',{exact:true}).waitFor();
  await club.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();await club.locator('tr[data-member-row="m1"]').waitFor();
  await page.evaluate(()=>{window.fail.vouchers=true;});await tab(club,'القسائم').click();
  await club.getByText('يعرض هذا القسم قسائم الأهداف فقط إلى أن يُحدَّث الخادم. الإصدار اليدوي والإلغاء والتمديد يعملان بعد التحديث.',{exact:true}).waitFor();
  await club.locator('li[data-voucher="gv2"]').waitFor();assert.equal(await club.locator('li[data-voucher="gv2"] [data-club-act="voucher-cancel"]').count(),0,'read-only until the server ships');
  assert.deepEqual(errors,[]);await page.close();

  // 9. Loading skeletons shaped like the section.
  ({page,errors,club}=await open({section:'store'}));
  await page.evaluate(()=>{window.delay=900;});await club.getByRole('button',{name:'تحديث بيانات NatureCare Plus'}).click();
  await club.locator('[data-club-line]:not([hidden])').waitFor();assert.ok(await club.locator('.club-offer').count(),'content stays visible during a refresh');
  await page.close();

  // 9b. Stress: very long Arabic names, more than three problems of every kind, at three widths.
  for(const [w,h] of [[1440,1000],[1024,900],[390,844]]){
   ({page,errors,club}=await open({fixture:'stress',viewport:{width:w,height:h},...(w===390?{isMobile:true,hasTouch:true}:{})}));
   await club.locator('.club-attention li[data-attention]').first().waitFor();
   assert.deepEqual(await club.locator('.club-attention-group h3').allInnerTexts().then(t=>t.map(x=>x.replace(/\s+/g,' ').trim())),['طلبات متأخرة 7','عروض تقارب النفاد 6','عروض انتهت مدتها 5','قسائم تنتهي قريبًا 6']);
   assert.equal(await club.locator('.club-attention li[data-attention]').count(),12,'three rows per kind');
   assert.equal(await page.evaluate(()=>window.innerWidth<=1440&&document.documentElement.scrollWidth<=window.innerWidth),true,'no horizontal scroll at '+w);
   await shot(page,`17-stress-overview-${w}`);
   if(w===1440){await club.getByRole('button',{name:'عرض الباقي (4)'}).click();await page.waitForFunction(()=>document.querySelectorAll('.club-attention li[data-attention="claim"]').length===7);
    await tab(club,'متجر النقاط').click();await club.locator('.club-offer').first().waitFor();await shot(page,'18-stress-store-1440');
    await tab(club,'طلبات الاستبدال').click();await club.locator('article.club-claim').first().waitFor();await shot(page,'19-stress-claims-1440');}
   if(w===390){for(const [name,sel] of [['متجر النقاط','.club-offer'],['طلبات الاستبدال','article.club-claim'],['القسائم','li[data-voucher]']]){
    await club.locator('.club-nav-menu summary').click();await club.locator('.club-nav-grid').getByRole('button',{name}).click();await club.locator(sel).first().waitFor();
    assert.equal(await page.evaluate(()=>window.innerWidth===390&&document.documentElement.scrollWidth<=390),true,'no horizontal scroll in '+name);}
    await shot(page,'19-stress-vouchers-390');}
   assert.deepEqual(errors,[]);await page.close();
  }

  // 10. Phone width (390px) and reduced motion: same journeys, no horizontal scroll, cards instead of a table, no motion.
  for(const [section,name] of [['overview','01-overview'],['store','02-store'],['claims','04-claims'],['vouchers','05-vouchers'],['members','09-members'],['tiers','12-tiers'],['campaigns','13-campaigns'],['goals','14-goals']]){
   ({page,errors,club,drawer}=await open({section,viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true}));
   await club.locator('.club-body > *').first().waitFor();await page.waitForFunction(()=>!document.querySelector('.club-skeleton'));
   if(section==='vouchers')await club.locator('li[data-voucher]').first().waitFor();
   if(section==='members')await club.locator('tr[data-member-row]').first().waitFor();
   assert.equal(await page.evaluate(()=>window.innerWidth===390&&document.documentElement.scrollWidth<=390),true,`no horizontal scroll in ${section}`);
   await shot(page,name+'-390');
   if(['members','store','vouchers'].includes(section)&&shots){
    // A full-page capture stretches the mobile layout viewport, so the interactive part runs on a fresh page.
    assert.deepEqual(errors,[]);await page.close();
    ({page,errors,club,drawer}=await open({section,viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true}));
    await club.locator(section==='store'?'.club-offer':section==='members'?'tr[data-member-row]':'li[data-voucher]').first().waitFor();
   }
   if(section==='members'){
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.club-table thead')).display),'none','rows become cards');
    await club.locator('tr[data-member-row="m1"]').getByRole('button',{name:'التفاصيل',exact:true}).click();await drawer.getByText('سجل النقاط',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('dialog.club-drawer')).animationName),'none');
    await shot(page,'10-member-drawer-390',{full:false});
    await drawer.getByRole('button',{name:'تعديل النقاط',exact:true}).click();await drawer.getByLabel('عدد النقاط',{exact:true}).fill('25');await drawer.getByLabel('السبب (إلزامي)',{exact:true}).fill('مكافأة حضور التدريب');
    await drawer.getByRole('button',{name:'مراجعة التعديل',exact:true}).click();await shot(page,'11-member-adjust-confirm-390',{full:false});
   }
   if(section==='store'){
    const sizes=await club.locator('.club-offer').first().locator('button,summary,.club-switch').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];}));
    assert.ok(sizes.every(([w,h])=>w>=44&&h>=44),'touch targets are at least 44px: '+JSON.stringify(sizes));
    await club.getByRole('button',{name:'عرض جديد',exact:true}).click();await drawer.getByLabel('اسم العرض',{exact:true}).fill('مجموعة السفر');await shot(page,'03-store-editor-390',{full:false});
   }
   if(section==='vouchers'){await club.getByRole('button',{name:'إصدار قسيمة',exact:true}).first().click();await drawer.locator('[data-club-form="issue"]').waitFor();await shot(page,'06-voucher-issue-390',{full:false});}
   if(section==='overview')assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.club-segments i')).animationName),'none','no motion under reduced motion');
   if(section==='overview'){
    await club.locator('.club-nav-menu summary').click();await club.locator('.club-nav-grid').waitFor();await shot(page,'00-phone-sections-390',{full:false});
    await club.locator('.club-nav-grid').getByRole('button',{name:'القسائم'}).click();await club.locator('li[data-voucher]').first().waitFor();
    assert.equal(await club.locator('.club-nav-menu summary').innerText().then(t=>t.includes('القسائم')),true,'the phone menu names the current section');
   }
   assert.deepEqual(errors,[]);await page.close();
  }
  // Motion, not stills: a video of section changes, the side panel opening and closing, a failed issue and its retry,
  // and a double click on the adjustment, at normal speed.
  // CLUB_CENTRE_VIDEO=1 records it from the browser's screencast frames and encodes them with the system ffmpeg.
  if(shots&&process.env.CLUB_CENTRE_VIDEO){
   ({page,errors,club,drawer,confirm,toast}=await open({viewport:{width:1280,height:800}}));
   const frames=[],cdp=await page.context().newCDPSession(page);
   cdp.on('Page.screencastFrame',f=>{frames.push({data:f.data,at:f.metadata.timestamp});void cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{});});
   await cdp.send('Page.startScreencast',{format:'jpeg',quality:80,maxWidth:1280,maxHeight:800,everyNthFrame:1});
   const pause=ms=>page.waitForTimeout(ms);
   await club.locator('.club-kpi').first().waitFor();await pause(700);
   for(const name of ['متجر النقاط','طلبات الاستبدال','القسائم','نظرة عامة']){await tab(club,name).click();await pause(700);}
   await tab(club,'متجر النقاط').click();await pause(500);await club.getByRole('button',{name:'عرض جديد',exact:true}).click();await pause(900);
   await page.keyboard.press('Escape');await pause(700);
   await club.getByRole('button',{name:'إصدار قسيمة',exact:true}).first().click();await pause(600);
   await drawer.getByRole('searchbox',{name:'بحث عن مسوّقة'}).fill('ليلى');await drawer.getByRole('radio',{name:/ليلى حداد/}).check();
   await drawer.getByLabel('المبلغ (ل.س)',{exact:true}).fill('5000');await drawer.getByLabel('سبب الإصدار (يصل المسوّقة)',{exact:true}).fill('مكافأة حضور التدريب');
   await drawer.getByRole('button',{name:'مراجعة الإصدار',exact:true}).click();await pause(800);
   await page.evaluate(()=>{window.fail.issue=1;window.delay=500;});
   await drawer.getByRole('button',{name:'إصدار قسيمة',exact:true}).click();await drawer.getByText('تعذّر إصدار القسائم.',{exact:true}).waitFor();await pause(900);
   await drawer.getByRole('button',{name:'إصدار قسيمة',exact:true}).click();await drawer.getByRole('heading',{name:'صدرت قسيمة'}).waitFor();await pause(1400);
   await drawer.locator('.club-drawer-foot').getByRole('button',{name:'إغلاق'}).click();await pause(600);
   await tab(club,'المسوّقات').click();await club.locator('tr[data-member-row="m2"]').waitFor();await pause(500);
   await club.locator('tr[data-member-row="m2"]').getByRole('button',{name:'التفاصيل',exact:true}).click();await drawer.getByText('سجل النقاط',{exact:true}).waitFor();await pause(800);
   await drawer.getByRole('button',{name:'تعديل النقاط',exact:true}).click();await drawer.getByLabel('عدد النقاط',{exact:true}).fill('200');await drawer.getByLabel('السبب (إلزامي)',{exact:true}).fill('تعويض طلب متأخر');await pause(700);
   await drawer.getByRole('button',{name:'مراجعة التعديل',exact:true}).click();await pause(700);
   await drawer.getByRole('button',{name:'إضافة 200 نقطة',exact:true}).dblclick();await toast.getByText('أُضيفت 200 نقطة إلى رصيد رنا خوري.',{exact:true}).waitFor();await pause(1600);
   await page.keyboard.press('Escape');await pause(600);
   assert.equal((await calls(page,'admin_club_adjust_points')).length,1,'a double click in the recording sends one adjustment');
   assert.deepEqual(errors,[]);
   await cdp.send('Page.stopScreencast');await page.close();
   const dir=path.join(shots,'motion-frames');await fs.rm(dir,{recursive:true,force:true});await fs.mkdir(dir);
   let list='';for(const [i,f] of frames.entries()){const name=String(i).padStart(5,'0')+'.jpg';await fs.writeFile(path.join(dir,name),Buffer.from(f.data,'base64'));list+=`file '${name}'\nduration ${Math.max(0.016,((frames[i+1]?.at??f.at+0.5)-f.at)).toFixed(3)}\n`;}
   await fs.writeFile(path.join(dir,'list.txt'),list);
   const r=require('node:child_process').spawnSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i','list.txt','-vsync','vfr','-pix_fmt','yuv420p','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2',path.join(shots,'motion-1280.mp4')],{cwd:dir});
   assert.equal(r.status,0,String(r.stderr));await fs.rm(dir,{recursive:true,force:true});
  }
  console.log('Club centre: overview, store (panel editor, preview, validation, activate, archive, duplicate, reorder, validity), claims queue, vouchers (issue with retry, cancel, extend), members (drawer, history, adjustment), setup sections, empty/error/loading states, 390px and reduced motion passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
