// The text of the console follows the text size the person chose in the browser (finding 62).
// Page.setFontSizes is the browser's own setting: 16 is what it comes with, 32 is 200%.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 const {page,context,settle}=await open({viewport:{width:390,height:844}});
 const cdp=await context.newCDPSession(page),size=()=>page.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize));
 const usual=await size();
 await cdp.send('Page.setFontSizes',{fontSizes:{standard:32}});await page.waitForTimeout(100);
 assert.equal(await size(),usual*2,'the text is twice as large at 200%');
 // At 150% a phone has no room for two dates side by side: the end of each year was cut.
 await cdp.send('Page.setFontSizes',{fontSizes:{standard:24}});
 const dates={};
 for(const section of ['profitability','peer-cash','custody-reconciliation']){
  await page.evaluate(to=>{location.hash=to;},section);await settle();
  // The dates of these two lists wait in the sheet of their filters.
  const sheet=page.locator('#page details.pl-sheet:has(input[type=date])>summary');if(await sheet.count()){await sheet.first().click();await page.waitForTimeout(300);}
  dates[section]=await page.locator('#page input[type=date]:visible').evaluateAll(all=>all.map(input=>{
   const whole=input.cloneNode();whole.style.cssText='position:absolute;inline-size:max-content';input.after(whole);
   const room=Math.round(input.getBoundingClientRect().width-whole.getBoundingClientRect().width);whole.remove();return room>=0?'whole':'cut by '+-room+'px';
  }));
 }
 const right=['whole','whole'];
 assert.deepEqual(dates,{'profitability':right,'peer-cash':right,'custody-reconciliation':right},'a date is written whole at 150% on a phone');
 console.log('console text setting browser: the text follows the browser’s setting');
}).catch(error=>{console.error(error);process.exit(1);});
