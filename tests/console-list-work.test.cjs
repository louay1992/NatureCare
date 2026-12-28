// Working on several records of a list at once (console-list-work.js): what is ticked, what the console says after a step,
// and the letters of the keyboard (console-shortcuts.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-list-work.js');
const rows=(from,to)=>Array.from({length:to-from+1},(_,i)=>({id:'o'+(from+i),title:'الطلب #'+(from+i)}));

test('what is ticked stays through paging and goes with the filter',async()=>{
 const {createPicks}=await load(),picks=createPicks(50),[one,two]=rows(1,2);
 picks.keep('all');picks.set(one,true);picks.set(two,true);
 // The next page, a repaint and a live update draw the same list.
 assert.equal(picks.keep('all'),false);
 assert.deepEqual(picks.ids,['o1','o2']);
 assert.equal(picks.has('o1'),true);assert.equal(picks.has('o3'),false);
 picks.set(one,false);
 assert.deepEqual(picks.ids,['o2']);
 picks.choosing=true;
 assert.equal(picks.keep('waiting'),true,'another filter is another list');
 assert.equal(picks.size,0);assert.equal(picks.choosing,true,'the phone goes on choosing in the new list');
});

test('a step takes fifty at most, and the page says how much of it is ticked',async()=>{
 const {createPicks}=await load(),picks=createPicks(50);picks.keep('all');
 assert.equal(picks.page(rows(1,30)),'none');
 assert.equal(picks.setAll(rows(1,30),true),0);
 assert.equal(picks.page(rows(1,30)),'all');assert.equal(picks.page(rows(1,40)),'some');assert.equal(picks.page(rows(31,40)),'none');
 assert.equal(picks.page([]),'none');
 // The rest of the next page has no room: the first ones are taken, and how many were left out is said.
 assert.equal(picks.setAll(rows(31,60),true),10);
 assert.equal(picks.size,50);assert.equal(picks.has('o50'),true);assert.equal(picks.has('o51'),false);
 assert.equal(picks.set(rows(51,51)[0],true),false);assert.equal(picks.set(rows(3,3)[0],true),true,'one that is ticked already is no more');
 picks.setAll(rows(1,30),false);
 assert.deepEqual(picks.ids,rows(31,50).map(r=>r.id));
 // After a step only what was refused stays.
 picks.drop(rows(31,48).map(r=>r.id));
 assert.deepEqual(picks.list.map(r=>r.title),['الطلب #49','الطلب #50']);
});

const words={did:['أُسند','أُسندت'],not:'لم يُسند',was:'الإسناد قائم من قبل'};
const answer=(done,already,refused,more={})=>({done,already,refused,undo_until:'2026-12-27T09:05:00Z',results:[
 ...Array.from({length:done},(_,i)=>({order_id:'d'+i,order_no:100+i,state:'done',reason:null,captain:'سامي'})),
 ...Array.from({length:already},(_,i)=>({order_id:'a'+i,order_no:200+i,state:'already',reason:null})),
 ...Array.from({length:refused},(_,i)=>({order_id:'r'+i,order_no:300+i,state:'refused',reason:i%2?'لا كابتن فعال لمنطقة الطلب؛ يلزم اختيار كابتن':'لا يمكن إسناد هذا الطلب'}))],...more});
const order=r=>({id:r.order_id,title:'الطلب #'+r.order_no});

test('a step says what was done, what was so already and what was refused, and never «done» for a part',async()=>{
 const {readStep}=await load(),say=(d,a,r,more)=>readStep(answer(d,a,r,more),{words,noun:'طلب',item:order});
 assert.deepEqual([say(1,0,0).text,say(1,0,0).kind],['أُسند الطلب #100.','success']);
 assert.equal(readStep(answer(1,0,0),{words,noun:'طلب',item:order,detail:r=>' إلى '+r.captain}).text,'أُسند الطلب #100 إلى سامي.');
 assert.equal(say(2,0,0).text,'أُسند طلبان.');assert.equal(say(3,0,0).text,'أُسندت 3 طلبات.');assert.equal(say(12,0,0).text,'أُسند 12 طلبًا.');
 assert.equal(say(12,3,0).text,'أُسند 12 طلبًا، و3 طلبات بلا تغيير.');
 const part=say(12,0,2);
 assert.deepEqual([part.text,part.kind],['أُسند 12 طلبًا، ورُفض طلبان.','info'],'a part is not a success');
 assert.equal(say(3,1,3).text,'أُسندت 3 طلبات، وطلب واحد بلا تغيير، ورُفضت 3 طلبات.');
 // What is left is named with its reason, in the order of the answer.
 assert.deepEqual(part.left.map(x=>[x.id,x.title,x.reason,x.state]),[['r0','الطلب #300','لا يمكن إسناد هذا الطلب','refused'],['r1','الطلب #301','لا كابتن فعال لمنطقة الطلب؛ يلزم اختيار كابتن','refused']]);
 assert.deepEqual(part.over,Array.from({length:12},(_,i)=>'d'+i),'what is finished is no longer ticked');
});

test('a step that did nothing says so with its reason',async()=>{
 const {readStep}=await load(),say=(d,a,r,more)=>readStep(answer(d,a,r,more),{words,noun:'طلب',item:order});
 assert.deepEqual([say(0,0,1).text,say(0,0,1).kind],['لم يُسند الطلب #300: لا يمكن إسناد هذا الطلب.','error']);
 // One reason for all is said once; several are listed beside the orders.
 const same=answer(0,0,3);for(const r of same.results)r.reason='غير مسموح';
 assert.equal(readStep(same,{words,noun:'طلب',item:order}).text,'لم يُسند أي طلب: غير مسموح.');
 assert.equal(say(0,0,3).text,'لم يُسند أي طلب، ولكل طلب سببه.');
 assert.deepEqual([say(0,1,0).text,say(0,1,0).kind],['الطلب #200 بلا تغيير: الإسناد قائم من قبل.','info']);
 assert.equal(say(0,3,0).text,'3 طلبات بلا تغيير: الإسناد قائم من قبل.');
 assert.equal(say(0,2,1).text,'طلبان بلا تغيير، ورُفض طلب واحد.');
 // What was so already may have a reason too (a note that was not written): it is told like the refused.
 const noted=answer(1,1,0);noted.results[1].reason='الطلب مؤجل إلى الموعد نفسه؛ لم تُسجَّل الملاحظة أو موعد التذكير';
 assert.deepEqual(readStep(noted,{words,noun:'طلب',item:order}).left.map(x=>[x.id,x.state]),[['a0','already']]);
});

test('«تراجع» is offered only for what the server can take back, and tells what it did not',async()=>{
 const {readStep,readUndo}=await load();
 assert.equal(readStep(answer(2,0,0),{words,noun:'طلب',item:order}).undo,true);
 assert.equal(readStep(answer(2,0,0,{undo_until:null}),{words,noun:'طلب',item:order}).undo,false);
 const undone=(done,refused)=>readUndo(answer(done,0,refused),{noun:'طلب',item:order});
 assert.deepEqual([undone(1,0).text,undone(1,0).kind],['عاد الطلب #100 كما كان.','success']);
 assert.equal(undone(12,0).text,'شمل التراجع 12 طلبًا.');assert.equal(undone(2,0).text,'شمل التراجع طلبين.');
 assert.deepEqual([undone(10,2).text,undone(10,2).kind],['شمل التراجع 10 طلبات، ولم يشمل طلبين.','error'],'a refusal waits until it is read');
 assert.equal(undone(2,1).text,'شمل التراجع طلبين، ولم يشمل الطلب #300: لا يمكن إسناد هذا الطلب.');
 assert.equal(undone(0,1).text,'لم يحدث التراجع: لا يمكن إسناد هذا الطلب.');
 assert.equal(undone(0,2).text,'لم يحدث التراجع عن أي طلب.');
});

test('an answer that was lost is not told as a refusal',async()=>{
 const {readStep}=await load(),r=(n,state,more={})=>({order_id:'a'+n,order_no:n,state,...more}),say=results=>readStep({done:results.filter(x=>x.state==='done').length,already:0,refused:results.filter(x=>x.state==='refused').length,results},{words,noun:'طلب',item:order}).text;
 assert.equal(say([r(1,'done'),r(2,'done'),r(3,'refused',{reason:'لم يصل جواب الخادم',lost:true})]),'أُسند طلبان، وبقي طلب واحد بلا جواب من الخادم.');
 assert.equal(say([r(1,'done'),r(2,'refused',{reason:'غير مسموح'}),r(3,'refused',{lost:true}),r(4,'refused',{lost:true})]),'أُسند طلب واحد، ورُفض طلب واحد، وبقي طلبان بلا جواب من الخادم.');
});

test('several answers of one press are read as one',async()=>{
 const {joinSteps}=await load(),joined=joinSteps([answer(2,1,0,{request:'a'}),answer(1,0,1,{request:'b',undo_until:null})]);
 assert.deepEqual([joined.done,joined.already,joined.refused,joined.results.length],[3,1,1,5]);
 assert.deepEqual(joined.undo,['a'],'only a part that can be taken back is');
});

const plain=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
test('a tick box says which record it ticks, and an account that only reads gets none',async()=>{
 const {createPicks,tick,tickAll,tickLine}=await load(),picks=createPicks();picks.keep('all');picks.ready=true;
 const [one]=rows(1,1);picks.set(one,true);
 assert.match(tick(picks,'o1','الطلب #1'),/<input type="checkbox" data-pick="o1" aria-label="تحديد الطلب #1"[^>]* checked>/);
 assert.doesNotMatch(tick(picks,'o2','الطلب #2'),/ checked/);
 assert.match(tick(picks,'x"><b>','<i>'),/data-pick="x&quot;&gt;&lt;b&gt;" aria-label="تحديد &lt;i&gt;"/);
 assert.match(tickAll(picks),/data-pick-all[^>]*aria-label="تحديد الكل في الصفحة"/);
 assert.equal(plain(tickAll(picks)),'','the heading of the column keeps its own name');
 // A card is drawn as it was until the phone starts choosing.
 assert.equal(tickLine(picks,'o1','الطلب #1','<b>1</b>'),'<b>1</b>');
 picks.choosing=true;
 assert.match(tickLine(picks,'o1','الطلب #1','<b>1</b>'),/^<div class="nc-tick-line" role="listitem" data-pick-row="o1" data-picked><label class="nc-tick">.*<b>1<\/b><\/div>$/);
 for(const none of [null,createPicks()]){assert.equal(tick(none,'o1','x'),'');assert.equal(tickAll(none),'');assert.equal(tickLine(none,'o1','x','<b>1</b>'),'<b>1</b>');}
});

const actions=[['assign','إسناد لكابتن المنطقة'],['later','تأجيل'],['way','خرج للتوصيل'],['silent','لم يرد'],['closed','مغلق']].map(([id,label])=>({id,label,icon:'truck'}));
test('the bar counts in correct Arabic and shows three actions at most, the others under «المزيد»',async()=>{
 const {barHTML}=await load(),bar=(more={})=>barHTML({count:3,noun:'طلب',actions,room:3,page:'some',...more});
 for(const [n,text] of [[1,'طلب محدد واحد'],[2,'طلبان محددان'],[3,'3 طلبات محددة'],[12,'12 طلبًا محددًا']])assert.match(plain(bar({count:n})),new RegExp('^'+text+' '));
 const buttons=html=>[...html.matchAll(/data-bar="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(buttons(bar().split('<details')[0]),['assign','later','way']);
 assert.deepEqual(buttons(bar().split('<details')[1].split('</details>')[0]),['silent','closed']);
 assert.match(plain(bar()),/المزيد/);
 // One more than there is room for would be a menu of one: it stands with the others.
 assert.doesNotMatch(bar({actions:actions.slice(0,3)}),/<details/);
 assert.deepEqual(buttons(bar({room:2,actions:actions.slice(0,3)}).split('<details')[0]),['assign','later']);
 assert.match(bar({away:2}),/منها طلبان خارج هذه الصفحة/);assert.doesNotMatch(bar(),/خارج هذه الصفحة/);
 // Nothing ticked yet on a phone: the bar says what to do, and its actions wait.
 const empty=bar({count:0,choosing:true,page:'none'});
 assert.match(plain(empty),/لا طلبات محددة/);assert.match(empty,/data-bar="assign"[^>]*disabled/);
 assert.match(empty,/data-pick-page/);assert.match(plain(bar({choosing:true,page:'all'})),/إلغاء تحديد الصفحة/);
});

test('what was refused is listed with its reason and a way to it',async()=>{
 const {barHTML}=await load();
 const html=barHTML({count:2,noun:'طلب',actions,room:3,page:'some',open:'order',report:{title:'رُفض طلبان',rows:[
  {id:'r0',title:'الطلب #300',who:'نور <الخطيب>',reason:'لا يمكن إسناد هذا الطلب',state:'refused'},{id:'r9',title:'',reason:'الطلب غير موجود',state:'refused'}]}});
 assert.match(html,/<button type="button" class="nc-pickbar-open" data-action="order" data-value="r0">/);
 assert.match(plain(html),/الطلب #300 نور &lt;الخطيب&gt; لا يمكن إسناد هذا الطلب/);
 assert.doesNotMatch(html,/data-value="r9"/,'what does not exist has no way to it');assert.match(plain(html),/الطلب غير موجود/);
 // One reason for several is written once, beside the way to each of them.
 const rows=['r1','r2','r3'].map((id,i)=>({id,title:'الطلب #'+(i+1),who:'هبة',reason:i<2?'لا يمكن إسناد هذا الطلب':'سبب آخر',state:'refused'}));
 const same=barHTML({count:3,noun:'طلب',actions,room:3,page:'some',open:'order',report:{title:'3 طلبات مرفوضة',rows}});
 assert.equal(plain(same).split('لا يمكن إسناد هذا الطلب').length,2);assert.equal((same.match(/<li>/g)||[]).length,2);
 assert.match(plain(same),/الطلب #1 الطلب #2 لا يمكن إسناد هذا الطلب الطلب #3 هبة سبب آخر/);
});

const shortcuts=()=>import('../console-shortcuts.js');
const press=(code,key,more={})=>({code,key,...more});
test('a letter is found by its place on an Arabic keyboard, and by its name on another Latin one',async()=>{
 const {shortcut}=await shortcuts();
 for(const [code,latin,arabic,want] of [['KeyJ','j','ت','j'],['KeyK','k','ن','k'],['KeyX','x','ء','x'],['KeyA','a','ش','a'],['KeyZ','z','ئ','z']]){
  assert.equal(shortcut(press(code,latin)),want);assert.equal(shortcut(press(code,arabic)),want);assert.equal(shortcut(press(code,latin.toUpperCase())),want);
 }
 // A French keyboard has A where the others have Q.
 assert.equal(shortcut(press('KeyQ','a')),'a');assert.equal(shortcut(press('KeyA','q')),null);
 assert.equal(shortcut(press('Slash','/')),'/');assert.equal(shortcut(press('Slash','ظ')),'/');assert.equal(shortcut(press('NumpadDivide','/')),'/');
 assert.equal(shortcut(press('Slash','?',{shiftKey:true})),'?');assert.equal(shortcut(press('Slash','؟',{shiftKey:true})),'?');assert.equal(shortcut(press('Minus','?',{shiftKey:true})),'?');
 assert.equal(shortcut(press('Digit7','/',{shiftKey:true})),'/');assert.equal(shortcut(press('Slash','-')),null,'a German dash');
});

test('with Ctrl, Alt or Cmd, or while a word is composed, a letter is no shortcut',async()=>{
 const {shortcut}=await shortcuts();
 for(const with_ of ['ctrlKey','altKey','metaKey','isComposing'])assert.equal(shortcut(press('KeyZ','z',{[with_]:true})),null);
 assert.equal(shortcut(press('KeyB','b')),null);assert.equal(shortcut(press('Enter','Enter')),null);
});

test('the list of shortcuts names only what works here',async()=>{
 const {shortcutRows,shortcutsHTML}=await shortcuts();
 const keys=rows=>rows.map(r=>r.keys.join('+'));
 const all=shortcutRows({list:'طلب',picks:true,actions:[{key:'A',label:'إسناد لكابتن المنطقة'},{label:'تأجيل'}],search:true});
 assert.deepEqual(keys(all),['J+K','Enter','X','A','Z','/','Ctrl K','?','Esc']);
 assert.equal(all[2].text,'تحديد الطلب');assert.equal(all[3].text,'إسناد لكابتن المنطقة');
 assert.deepEqual(keys(shortcutRows({list:'طلب',search:true})),['J+K','Enter','Z','/','Ctrl K','?','Esc'],'an account that only reads ticks nothing');
 assert.deepEqual(keys(shortcutRows({})),['Z','Ctrl K','?','Esc']);
 assert.match(shortcutsHTML(all),/<kbd dir="ltr">J<\/kbd>/);assert.match(plain(shortcutsHTML(all)),/^اختصارات لوحة المفاتيح/);
});

test('the quick search finds the filters an account may read, and the steps by their names alone',async()=>{
 const {filterResults,stepResults,commandResults,groupSearch}=await import('../console-daily-search.js'),all=()=>true;
 assert.equal(filterResults('بلا كابتن',all)[0].id,'order-view~waiting');assert.equal(filterResults('متابعات متأخره',all)[0].id,'ops-tab~overdue');
 assert.deepEqual(filterResults('طلبات',route=>route==='catalogue'),[],'a section the account cannot open has no filter');
 assert.ok(filterResults('',route=>route==='orders').every(f=>f.route==='orders'&&f.type==='filter'));
 assert.equal(commandResults('اختصارات',all)[0].id,'keys-help');
 // Every ready filter of the orders is one the list has.
 const {QUICK_VIEWS}=await import('../console-orders.js');
 assert.deepEqual(filterResults('',all).filter(f=>f.action==='order-view').map(f=>f.value),QUICK_VIEWS.map(v=>v[0]));
 const steps=[{id:'list~assign',title:'إسناد لكابتن المنطقة',icon:'truck',on:'الطلب #10'},{id:'open~1',title:'كتابة ملاحظة',on:'الطلب #10'}];
 assert.deepEqual(stepResults('اسناد',steps).map(s=>[s.type,s.id,s.subtitle]),[['step','list~assign','الطلب #10']]);
 assert.deepEqual(stepResults('الطلب #10',steps),[],'the name of the order brings the order, not what would change it');
 assert.deepEqual(groupSearch([...stepResults('',steps),...filterResults('بلا كابتن',all)],[],()=>false).map(([label])=>label),['إجراءات متاحة الآن','فلاتر جاهزة']);
});

test('a row stays one step of the Tab key: its box is reached by X from the row, and on a phone by itself',async()=>{
 const {createPicks,tick,tickLine}=await load(),picks=createPicks(50);picks.keep('all');picks.ready=true;
 assert.match(tick(picks,'o1','الطلب #1'),/data-pick="o1"[^>]*tabindex="-1"/);
 picks.choosing=true;assert.doesNotMatch(tickLine(picks,'o1','الطلب #1','<b></b>'),/tabindex/);
});
