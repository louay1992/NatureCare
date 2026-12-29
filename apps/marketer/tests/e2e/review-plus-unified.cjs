// Run with REVIEW_PLUS=1 PLUS_UNIFIED=1. No Supabase credentials or real tickets.
const assert = require("node:assert/strict");
const id = n => "91919191-2000-4000-8000-" + String(n).padStart(12,"0");
const at = n => new Date(Date.now() + n * 60000).toISOString();
async function runUnified({page,fixture,openFromAccount,snap,button,tab,noHorizontalOverflow}) {
  fixture.mode = "ok";
  fixture.club.level_points = 1600;
  fixture.club.available = 1600;
  fixture.wheelActive = true;
  const previous = fixture.route;
  const tickets = Array.from({length:5}, (_,i)=>({uid:id(i+1),code:"NC-00"+(i+1),amount:600,deposited:false}));
  let deposits=0, activityReads=0, wheelReads=0;
  fixture.route = (r,u,j)=>{
    const name=u.pathname.split("/").pop();
    if(name==="marketer_wheel_summary") wheelReads++;
    if(name==="marketer_plus_draw") activityReads++;
    if(name==="marketer_ambience"){
      j({v:1,scene:"liberation_day",now:at(0),layer:"occasion",cycle:"liberation_day@review",until:at(60),
        reason:"occasion",next_check:null,title:null,subtitle:null,greeting:null,intensity:null,first_name:"ليلى"});
      return true;
    }
    if(name!=="marketer_plus_draw")return previous(r,u,j);
    const input=JSON.parse(r.request().postData()||"{}");
    if(input.p_action==="deposit"){
      assert.equal(input.p_campaign,id(6));
      assert.deepEqual(input.p_data,{all:true,uids:tickets.map(t=>t.uid)});
      deposits++;
      for(const ticket of tickets)if(input.p_data.all||ticket.uid===input.p_data.uid)ticket.deposited=true;
    }
    const count=tickets.filter(t=>t.deposited).length;
    j({now:at(0),active:true,id:id(6),phase:"open",tickets,waiting:5-count,count,people:1,total:count,
      eligibleSales:3000,weightedSales:3000,played:false,watchAt:0,result:[],rounds:[{id:id(6),name:"قرعة الأسبوع",phase:"open"}],
      activities:{month:id(7),monthTitle:"زهرة الشهر",monthDone:3,monthTotal:5,wheel:"10000000-0000-4000-8000-000000000101"},
      cfg:{name:"قرعة الأسبوع",start:at(-60),end:at(60),close:at(75),draw:at(80),show:at(90),min:500,rule:"order",
        prizes:[{name:"هاتف ذكي",type:"gift",grand:true,count:1,amount:0,image:""}]}});
    return true;
  };
  await openFromAccount();
  const draw=page.getByTestId("rewards-shortcut-draw");
  await draw.waitFor();
  await page.getByTestId("ambience-title").waitFor();
  await page.getByTestId("plus-card").locator("canvas").first().waitFor();
  await page.waitForTimeout(1700);
  assert.equal(await page.getByTestId("rewards-shortcuts").locator('[role=button],[role=tab]').count(),5);
  await noHorizontalOverflow("active activities");
  await snap("unified");
  // A member can replay the card's assigned artwork but cannot pick another campaign.
  const scene=page.getByTestId("ambience-art-liberation_day");
  await scene.waitFor();
  for(const name of ["أجواء العضوية","الجو التالي","الجو السابق","جولة تلقائية","عرض على بطاقتي"])
    assert.equal(await button(name).count(),0,name);
  assert.equal(await page.getByText(/^\d+\s*\/\s*17$/).count(),0);
  await page.getByTestId("plus-card").click({position:{x:55,y:70}});
  await scene.waitFor();
  const stable=await page.getByTestId("rewards-shortcuts").elementHandle();
  const ribbon=page.getByRole("tablist",{name:"أقسام مكافآتي",exact:true});
  const mounted=await ribbon.elementHandle();
  await ribbon.scrollIntoViewIfNeeded();
  await snap("sections");
  const before=[activityReads,wheelReads];
  assert.ok(activityReads>0);
  for(const name of ["خطوتكِ الأقرب","قسائمي","استبدالاتي","السجل","المتجر"]){
    const target=ribbon.getByRole("tab",{name,exact:true});
    await target.click();
    await page.waitForFunction(el=>el.getAttribute("aria-selected")==="true",await target.elementHandle());
    assert.equal(await mounted.evaluate(el=>el.isConnected),true,"the section controls did not remount");
    assert.equal(await stable.evaluate(el=>el.isConnected),true,"shortcuts did not remount");
    assert.equal(await target.evaluate(el=>el.textContent.replace(/\s+/g," ").trim()),name);
    assert.equal(await target.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,name+" fits");
    await noHorizontalOverflow(name);
  }
  for(const name of ["الأهداف","مكافآتي","الأهداف","مكافآتي"]) await tab(name).click();
  await draw.waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  assert.deepEqual([activityReads,wheelReads],before,"internal tab changes did not fetch the same activity summaries again");
  if(await page.getByTestId("nature-ai-open").count()) await page.getByTestId("plus-assistant-flower").waitFor();
  await draw.click();
  const inside = page.locator("#inside");
  await inside.waitFor();
  await snap("unified-draw");
  await page.locator('[data-act="all"]').first().click();
  await page.waitForFunction(()=>[...document.querySelectorAll("*")].some(el=>el.shadowRoot?.getElementById("inside")?.textContent==="٥"));
  assert.equal(deposits,1);
  await button("عودة من القرعة").click();
  await tab("مستواي").click();
  await button("جرّبي الترقية").click();
  await page.getByLabel("تقدّم الترقية التوضيحي").waitFor();
  await snap("unified-growth");
  await button("إغلاق").click();
  await button("شاهدي حركة اللقب").click();
  await snap("unified-badge");
  console.log("Plus unified card, activities, ticket deposit and garden passed");
}
module.exports={runUnified};
