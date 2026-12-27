// Arabic and Persian digits in every number field of the console (watchDigits in console-ui.js): typed with a real key, held in
// a keyboard's composition or pasted, they are written in Latin digits at the caret, and what reaches the server is the number.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,mode,faults,settle}=await open({viewport}),name=viewport.width+': ',cdp=await context.newCDPSession(page);
  mode.answers.commerce_admin_data={categories:[],provinces:[{id:'p1',name:'دمشق',active:true}],areas:[{id:'a1',province_id:'p1',name:'المزة',delivery_fee:7,active:true,captain_id:'c1'}],audit:[],teams:[],memberships:[],media:[],settings:{}};
  mode.answers.admin_products=[{id:'x1',name:'وردة',price:100,active:true}];
  await page.reload();await page.waitForSelector('#page>*');await settle();
  // One key of an Arabic keyboard: the browser itself decides what the field makes of it.
  const key=async text=>{const more={key:text,code:'Digit1',windowsVirtualKeyCode:49};await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',text,...more});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',...more});};
  const keys=async text=>{for(const c of text)await key(c);};
  const compose=async text=>{for(let i=1;i<=text.length;i++)await cdp.send('Input.imeSetComposition',{text:text.slice(0,i),selectionStart:i,selectionEnd:i});await cdp.send('Input.insertText',{text});};
  const paste=async text=>{await page.evaluate(t=>{const box=document.createElement('textarea'),back=document.activeElement;(document.querySelector('dialog[open]')||document.body).append(box);box.value=t;box.select();document.execCommand('copy');box.remove();back.focus();},text);await page.keyboard.press('Control+v');};

  await page.evaluate(()=>{location.hash='orders';});await settle();
  await page.getByRole('button',{name:'طلب جديد'}).locator('visible=true').first().click();
  // The quantity comes with its product, which is chosen by typing (27 December 2026).
  await page.locator('#order-create [data-pick=product] input').fill('ورد');await page.locator('#order-create [role=option]').first().click();
  const qty=page.locator('#order-create [name=qty]'),empty=async()=>{await qty.focus();await page.keyboard.press('Control+a');await page.keyboard.press('Delete');};
  const typed=async(say,write,expected)=>{await empty();await write();assert.equal(await qty.inputValue(),expected,name+say);};
  await typed('an Arabic key',()=>keys('١٢'),'12');
  await typed('a Persian key',()=>keys('۴۵۶'),'456');
  await typed('Latin keys, as before',()=>page.keyboard.type('12'),'12');
  await typed('at the caret, not at the end',async()=>{await page.keyboard.type('57');await page.keyboard.press('Home');await key('١');},'157');
  await typed('over what is selected',async()=>{await page.keyboard.type('57');await page.keyboard.press('Control+a');await key('٣');},'3');
  await typed('a keyboard that composes',async()=>{await page.keyboard.type('5');await compose('١٢');},'512');
  await typed('a keyboard that commits at once',async()=>{await page.keyboard.type('5');await cdp.send('Input.insertText',{text:'١٢'});},'512');
  await typed('the Arabic decimal key',()=>keys('١٫٥'),'1.5');
  await typed('pasted with the Arabic signs',()=>paste('١٬٢٣٤٫٥'),'1234.5');
  await typed('pasted with commas and the marks around an isolated number',()=>paste('\u2066١٢،٣٤٥\u2069 '),'12345');
  await typed('pasted in Latin digits, as before',()=>paste('1,234'),'1234');

  // ---- what reaches the server ----
  await typed('the quantity of the order',()=>keys('١٢'),'12');
  for(const [field,value] of [['province','p1']])await page.locator('#order-create [name='+field+']').selectOption(value);
  for(const [field,value] of [['name','سمر'],['phone','0944123456'],['address','المزة، شارع 7']])await page.locator('#order-create [name='+field+']').fill(value);
  const [asked]=await Promise.all([page.waitForRequest(q=>q.url().endsWith('/rpc/commerce_admin_quote_direct_order')),page.locator('#order-create [name=area]').selectOption('a1')]);
  assert.deepEqual(asked.postDataJSON().p_items,[{product_id:'x1',qty:12}],name+'the server is asked for 12');

  // ---- a field for numbers that is a text field: a composed digit is shown first, then written in Latin ----
  await page.evaluate(()=>{const f=document.createElement('input');f.id='plain';f.inputMode='decimal';document.querySelector('#sheet').append(f);f.focus();});
  const plain=page.locator('#plain');await keys('٣٫');await compose('٢٥');assert.equal(await plain.inputValue(),'3.25',name+'a text field for numbers');
  await page.evaluate(()=>{const f=document.createElement('input');f.id='words';document.querySelector('#sheet').append(f);f.focus();});
  await key('٣');assert.equal(await page.locator('#words').inputValue(),'٣',name+'a field for words is left alone');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console digits browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
