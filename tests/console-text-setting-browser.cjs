// The text of the console follows the text size the person chose in the browser (finding 62).
// Page.setFontSizes is the browser's own setting: 16 is what it comes with, 32 is 200%.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 const {page,context}=await open({viewport:{width:390,height:844}});
 const cdp=await context.newCDPSession(page),size=()=>page.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize));
 const usual=await size();
 await cdp.send('Page.setFontSizes',{fontSizes:{standard:32}});await page.waitForTimeout(100);
 assert.equal(await size(),usual*2,'the text is twice as large at 200%');
 console.log('console text setting browser: the text follows the browser’s setting');
}).catch(error=>{console.error(error);process.exit(1);});
