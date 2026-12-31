// Same build and isolated API as the normal browser journey. New accounts begin without saved preferences.
const assert = require("node:assert/strict");
module.exports = async (page, shot) => {
  const visible = item => item.filter({ visible: true }).first();
  const press = name => visible(page.getByRole("button",{name,exact:true})).click();
  const tab = name => page.getByTestId("bottom-navigation").getByRole("tab",{name,exact:true}).click();
  const settle = async name => {
    await page.waitForTimeout(550);
    await shot(name);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,name);
    console.log("checked",name);
  };
  const choose = async (name) => {
    await press("مظهر التطبيق");
    const option=page.getByRole("radio",{name,exact:true});
    await option.click();
    assert.equal(await option.getAttribute("aria-checked"),"true");
    await press("مراجعة التغييرات");
    await press("اعتماد المظهر");
    await page.getByRole("heading",{name:"مظهر التطبيق",exact:true}).waitFor({state:"hidden"});
  };
  await page.fill('input[aria-label="رقم الموبايل"]',"0912345678");
  await page.fill('input[aria-label="كلمة المرور"]',"good");
  await press("تسجيل الدخول");
  const bar=page.getByTestId("bottom-navigation");
  await bar.getByTestId("jasmine-icon-home").waitFor();
  await page.getByTestId("portal-logo").waitFor();
  await settle("jasmine-home");
  // The flower leaves with its row and comes back with it, and the word under it answers a touch like its neighbours.
  const word=page.getByText("بلاس",{exact:true}).filter({visible:true}).first(), logo=page.getByTestId("portal-logo");
  const covers=()=>logo.evaluate(node=>{
    const box=node.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    return !!hit && (node===hit || node.contains(hit) || hit.contains(node) && getComputedStyle(hit).cursor==="pointer");
  });
  const scroller=await word.evaluateHandle(node=>{ while(node && !(node.scrollHeight>node.clientHeight+40 && /auto|scroll/.test(getComputedStyle(node).overflowY))) node=node.parentElement; return node; });
  await word.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  assert.equal(await covers(),true,"the flower answers in its row");
  await scroller.evaluate(node=>{node.scrollTop=node.scrollHeight;});
  await page.waitForTimeout(500);
  const place=await word.boundingBox(), top=await page.getByTestId("shell-header").boundingBox();
  const inView=place.y-30>top.y+top.height;
  if (page.viewportSize().height<500) assert.equal(inView,false,"on a phone turned sideways the row scrolls away");
  assert.equal(await covers(),inView,"the flower stays only while its row is on the screen");
  if (inView) {
    const mark=await logo.boundingBox(), plus=await page.getByTestId("portal-word").boundingBox();
    assert.ok(plus.y+plus.height/2<mark.y+mark.height/2,"«PLUS» stays above the flower after a scroll");
  }
  await settle("jasmine-home-scrolled");
  await scroller.evaluate(node=>{node.scrollTop=0;});
  await word.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  assert.equal(await covers(),true,"the flower comes back with its row");
  await word.click();
  await page.getByTestId("shell-header").getByRole("button",{name:"رجوع",exact:true}).waitFor();
  await settle("jasmine-plus");
  await press("رجوع");
  assert.equal(await page.getByTestId("supervisor-team-entry").count(),0);
  await tab("المنتجات");
  await visible(page.getByTestId("jasmine-picture-all")).waitFor();
  await settle("jasmine-products");
  await bar.getByTestId("jasmine-icon-box").waitFor();
  await tab("طلباتي");
  const card=page.getByTestId("orders-delivery");
  await card.waitFor();
  await settle("jasmine-orders");
  const all=page.getByRole("button",{name:/^الكل \(/}).first();
  const firstBox=await all.boundingBox();
  assert.ok(firstBox && firstBox.x>=0 && firstBox.x+firstBox.width<=page.viewportSize().width,"All orders stays in view after statuses and counts arrive");
  const detail=card.getByRole("button",{name:/^تفاصيل طلب/});
  const first=await detail.getAttribute("aria-label");
  await press("الطلب التالي");
  await page.waitForTimeout(460);
  assert.notEqual(await detail.getAttribute("aria-label"),first);
  await detail.click();
  await page.getByTestId("shell-header").getByText(/^طلب /).first().waitFor();
  await settle("jasmine-detail");
  await press("رجوع");
  await tab("حسابي");
  await settle("jasmine-account");
  const point=await page.getByTestId("portal-logo").boundingBox();
  const header=await page.getByTestId("shell-header").boundingBox();
  assert.ok(point && header && point.y < header.y+header.height,"Plus returns to the account header");
  await choose("الأصلي");
  await settle("original-account");
  assert.equal(await bar.getByTestId("jasmine-icon-home").count(),0);
  await tab("المنتجات");
  await settle("original-products");
  assert.equal(await page.getByTestId("jasmine-picture-all").count(),0);
  await tab("حسابي");
  await choose("الياسمين");
  await bar.getByTestId("jasmine-icon-home").waitFor();
  await settle("jasmine-restored");
  if (process.env.DESIGN_THEME) {
    // The order surfaces take the band of a palette that is not green.
    await tab("حسابي");
    await choose(process.env.DESIGN_THEME);
    await tab("طلباتي");
    await card.waitFor();
    assert.ok(!(await card.evaluate(node=>getComputedStyle(node).backgroundImage)).includes("rgb(6, 47, 32)"),"the delivery card follows the chosen palette");
    await settle("jasmine-orders-theme");
  }
};
