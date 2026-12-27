// «تصفية» stays one word on a phone: in the captains' payments it broke letter by letter (finding 62).
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 const {page,settle}=await open({viewport:{width:390,height:844}});
 await page.evaluate(()=>{location.hash='captain-requests';});await settle();
 await page.locator('[data-popover="creq-filters"]>summary').waitFor();
 const lines=await page.evaluate(()=>{
  const word=document.createRange();word.selectNodeContents(document.querySelector('[data-popover="creq-filters"]>summary>span'));
  return new Set([...word.getClientRects()].map(r=>Math.round(r.top))).size;
 });
 assert.equal(lines,1,'«تصفية» is written on one line');
 console.log('console text size browser: the word stays whole on a phone');
}).catch(error=>{console.error(error);process.exit(1);});
