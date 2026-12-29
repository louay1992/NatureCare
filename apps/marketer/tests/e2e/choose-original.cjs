// The legacy geometry suites exercise the original layout by selecting it from a real, fresh Jasmine account.
// No test-only app settings or storage writes. The same account has to read the choice back after a reload.
module.exports = async function chooseOriginal(page) {
  const bar = page.getByTestId("bottom-navigation");
  const tab = name => bar.getByRole("tab", { name, exact:true }).click();
  const button = name => page.getByRole("button", { name, exact:true }).filter({visible:true}).first();
  await bar.waitFor();
  await tab("حسابي");
  await button("مظهر التطبيق").click();
  const option = page.getByRole("radio", { name:"الأصلي", exact:true });
  await option.waitFor();
  if (await option.isChecked()) await button("إغلاق").click();
  else {
    await option.click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
  }
  await page.getByRole("heading",{name:"مظهر التطبيق",exact:true}).waitFor({state:"hidden"});
  await tab("الرئيسية");
  await bar.getByTestId("jasmine-icon-home").waitFor({state:"detached"});
};
