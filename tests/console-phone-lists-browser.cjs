// Lists on a phone: a movement of a financial statement is a card, and nothing of it leaves the screen.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 const {page,mode,settle}=await open({viewport:{width:390,height:844}});
 mode.answers.admin_financial_people={rows:[{id:'one',person_type:'user',name:'مسوّقة دمشق',role:'marketer'}],has_more:false};
 mode.answers.admin_financial_statement={person:{id:'one',person_type:'user',name:'مسوّقة دمشق',role:'marketer'},summaries:[],kinds:[],has_more:false,
  rows:[{at:'2026-12-09T22:42:19Z',book:'wallet',entry_key:'l1',kind:'withdrawal',amount:-6000,before:11000,balance_after:5000,currency:'ل.س',detail:null}]};
 await page.evaluate(()=>{location.hash='financial-statements';});await settle();
 await page.locator('[data-finance-search] [name=search]').fill('دمشق');
 await page.locator('[data-finance-search] [type=submit]').click();await settle();
 await page.locator('.finance-person').click();await settle();
 const out=await page.locator('[data-finance-row]').evaluate(row=>[...row.querySelectorAll('*')].filter(e=>{const b=e.getBoundingClientRect();return b.width>2&&(b.left<-1||b.right>innerWidth+1);}).length);
 assert.equal(out,0,'nothing of the movement leaves the screen');
}).catch(error=>{console.error(error);process.exit(1);});
