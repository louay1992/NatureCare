// Leaving a section with unsaved work (the leave guard of console-feedback.js, wired in console-app.js): one question, whatever
// the way out is (a link, Back, a typed address, closing the page). «رجوع» keeps the section, its window, the text and the
// address; «مغادرة» goes on, and what was open does not stay over the next section.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');

withConsole(async open=>{
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const {page,context,faults,settle}=await open({viewport}),name=viewport.width+': ';
  const confirm=page.locator('#confirm'),asks=()=>confirm.getByText('مغادرة التعديل؟').waitFor(),answer=text=>confirm.getByRole('button',{name:text,exact:true}).click();
  const go=async hash=>{await page.evaluate(h=>{location.hash=h;},hash);await page.waitForTimeout(150);};
  const now=()=>page.evaluate(()=>({route:document.getElementById('main').dataset.route,hash:location.hash.slice(1),windows:[...document.querySelectorAll('dialog[open]')].map(d=>d.id||d.className.split(' ')[0]).sort()}));
  const quiet=async(expected,message)=>{await page.waitForTimeout(350);assert.deepEqual(await now(),expected,name+message);};
  const closes=()=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});dispatchEvent(e);return !e.defaultPrevented;});

  // ---- the console's own editor (#sheet) ----
  await go('coverage');await settle();
  const add=page.locator('#page').getByRole('button',{name:'محافظة جديدة'}).first();
  await add.click();const field=page.locator('#sheet form input:not([type=checkbox]):not([type=hidden])').first();await field.waitFor();
  assert.equal(await closes(),true,name+'nothing typed yet: the page may close');
  await field.fill('كفرسوسة');assert.equal(await closes(),false,name+'the browser asks before the page closes');
  await go('finance');await asks();await answer('متابعة التعديل');
  await quiet({route:'coverage',hash:'coverage',windows:['sheet']},'the editor and the address stay, and it is not asked twice');
  assert.equal(await field.inputValue(),'كفرسوسة');
  await go('finance');await asks();await answer('مغادرة دون حفظ');
  await quiet({route:'finance',hash:'finance',windows:[]},'the editor is gone with its section');
  await page.goBack();await quiet({route:'coverage',hash:'coverage',windows:[]},'Back returns to the section');
  assert.equal(await closes(),true);
  // Closed by its own button: the same question.
  await add.click();await field.fill('كفرسوسة');await page.locator('#sheet [data-action="close"]').first().click();await asks();await answer('متابعة التعديل');
  await quiet({route:'coverage',hash:'coverage',windows:['sheet']},'closing the editor asks too');
  await page.locator('#sheet [data-action="close"]').first().click();await asks();await answer('مغادرة دون حفظ');await quiet({route:'coverage',hash:'coverage',windows:[]},'and closes on a yes');

  // ---- a section's own window (NatureCare Plus) ----
  await go('orders');await settle();await go('points');await settle();
  if(viewport.width<=760)await page.evaluate(()=>document.querySelector('#page [data-club-section="store"]').click());else await page.locator('#page [data-club-section="store"]').locator('visible=true').first().click();
  await page.locator('#page [data-club-act="new-offer"]').locator('visible=true').first().click();
  const title=page.locator('dialog.club-drawer input[name=name]');await title.fill('مجموعة العناية');
  // A typed address: a no leaves no extra step behind, so the next Back is the way to the orders again.
  await go('finance');await asks();await answer('متابعة التعديل');await quiet({route:'points',hash:'points',windows:['club-drawer']},'a typed address keeps it');
  await page.goBack();await asks();await answer('متابعة التعديل');
  await quiet({route:'points',hash:'points',windows:['club-drawer']},'Back over the club’s window keeps it');assert.equal(await title.inputValue(),'مجموعة العناية');
  await page.goBack();await asks();await answer('مغادرة دون حفظ');
  await quiet({route:'orders',hash:'orders',windows:[]},'and on a yes it does not stay over the orders');
  // Nothing typed: no question, and its window still goes with the section.
  await go('points');await settle();await page.locator('#page [data-club-act="new-offer"]').locator('visible=true').first().click();await title.waitFor();
  await page.goBack();await quiet({route:'orders',hash:'orders',windows:[]},'an untouched window closes with its section');
  assert.deepEqual(faults,[]);await context.close();
 }
 console.log('console leave browser: passed');
}).catch(error=>{console.error(error);process.exit(1);});
