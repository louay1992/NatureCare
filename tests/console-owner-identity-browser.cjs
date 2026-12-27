// The owner's identity window waits for a button. A section only the owner opens says first what it holds and why it asks;
// leaving it takes the window away. It once opened by itself, named no section and stayed after Back (finding 49).
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',email:'qa@example.test',factors:[{id:'f1',factor_type:'totp',status:'verified'}]};

withConsole(async open=>{
 const {page,mode,settle}=await open();
 const asked=[];
 mode.fail=route=>{const {pathname}=new URL(route.request().url());asked.push(pathname.split('/').pop());
  return route.fulfill(json(200,/\/auth\/v1\/user$/.test(pathname)?user:pathname.endsWith('/owner_has_strong_session')?false:[]));};
 const window=()=>page.locator('#owner-mfa-dialog').evaluate(d=>d.open);
 const seen={};
 for(const section of ['tsa','telecom','intros']){
  await page.evaluate(()=>{location.hash='settings';});await settle();
  await page.evaluate(to=>{location.hash=to;},section);await settle();
  const button=page.locator('#page').getByRole('button',{name:'تأكيد الهوية',exact:true}),steps=[await window()?'window':'no window',await button.count()?'button':'no button'];
  if(await button.count()){await button.click();await settle();}
  steps.push(await window()?'window':'no window');
  await page.goBack();await settle();
  steps.push(await window()?'window':'no window');
  seen[section]=steps.join(', ');
 }
 seen.read=asked.filter(name=>/^(owner_tsa|telecom_panel|owner_intros)$/.test(name)).length;
 const right='no window, button, window, no window';
 assert.deepEqual(seen,{tsa:right,telecom:right,intros:right,read:0},'on arrival, the button, after a press, after Back; nothing is read before the owner is known');
 console.log('console owner identity browser: the section explains itself, the window opens on a press and leaves with the section');
}).catch(error=>{console.error(error);process.exit(1);});
