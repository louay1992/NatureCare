// Run against a shared-sales Expo web export. Every request is intercepted, including auth and chat.
// [NC_WIDTH=390] [NC_MOTION=full|reduced] node tests/e2e/web-management.cjs out/sales8 out/screens [general manager supervisor]
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const root=path.resolve(process.argv[2]||"out/sales8");
const out=path.resolve(process.argv[3]||"out/web-management");
const origin="https://naturecare.test";
const api=new URL(JSON.parse(fs.readFileSync(path.join(root,"build.json"),"utf8")).backend).origin;
const now=new Date().toISOString();
const date=days=>new Date(Date.parse(now)+3*3600000+days*86400000).toISOString().slice(0,10);
const today=date(0);
const from=date(-29);
function teamName(n){
  const unit=["","واحد","اثنان","ثلاثة","أربعة","خمس","ستة","سبعة","ثمانية","تسعة"][n%10];
  const teen=["عشرة","أحد عشر","اثنا عشر","ثلاثة عشر","أربعة عشر","خمسة عشر","ستة عشر","سبعة عشر","ثمانية عشر","تسعة عشر"];
  const tens=["","","عشرون","ثلاثون","أربعون","خمسون","ستون","سبعون","ثمانون","تسعون"][Math.floor(n%100/10)];
  return [n<1500?"الفريق ألف وأربع مائة":"الفريق ألف وخمس مائة",n%100>=10&&n%100<20?teen[n%10]:[unit,tens].filter(Boolean).join(" و")].filter(Boolean).join(" و");
}
const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const exp=Math.floor(Date.now()/1000)+3600;
const user={id:"buyer1",email:"0932345678@sales.naturecare.local",app_metadata:{},user_metadata:{},aud:"authenticated",role:"authenticated"};
const token=encode({alg:"HS256"})+"."+encode({sub:user.id,session_id:"sale1",role:user.role,exp})+".sig";
const session={user,access_token:token,refresh_token:"r1",token_type:"bearer",expires_at:exp,expires_in:3600};
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"};
const identity={name:"هديل",role:"general",userId:user.id,teamCount:100,referralCode:"M1234567",ownTeam:{id:"t1",name:"الفريق ألف وأربعمئة وسبعون",number:1470}};
const scopeTeams=Array.from({length:100},(_,i)=>{
  const n=i+1470,sold=i<73,waiting=i>=73&&i<79,members=i<94?10:0,personal=i%4?25000:0;
  const period={sales:sold?1000000-i*100:0,delivered:sold?2:0,orders:sold?2:waiting?1:0,
    active:sold?2:0,contests:i%3,personal,privateDelivered:personal?1:0,
    products:[{id:"sku1",name:"سيروم فيتامين سي ٣٠ مل",quantity:sold?2:0,sales:sold?100000:0,personalSales:personal,personalQuantity:personal?1:0}]};
  return {id:"t"+(i+1),name:teamName(n),number:n,kind:i===0?"own":i<20?"direct":"via",
    managerName:i<20?"هديل":"رنا",managerId:i<20?user.id:"deputy",supervisorName:i===5?"ليان حمزة":"مشرفة "+n,supervisorId:i?"s"+i:user.id,
    members,open:waiting?1:0,late:waiting&&i%2?1:0,lastDelivery:sold?now:null,current:period,previous:{...period,sales:sold?800000:0}};
});
const order={id:"o1",number:92856,teamId:"t6",teamName:scopeTeams[5].name,marketer:"نور",createdAt:now,deliveredAt:now,status:"delivered",amount:45000,
  late:false,products:[{id:"sku1",name:"سيروم فيتامين سي ٣٠ مل",quantity:2}]};
const movement={uid:"u1",at:now,kind:"profit",rawKind:"manager",source:2,delta:1380,before:1959750,after:1961130,ref:"92856",order:92856,
  orderId:"o1",teamId:"t6",teamNumber:1475,team:scopeTeams[5].name,supervisor:"ليان حمزة",route:null,customer:null,reason:null,original:null,base:46000,face:1380,fee:null};
const statement={role:"general",filtered:false,available:1961130,held:0,book:1961130,sums:[60000,202160,738990,959980],period:{from,to:today,open:1959750,close:1961130,plus:1380,minus:0,heldOpen:0,heldClose:0,heldIn:0,heldOut:0,sums:[0,0,1380,0]},
  count:1,delta:1380,rows:[movement],next:null,asOf:now};
const thread={teamId:"t6",teamName:scopeTeams[5].name,peerId:"s5",name:"ليان حمزة",role:"supervisor",last:null,unread:0};
// Each isolated browser gets its own account scope. Managers can supervise a primary team.
function fixture(role) {
  const supervisor=role==="supervisor";
  const rows=supervisor?[{...scopeTeams[5],kind:"own",supervisorName:identity.name,supervisorId:user.id,managerName:"ليان حمزة",managerId:"s5"}]:
    role==="manager"?scopeTeams.map(x=>({...x,kind:x.kind==="via"?"direct":x.kind,managerId:user.id,managerName:identity.name})):scopeTeams;
  const account={...identity,role,teamCount:rows.length,ownTeam:{id:rows[0].id,name:rows[0].name,number:rows[0].number},
    referralCode:supervisor?null:identity.referralCode};
  const sums=supervisor?[60000,202160,0,0]:role==="manager"?[60000,202160,738990,0]:statement.sums;
  const available=sums.reduce((a,b)=>a+b);
  const source=supervisor?1:2;
  const entry={...movement,source,rawKind:supervisor?"supervision":"manager",before:available-movement.delta,after:available};
  const ledger={...statement,role,available,book:available,sums,rows:[entry],period:{...statement.period,open:entry.before,
    close:entry.after,sums:sums.map((_,i)=>source===i?entry.delta:0)}};
  const title=supervisor?null:role==="manager"?"team":"general";
  return {rows,account,ledger,title,thread:{...thread,role:supervisor?"manager":"supervisor"},orders:[],plans:[],messages:[]};
}
async function intercept(r,fx) {
  const {rows:scopeTeams,account:identity,ledger:statement,title,thread}=fx;
  const req=r.request(),url=new URL(req.url()),p=url.pathname;
  if(url.origin===origin){
    const file=path.resolve(root,p.startsWith("/marketer/")?p.slice(10):"index.html");
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404});
    return r.fulfill({path:file});
  }
  if(url.origin!==api)return r.abort();
  if(req.method()==="OPTIONS")return r.fulfill({status:204,headers});
  const answer=(json,status=200)=>r.fulfill({json,status,headers});
  const name=p.split("/").pop(),body=req.postData()?req.postDataJSON():{};
  switch(name){
    case "settings":return answer({external:{google:true},disable_signup:true});
    case "token":return answer(session);
    case "user":return answer(user);
    case "marketer_session_check":return answer({otp_required:false});
    case "staff_my_profile":return answer({name:identity.name,role:"supervisor",sales_title:title,team:identity.ownTeam.name,membership:null,province:"دمشق"});
    case "supervisor_session":return answer({state:"active",name:identity.name,teams:[{id:identity.ownTeam.id,primary:true,name:identity.ownTeam.name,
      pending_members:0,active_members:10,join_code:"001234",margin:0,capacity:100,capacity_warn:80}]});
    case "marketer_register_provinces":return answer([{id:"pr",name:"دمشق"}]);
    case "marketer_google_signup_status":return answer({available:true,eligible:true});
    case "marketer_account":return answer({id:user.id,name:identity.name,phone:"0932345678"});
    case "marketer_activity":return answer({notices:[],unread:0,followups:[]});
    case "supervisor_storefront_catalog":return answer({team_id:identity.ownTeam.id,team:identity.ownTeam.name,categories:[{id:"skin",name:"البشرة"}],
      products:[{id:"sku1",category_id:"skin",name:"سيروم فيتامين سي ٣٠ مل",price:1500,max_profit:1000,description:"",media:[],max_order_qty:3}],provinces:[],areas:[]});
    case "marketer_availability_catalogue":return answer({checked_at:now,products:{},multi_provinces:[]});
    case "marketer_profit_preferences":return answer({});
    case "marketer_club_refresh":return answer({available:320,expiring:0,debt:0,rewards:[],goals:[],claims:[],lots:[]});
    case "earnings_my_statement":return answer({balance:statement.available,held:0,entries:[],withdrawals:[]});
    case "sales_workspace_identity":return answer(identity);
    case "sales_workspace_metrics":return answer({...identity,days:body.p_days,from:date(1-body.p_days),to:today,teams:scopeTeams});
    case "sales_workspace_orders":fx.orders.push(body);return answer({rows:[order],next:null,total:1,sales:45000});
    case "sales_manager_statement":return answer(statement);
    case "sales_chat_inbox":return answer({threads:[thread],unread:0});
    case "sales_chat_thread":return answer({period:"period1",teamName:thread.teamName,rows:fx.messages,next:null});
    case "sales_support_plans":return answer(fx.plans);
    case "sales_support_baseline":return answer({base:2,max:10,period:"period1",from,to:today,assignees:[{id:"s5",name:thread.name}]});
    case "sales_support_create":
      fx.plans.push({id:"plan1",teamId:body.p_team,teamName:thread.teamName,kind:body.p_kind,days:body.p_days,productIds:body.p_products,products:[],
        assigneeId:body.p_assignee,assignee:thread.name,authorId:user.id,author:identity.name,action:body.p_action,
        base:body.p_base,goal:body.p_goal,current:0,createdAt:now,dueAt:now,checkpointAt:date(7),measureAt:date(30),state:"open",note:null,complete:false});
      return answer("plan1");
    case "sales_support_update":
      Object.assign(fx.plans[0],{state:body.p_state,note:body.p_note});
      return answer(null);
    case "sales_chat_read":return answer(0);
    case "sales_chat_send":
      fx.messages.push({id:"m1",mine:true,body:body.p_body,at:now,read:false});
      return answer(fx.messages[0]);
    case "marketer_home_card_feed":case "marketer_order_history":case "commerce_my_orders":case "marketer_live_orders":
    case "marketer_scheduled_cards":case "marketer_order_edit_requests":return answer([]);
    default:return answer({},404);
  }
}
async function journey(browser,original,role){
  const fx=fixture(role),supervisor=role==="supervisor";
  const width=Number(process.env.NC_WIDTH||(original?320:390)),height=width===320?710:844;
  const motion=process.env.NC_MOTION||(original?"reduced":"full");
  assert.ok(Number.isInteger(width)&&width>=320&&width<=1920);
  assert.ok(["full","reduced"].includes(motion));
  const theme=original?"original":"jasmine";
  const prefix=(role==="general"?"":role+"-")+(process.env.NC_WIDTH?theme+"-":"");
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,locale:"ar-SY",timezoneId:"Asia/Damascus",
    serviceWorkers:"block",reducedMotion:motion==="reduced"?"reduce":"no-preference"});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const id=key=>page.getByTestId(key),button=name=>page.getByRole("button",{name,exact:true});
  const durations=[];
  async function assertDuration(selector,jasmineMs,originalMs){
    const css=await page.locator(selector).first().evaluate(element=>{
      const {animationName,animationDuration}=getComputedStyle(element);
      return {name:animationName,ms:Math.round(parseFloat(animationDuration)*(animationDuration.endsWith("ms")?1:1000))};
    });
    const expected=motion==="reduced"?0:original?originalMs:jasmineMs;
    assert.equal(css.ms,expected,[selector,role,theme,motion,"animationDuration"].join(" "));
    if(expected>0)assert.notEqual(css.name,"none",selector+" missing animation");
    durations.push(css.ms);
  }
  const shot=async tag=>{
    await page.waitForTimeout(450);
    await page.screenshot({path:path.join(out,prefix+width+"-"+tag+".png")});
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true,"overflow on "+tag);
  };
  await page.route("**/*",r=>intercept(r,fx));
  try {
    await page.goto(origin+"/");
    await page.getByLabel("رقم الموبايل",{exact:true}).fill("0932345678");
    await page.getByLabel("كلمة المرور",{exact:true}).fill("Which-97452");
    await button("تسجيل الدخول").click();
    await page.getByRole("tab",{name:"حسابي",exact:true}).click();
    await page.locator(".f8heroValue").waitFor();
    if(original){
      await button("مظهر التطبيق").first().click();
      await page.getByRole("radio",{name:"الأصلي",exact:true}).click();
      await button("مراجعة التغييرات").last().click();
      await button("اعتماد المظهر").last().click();
      await page.getByRole("radio",{name:"الأصلي",exact:true}).waitFor({state:"hidden"});
      await page.getByText("اعتُمدت التغييرات",{exact:true}).first().waitFor({state:"hidden"});
    }
    // Restoring focus after changing theme used to shift the whole account by
    // 9 CSS pixels. Verify the shell itself cannot scroll in either direction.
    const viewport = id("sales-account-viewport");
    await page.locator(".f8heroValue").evaluate(el=>{
      for(let parent=el.parentElement;parent;parent=parent.parentElement){
        if(parent.scrollTop)parent.scrollTop=0;
      }
    });
    await page.waitForTimeout(500);
    assert.deepEqual(await viewport.evaluate(root=>{
      const offsets=[root.scrollLeft];
      for(const x of [9,-9,74]){root.scrollLeft=x;offsets.push(root.scrollLeft);}
      return [getComputedStyle(root).overflowX,...offsets];
    }),["clip",0,0,0,0]);
    await assertDuration(".f8heroValue .f8cash",380,210);
    await shot("account");
    assert.equal(await button("فرقي").count()>0,!supervisor);
    await button(supervisor?"أداء فريقي":"فرقي").first().click();
    await id("management-directory").waitFor();
    await assertDuration(".ncHeader h1",360,220);
    await shot("teams");
    assert.equal(await page.locator(".ncSalesLive.n-original").count(),original?1:0);
    await id("management-search").fill("١٤٧٥");
    await id("management-team-t6").waitFor();
    assert.equal(await page.locator("[data-testid^='management-team-']").count(),1);
    await id("management-team-t6").click();
    await id("management-follow-t6").waitFor();
    await shot("details");
    await id("management-follow-t6").click();
    await page.keyboard.press("Escape");
    await id("management-follow-t6").waitFor({state:"hidden"});
    await id("management-chat-t6").click();
    await page.getByLabel("رسالة إلى ليان حمزة").waitFor();
    const chatMessage="نتابع مبيعات هذا الأسبوع";
    await page.getByLabel("رسالة إلى ليان حمزة").fill(chatMessage);
    await button("إرسال").click();
    await page.locator(".scBubble").getByText(chatMessage,{exact:true}).first().waitFor();
    assert.equal(fx.messages[0]?.body,chatMessage);
    await shot("chat");
    await page.locator(".ncHeader .ncBack").click();
    assert.equal(await id("management-search").inputValue(),"١٤٧٥");
    await id("management-search").fill("");
    await id("management-products").click();
    await button("سيروم فيتامين سي ٣٠ مل").click();
    await id("management-apply").click();
    await id("management-apply").waitFor({state:"hidden"});
    await shot("products");
    const nav=name=>page.locator(".ncNav").getByRole("button",{name,exact:true});
    if(supervisor)assert.equal(await nav("المشرفات").count(),0);
    else {
      await nav("المشرفات").click();
      await shot("supervisors");
    }
    await nav("المتابعات").click();
    await id("management-team-t6").waitFor();
    assert.equal(await page.locator("[data-testid^='management-team-']").count(),1);
    await id("management-team-t6").click();
    await id("management-plan-t6").click();
    if(supervisor){
      await page.getByText("ستظهر هنا الخطط التي تعتمدها المديرة لفريقكِ.",{exact:true}).waitFor();
      assert.equal(await id("management-support-create").count(),0);
    } else {
      await id("management-support-create").waitFor();
      assert.equal(await id("management-support-create").isDisabled(),true);
      await page.getByLabel("الخطوة المتّفق عليها").fill("مراجعة مؤشرات التسليم مع المشرفة");
      await id("management-support-create").click();
      await id("management-support-start").waitFor();
      assert.equal(fx.plans[0]?.teamId,"t6");
      assert.equal(fx.plans[0]?.goal,3);
    }
    await shot("support");
    await button("إغلاق").last().click();
    await page.locator(".ncSupport8").waitFor({state:"hidden"});
    await id("management-plans").click();
    if (!supervisor)await id("management-support-plan1").waitFor();
    else await page.getByText("ستظهر هنا الخطط التي تعتمدها المديرة لفريقكِ.").waitFor();
    await button("إغلاق").last().click();
    await page.locator(".ncSupport8").waitFor({state:"hidden"});
    await nav("الطلبات").click();
    await id("management-order-o1").waitFor();
    await shot("orders");
    await page.locator(".ncHeader .ncBack").click();
    await page.locator(".f8heroValue").click();
    await page.locator(".f8statement .f8entry").first().waitFor();
    await shot("statement");
    await page.locator(".f8statement .f8entry").first().click();
    await page.locator(".mv8toggle").click();
    const math=page.locator(".mv8eq");
    await math.waitFor();
    await assertDuration(".mv8math",340,200);
    const entry=fx.ledger.rows[0];
    assert.equal((await math.innerText()).replaceAll(",",""),entry.before+" + "+entry.delta+" = "+entry.after);
    await shot("movement");
    await page.locator(".mv8order").click();
    await id("management-order-o1").waitFor();
    assert.equal(fx.orders.at(-1).p_team,"t6");
    assert.equal(fx.orders.at(-1).p_search,"طلب رقم 92856");
    await shot("movement-order");
    await page.locator(".ncHeader .ncBack").click();
    await math.waitFor();
    await page.locator(".ncHeader .ncBack").click();
    await page.locator(".f8statement .f8entry").first().waitFor();
    await page.locator(".ncHeader [aria-label='إخفاء المبالغ']").click();
    assert.equal(await page.locator(".f8pdf").isDisabled(),true);
    await page.locator(".ncHeader [aria-label='إظهار المبالغ']").click();
    const [download]=await Promise.all([page.waitForEvent("download"),page.locator(".f8pdf").click()]);
    const bytes=fs.readFileSync(await download.path());
    assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
    assert.deepEqual(errors,[]);
    console.log("PASS management",role,theme,width,motion,durations.join("/"),"ms",bytes.length,"PDF bytes");
  } catch(e) {
    await shot("failure").catch(()=>{});
    console.error((await page.locator("body").innerText().catch(()=>"")).slice(-1350),errors);
    throw e;
  } finally { await page.close(); }
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:["--disable-gpu","--disable-dev-shm-usage"],proxy:{server:"http://127.0.0.1:9",bypass:"localhost,127.0.0.1"}});
  try {
    for(const role of process.argv.slice(4).length?process.argv.slice(4):["supervisor","manager","general"]){
      assert.ok(["supervisor","manager","general"].includes(role));
      await journey(browser,false,role);
      await journey(browser,true,role);
    }
  }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
