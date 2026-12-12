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
  let used=1, choice=null;
  const history=[{...base[1],id:"d1",prize_id:"p1",created_at:now(),ordinal:1}];
  const view=()=>({
    campaign:"bloom",title:"جوائز المحترفين",condition:"orders",threshold:3,progress:9,used,granted:3,spins:3-used,
    expires_at:next(10),ends_at:next(3),guarantee_reserved:used<3,
    bloom:{season:process.env.WHEEL_SEASON||"classic",max_spins:5,grace_days:7,guarantee_at:3,early_from:2,early_percent:5,special_role:"choice"},
    history, last_draw:history[0],pending_choice:choice,next_request:used<3?"req"+(used+1):null,
    prizes:base.map((p,i)=>({...p,weight:used===2?(i===7?1:0):used===3&&i===7?0:p.weight})),
  });
  return (name,request,j)=>{
    if(["marketer_reward_wheel","marketer_wheel_summary"].includes(name))j(view());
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
  const box=await dial.boundingBox();
  assert.ok(box.width>0 && Math.abs(box.width-box.height)<2 && box.x>=0 && box.x+box.width<=page.viewportSize().width+1);
  await page.getByTestId("reward-wheel-hub").click();
  await back.waitFor({timeout:15000});
  await snap("bloom-2");
  await back.click();
  await back.waitFor({state:"detached"});
  await snap("bloom-guarantee");
  await spin.click();
  await page.getByTestId("wheel-option-box").waitFor({timeout:15000});
  await snap("bloom-options");
  assert.equal(await spin.isDisabled(),true);
  await page.getByTestId("wheel-option-cash").click();
  await snap("bloom-selected");
  await spin.click();await back.waitFor();
  await snap("bloom-3");
  await back.click();
  await back.waitFor({state:"detached"});
  await page.getByRole("button",{name:"سجلّي",exact:true}).click();
  await page.getByTestId("wheel-history").scrollIntoViewIfNeeded();
  await snap("bloom-history");
  assert.equal(await spin.isDisabled(),true);
  await page.getByRole("button",{name:"الجوائز وفرص الفوز",exact:true}).click();
  await page.getByText("فرص الجوائز الحالية",{exact:true}).scrollIntoViewIfNeeded();
  await snap("bloom-odds");
}
module.exports={runBloom};
