// Explicit display fixture. The grant and race tests run against real migrations at the repo root.
const assert = require("node:assert/strict");
const now = () => new Date().toISOString();
const next = days => new Date(Date.now() + days * 86400000).toISOString();
function bloomFixture() {
  const options = [
    { id:"cash", kind:"cash", label:"رصيد مالي", value:25000 },
    { id:"score", kind:"points", label:"نقاط الاستبدال", value:1500, points_days:30 },
    { id:"box", kind:"product_delivery", label:"مجموعة العناية", value:1,
      terms:{channels:["personal"],units:1,valid_days:14,wheel_stock:true,sale_profit:5000} },
  ];
  const base = [
    ["cash","رصيد مالي",5000,19], ["points","نقاط",500,17], ["delivery_min","توصيل مجاني",1,15],
    ["gift_min","هدية مع الطلب",1,13], ["product_delivery","منتج مجاني",1,12],
    ["invoice_percent","خصم الفاتورة",10,10], ["product_amount","خصم على منتج",5000,9],
    ["cash","اختاري هديتكِ",0,5],
  ].map(([kind,label,value,n],i)=>({kind,label,value,id:"p"+i,remaining:n,weight:n,role:i===7?"choice":"regular"}));
  let used=1, choice=null, visible=true;
  const eligible_from=next(-6);
  const leaders=()=>{
    const rows=[["ليان",5,5,4],["سارة",4,3,3],[visible?"ميرا":null,3,used,used===3?2:1],[null,3,2,1],["نور",2,1,1]]
      .map(([name,n,spins,paid],i)=>({name,opportunities:n,spins,paid,rank:[1,2,3,3,5][i],grade:n*100,mine:i===2,
        awards:i===2?[{label:"نقاط",count:1},...(used===3?[{label:"رصيد",count:1}]:[])]:
        paid>1?[{label:"توصيل مجاني",count:1},{label:"نقاط",count:paid-1}]:[{label:"منتج",count:1}]}));
    return {podium:rows.slice(0,3),rows,me:rows[2],total:rows.length,ended:false,offset:0,limit:20,share_first_name:visible};
  };
  const history=[{...base[1],id:"d1",prize_id:"p1",created_at:now(),ordinal:1}];
  const view=()=>({
    eligible_from,share_first_name:visible,campaign:"bloom",title:"جوائز المحترفين",condition:"orders",threshold:3,progress:9,used,granted:3,spins:3-used,
    expires_at:next(10),ends_at:next(3),guarantee_reserved:used<3,
    bloom:{season:process.env.WHEEL_SEASON||"classic",max_spins:5,grace_days:7,guarantee_at:3,early_from:2,early_percent:5,special_role:"choice"},
    history, last_draw:history[0],pending_choice:choice,next_request:used<3?"req"+(used+1):null,
    prizes:base.map((p,i)=>({...p,weight:used===2?(i===7?1:0):used===3&&i===7?0:p.weight})),
  });
  return (name,request,j)=>{
    if(["marketer_reward_wheel","marketer_wheel_summary"].includes(name))j(view());
    else if(name==="marketer_wheel_leaderboard"){assert.equal(request.p_campaign,"bloom");j(leaders());}
    else if(name==="marketer_wheel_visibility"){assert.equal(typeof request.p_visible,"boolean");visible=request.p_visible;j(visible);}
    else if(name==="marketer_spin_reward_wheel"){
      const before=view();
      assert.equal(request.p_request,before.next_request);
      assert.ok(used<3);
      const p=before.prizes[used===1?4:7];
      used++;
      const draw={...p,id:"d"+used,ordinal:used,created_at:now(),prize_id:p.id,choice_pending:used===3};
      history.unshift(draw);
      if(used===3)choice={draw_id:draw.id,options};
      j({...view(),draw_prizes:before.prizes,draw});
    }else if(name==="marketer_wheel_choose"){
      assert.equal(request.p_draw,choice.draw_id);
      assert.equal(request.p_prize,"cash");
      choice=null;
      const draw=history[0]={...history[0],...options[0],id:request.p_draw,choice_pending:false,prize_id:request.p_prize};
      j({...view(),draw});
    }else return false;
    return true;
  };
}
async function runBloom({page,fixture,snap}){
  fixture.bloom=bloomFixture();
  const spin=page.getByTestId("reward-wheel-spin");
  const back=page.getByTestId("reward-wheel-back");
  const dial=page.getByTestId("reward-wheel-dial");
  const open=page.getByTestId("rewards-shortcut-wheel");
  await open.click();await dial.waitFor();
  await snap("bloom-1");
  const pref=page.getByTestId("wheel-visibility");
  for(const id of ["wheel-rules","wheel-standings","wheel-journal","wheel-home"]){
    const target=await page.getByTestId(id).boundingBox();
    assert.ok(target.width>=48 && target.height>=48,id);
  }
  await page.getByTestId("wheel-rules").click();
  assert.match(await page.getByTestId("wheel-eligibility").innerText(),/الأقدم/);
  await snap("eligible");
  await page.getByTestId("wheel-home").click();
  await dial.waitFor();
  assert.equal(await pref.getAttribute("aria-checked"),"true");
  await page.getByTestId("wheel-standings").click();
  await page.getByTestId("wheel-podium").waitFor();
  assert.match(await page.getByTestId("wheel-pace").innerText(),/فرصتان/);
  await page.waitForTimeout(820);
  await snap("leaders");
  await pref.click();
  await page.getByText(/الخصوصية مفعّلة · يظهر/).waitFor();
  await page.getByTestId("wheel-podium").waitFor();
  assert.equal(await pref.getAttribute("aria-checked"),"false");
  assert.doesNotMatch(await page.getByTestId("wheel-podium").innerText(),/ميرا/);
  await page.waitForTimeout(820);
  await snap("private");
  const mine=page.getByTestId("wheel-my-standing");
  await mine.evaluate(el=>el.scrollIntoView({block:"center"}));
  assert.match(await mine.innerText(),/الجوائز المصروفة/);
  await snap("rank-list");
  await page.getByText("الرجوع إلى القرص",{exact:true}).click();
  await dial.waitFor();
  assert.equal(await pref.getAttribute("aria-checked"),"false");
  await page.getByTestId("wheel-medallion").waitFor();
  // The sheet animates its height after leaving the long standings list. Both
  // circles can already be proportional while a parent still scales their height.
  await page.waitForFunction(()=>{
    const dial=document.querySelector('[data-testid="reward-wheel-dial"]');
    const seal=document.querySelector('[data-testid="reward-wheel-hub"]');
    const rect=dial?.getBoundingClientRect();
    return rect?.width>0 && Math.abs(rect.width-rect.height)<2 &&
      rect.left>=0 && rect.right<=innerWidth+1 &&
      Math.abs(seal?.getBoundingClientRect().width/rect.width-.277)<.01;
  });
  const box=await dial.boundingBox();
  assert.ok(box.width>0 && Math.abs(box.width-box.height)<2 && box.x>=0 && box.x+box.width<=page.viewportSize().width+1);
  const seal=page.getByTestId("reward-wheel-hub");
  assert.ok(Math.abs((await seal.boundingBox()).width/box.width-.277)<.01);
  await seal.click();
  if(process.env.REDUCED_MOTION!=="1"){
    await page.getByTestId("wheel-pointer-reading").waitFor();
    await page.waitForFunction(()=>{
      const el=document.querySelector('[data-testid="wheel-pointer-reading"]');
      return el?.textContent.includes("منتج مجاني")&&el.textContent.includes("12٪");
    });
  }
  await back.waitFor({timeout:15000});
  await snap("bloom-2");
  await back.click();
  await back.waitFor({state:"detached"});
  await page.getByTestId("wheel-guarantee").waitFor();
  assert.equal(await dial.count(),0);
  assert.match(await spin.innerText(),/افتحي هديتكِ/);
  await page.waitForTimeout(650);
  await snap("bloom-guarantee");
  await page.getByTestId("wheel-gift-open").click();
  await page.getByTestId("wheel-option-box").waitFor({timeout:15000});
  await snap("bloom-options");
  assert.equal(await spin.isDisabled(),true);
  const cash=page.getByTestId("wheel-option-cash");
  await cash.click();
  const art='svg[viewBox="0 0 40 40"]';
  const paths=el=>[...el.querySelectorAll("path")].map(path=>path.getAttribute("d"));
  const banknote=await cash.locator(art).evaluate(paths);
  assert.ok(banknote.length>0);
  await snap("bloom-selected");
  await spin.click();await back.waitFor();
  assert.deepEqual(await page.getByTestId("reward-wheel-celebration").locator(art).evaluate(paths),banknote);
  await snap("bloom-3");
  await back.click();
  await back.waitFor({state:"detached"});
  await page.getByRole("button",{name:"سجلّي",exact:true}).click();
  await page.getByTestId("wheel-history").scrollIntoViewIfNeeded();
  assert.deepEqual(await page.getByTestId("wheel-history").locator(art).first().evaluate(paths),banknote);
  await snap("bloom-history");
  assert.match(await page.getByTestId("wheel-history").innerText(),/رصيد مالي/);
  assert.equal(await spin.count(),0);
  await page.getByTestId("wheel-home").click();
  await spin.waitFor();
  assert.equal(await spin.isDisabled(),true);
  await page.getByRole("button",{name:"الجوائز وفرص الفوز",exact:true}).click();
  await page.getByText("فرص الجوائز الحالية",{exact:true}).scrollIntoViewIfNeeded();
  await snap("bloom-odds");
  await page.getByRole("dialog",{name:"فرص الفوز",exact:true}).getByRole("button",{name:"إغلاق",exact:true}).click();
  await page.getByTestId("wheel-home").waitFor({state:"detached"});
  await open.click();await dial.waitFor();
  assert.equal(await pref.getAttribute("aria-checked"),"false");
}
module.exports={runBloom};
