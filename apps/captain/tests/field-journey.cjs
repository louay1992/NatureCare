// Same local fixtures as the confirmation journey, no dialler or external messages.
const assert = require("node:assert/strict");
const path = require("node:path");
module.exports = async ({page,id,calls,base,out})=>{
  const ui=k=>page.getByTestId(k);
  const panel=()=>ui("sheet-panel").last();
  const click=name=>panel().getByRole("button",{name,exact:true}).first().click();
  const writes=()=>calls.filter(c=>/\/(captain_deliver_order|set_order_status|captain_update_order_status|captain_set_plan|captain_postpone_order|captain_confirm_payment|captain_set_call_reminder)$/.test(c.path));
  const before=writes().length;
  const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(250);
    await page.screenshot({path:path.join(out,"field-"+label+".png"),animations:"disabled"});
  };
  await page.setViewportSize({width:390,height:844});
  const detail=ui("order-"+id).getByRole("button",{name:/^تفاصيل الطلب/});
  await detail.scrollIntoViewIfNeeded();
  await detail.evaluate(n=>n.addEventListener("click",()=>performance.mark("nc-tap"),{once:true,capture:true}));
  await detail.click();
  await ui("details-door").waitFor();
  const ms=await page.evaluate(()=>performance.measure("nc-details","nc-tap").duration);
  console.log("Web fixture detail control visible, ms",Math.round(ms),"target <250, not device latency");
  await shot("details");
  await ui("details-door").click();
  await ui("door-amount").waitFor();
  await page.getByLabel("النقد الذي أعطاك الزبون").fill("١٠٠٠٠٠");
  await panel().getByText(/أعد للزبون.*35,000/).waitFor();
  await shot("cash");
  await ui("door-quote").click();
  const display=ui("customer-display");
  await display.waitFor();
  const visible=await display.innerText();
  for(const secret of [base.customer_name,base.customer_phone,base.customer_address,base.note,"الربح","العهدة"])
    assert(!visible.includes(secret),"customer mode leaked private order data");
  assert(visible.includes(base.order_items[0].products.name)&&visible.includes("65,000"));
  await shot("customer");
  await display.getByRole("button",{name:"عودة للكابتن"}).click();
  await click("إغلاق");
  await ui("details-door").waitFor();
  await page.evaluate(()=>{window.open=()=>null});
  await click("اتصال");
  await page.evaluate(()=>{
    Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(200);
  await page.evaluate(()=>{
    delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await ui("call-review").waitFor();
  await shot("call");
  await click("لم يتم الرد");
  await ui("status-choice-no_answer").waitFor();
  const save = panel().getByRole("button",{name:"احفظ: لم يتم الرد",exact:true});
  await save.waitFor();
  assert.ok(await save.isEnabled());
  await shot("review");
  assert.equal(writes().length,before,"calculating, reviewing and resuming cannot record a result");
};
