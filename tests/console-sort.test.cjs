const test=require('node:test');
const assert=require('node:assert/strict');

test('sorting: the first press on the names of the teams sorts them from the first letter',async()=>{
 const {nextSort}=await import('../console-sort.js');
 assert.equal(nextSort('teams','','name'),'name_asc');
});

test('sorting: the second press turns it round, and the third gives the list back as it was',async()=>{
 const {nextSort}=await import('../console-sort.js');
 assert.equal(nextSort('teams','name_asc','name'),'name_desc');
 assert.equal(nextSort('teams','name_desc','name'),'');
});

test('sorting: amounts and counts begin with the most, and another column with its own first direction',async()=>{
 const {nextSort}=await import('../console-sort.js');
 const presses=(list,column,from,n=4)=>Array.from({length:n},()=>from=nextSort(list,from,column));
 assert.deepEqual(presses('teams','marketers',''),['marketers_desc','marketers_asc','','marketers_desc']);
 // The captains come by name: that is what the third press goes back to.
 assert.deepEqual(presses('users:captain','due','name_asc'),['due_desc','due_asc','name_asc','due_desc']);
 assert.deepEqual(presses('users:captain','name','name_asc'),['name_desc','name_asc','name_desc','name_asc']);
 assert.equal(nextSort('teams','marketers_asc','name'),'name_asc');
 // Not a column of the list: nothing changes.
 assert.equal(nextSort('teams','name_asc','picture'),'name_asc');
});

test('sorting: a column that the list is sorted by already has two states, and the names of the server are kept',async()=>{
 const {nextSort,readSort}=await import('../console-sort.js');
 const presses=(list,column,from,n=4)=>Array.from({length:n},()=>from=nextSort(list,from,column));
 // The orders come newest first: that is their number from the last one.
 assert.deepEqual(presses('orders','number','newest'),['oldest','newest','oldest','newest']);
 assert.equal(nextSort('orders','total_desc','number'),'newest');
 assert.deepEqual(presses('orders','total','newest'),['total_desc','total_asc','newest','total_desc']);
 assert.deepEqual(readSort('orders','newest'),{column:'number',way:'desc'});
 assert.deepEqual(readSort('orders','customer_desc'),{column:'customer',way:'desc'});
 assert.equal(readSort('orders','updated'),null);
 assert.equal(readSort('teams',''),null);
 // A direction that the server does not have is not offered.
 assert.deepEqual(presses('stock','quantity','name'),['quantity','name','quantity','name']);
 assert.equal(nextSort('stock','name','name'),'name');
});

test('sorting: every name that is sent is one that the server knows',async()=>{
 const fs=require('node:fs'),path=require('node:path'),{SORTS,sortsOf}=await import('../console-sort.js');
 const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261231035800_list_sorts.sql'),'utf8');
 // The columns as the migration lists them, each list under the function that sorts it.
 const lists=[...sql.matchAll(/array\[((?:'[a-z]+'(?:, )?)+)\]/g)].map(m=>[...m[1].matchAll(/'([a-z]+)'/g)].map(x=>x[1]));
 const known=columns=>lists.some(list=>columns.every(x=>list.includes(x)));
 for(const list of ['teams','users:captain','users:marketer','users:supervisor','transfers','invoices']){
  const names=sortsOf(list);
  assert.ok(names.length>4,list);assert.ok(names.every(x=>/^[a-z]+_(asc|desc)$/.test(x)),list+': '+names);
  assert.ok(known(Object.keys(SORTS[list].columns)),list+': '+Object.keys(SORTS[list].columns));
 }
 // The orders keep the names they had, which an older server knows as well.
 assert.deepEqual(sortsOf('orders').filter(x=>!/^(customer|area|captain|status|total)_(asc|desc)$/.test(x)).sort(),['newest','oldest']);
 assert.ok(sortsOf('stock').every(x=>['name','quantity','recent'].includes(x)));
});

test('sorting: Arabic letters, numbers inside names, amounts as numbers, and the empty ones last both ways',async()=>{
 const {arrange}=await import('../console-sort.js');
 const rows=[{id:1,name:'فريق 10',n:'9'},{id:2,name:'فريق 2',n:100},{id:3,name:'',n:null},{id:4,name:'إدلب',n:20},{id:5,name:'أحمد',n:9},{id:6,name:null,n:undefined}];
 const columns={name:r=>r.name,n:r=>r.n},ids=value=>arrange(rows,value,columns).map(r=>r.id).join();
 assert.equal(ids('name_asc'),'5,4,2,1,3,6');
 assert.equal(ids('name_desc'),'1,2,4,5,3,6');
 // «9» and 9 are the same amount, and stay as they came.
 assert.equal(ids('n_asc'),'1,5,4,2,3,6');
 assert.equal(ids('n_desc'),'2,4,1,5,3,6');
 // Without a sort, or with one of another list, the rows as they came.
 assert.equal(ids(''),'1,2,3,4,5,6');
 assert.equal(ids('price_asc'),'1,2,3,4,5,6');
 assert.deepEqual(rows.map(r=>r.id),[1,2,3,4,5,6]);
});

test('sorting: a list that is on screen keeps its order while its rows change, until a heading is pressed',async()=>{
 const {createSorts}=await import('../console-sort.js');
 const sorts=createSorts(),columns={due:r=>r.due},ids=rows=>sorts.arrange('finance',rows,columns).map(r=>r.id).join();
 const rows=[{id:'a',due:5},{id:'b',due:9},{id:'c',due:1}];
 sorts.set('finance','due_asc');
 assert.equal(ids(rows),'c,a,b');
 // A payment changes a balance: the row says the new one where it stands.
 assert.equal(ids([{id:'a',due:5},{id:'b',due:0},{id:'c',due:1}]),'c,a,b');
 // A row that was not there comes in at its place; one that is filtered away and back returns to its own.
 assert.equal(ids([...rows,{id:'d',due:7}]),'c,a,d,b');
 assert.equal(ids(rows.slice(1)),'c,b');
 assert.equal(ids(rows),'c,a,b');
 // A press asks for the order of now, and so does coming back to the section.
 sorts.set('finance','due_desc');
 assert.equal(ids([{id:'a',due:5},{id:'b',due:0},{id:'c',due:1}]),'a,c,b');
 sorts.leave();
 assert.equal(sorts.of('finance'),'due_desc');
 assert.equal(ids(rows),'b,a,c');
});

test('sorting: a heading says its direction to the eye and to a reader, and its label stays plain text',async()=>{
 const {createSorts,heads}=await import('../console-sort.js');
 const sorts=createSorts({probe:async()=>true}),state={sorts},text=html=>html.replace(/<[^>]*>/g,'').trim();await sorts.learn();
 const th=heads(state,'teams');
 // A list that nothing sorts (the marketers without a team) has plain headings.
 assert.equal(heads(state,'')('name','المسوّقة'),'<th scope="col">المسوّقة</th>');
 assert.match(th('name','الفريق والكود'),/^<th scope="col"><button type="button" class="nc-sort" data-sort-by="teams:name" title="الترتيب: أبجديًا">/);
 assert.equal(text(th('name','الفريق والكود')),'الفريق والكود');
 sorts.set('teams','name_asc');
 assert.match(heads(state,'teams')('name','الفريق والكود'),/^<th scope="col" aria-sort="ascending"><button type="button" class="nc-sort" data-sort-by="teams:name" data-way="asc" title="الترتيب: عكس الأبجدية">/);
 assert.doesNotMatch(heads(state,'teams')('marketers','المفعّلات'),/aria-sort/);
 sorts.set('teams','name_desc');
 assert.match(heads(state,'teams')('name','الفريق والكود'),/aria-sort="descending".*title="العودة إلى الترتيب: رقم الفريق"/);
 // Not a column that sorts, and the box of the first cell before the label.
 assert.equal(th('','الإجراءات'),'<th scope="col">الإجراءات</th>');
 assert.match(th('name','الفريق',{attrs:' class="nc-tick-cell"',before:'<label></label>'}),/^<th scope="col" class="nc-tick-cell"><label><\/label><button/);
});

test('sorting: without the sorts of the server the headings are the plain ones, and nothing more is sent',async()=>{
 const {createSorts,heads}=await import('../console-sort.js');
 const server=async answer=>{const sorts=createSorts({probe:async()=>{if(answer==='offline')throw Error('Failed to fetch');return answer;}});sorts.set('teams','name_asc');await sorts.learn();return sorts;};
 let sorts=await server(false),state={sorts};
 assert.equal(heads(state,'teams')('name','الفريق'),'<th scope="col">الفريق</th>');
 assert.equal(sorts.of('teams'),'');
 assert.equal(sorts.param('teams'),null);
 // While it is asked, the room of the arrow is kept, so that nothing moves when it comes.
 sorts=await server('offline');state={sorts};
 assert.equal(heads(state,'teams')('name','الفريق'),'<th scope="col"><span class="nc-sort nc-sort-wait">الفريق</span></th>');
 assert.match(heads(state,'teams')('name','الفريق',{attrs:' class="wide"'}),/^<th scope="col" class="wide"><span class="nc-sort nc-sort-wait">/);
 assert.equal((await server(true)).param('teams'),'name_asc');
 // The lists that are in the browser wait for no server.
 state={sorts:await server(false)};
 assert.match(heads(state,'finance')('due','المستحق'),/data-sort-by="finance:due"/);
 // A page drawn alone, as in the tests of the sections, has plain headings.
 assert.equal(heads({},'teams')('name','الفريق'),'<th scope="col">الفريق</th>');
});

test('sorting: a sort that the server refuses after all is dropped, and anything else that goes wrong is not taken for it',async()=>{
 const {createSorts}=await import('../console-sort.js');
 const sorts=createSorts();sorts.set('teams','name_asc');
 assert.equal(sorts.refused({message:'Failed to fetch'},'teams'),false);
 assert.equal(sorts.of('teams'),'name_asc');
 assert.equal(sorts.refused({code:'P0001',message:'ترتيب غير معروف'},'teams'),true);
 assert.equal(sorts.of('teams'),'');
 // Without a sort there is nothing to drop: a missing function is the fault of the list itself.
 assert.equal(sorts.refused({code:'PGRST202'},'teams'),false);
});

test('sorting: the menu of a phone offers the useful directions and the one that is chosen',async()=>{
 const {sortOptions}=await import('../console-sort.js');
 assert.deepEqual(sortOptions('teams',''),[['','رقم الفريق'],['name_asc','اسم الفريق: أبجديًا'],['marketers_desc','المفعّلات: الأكثر أولًا'],['marketers_asc','المفعّلات: الأقل أولًا'],['supervisor_asc','المشرفة: أبجديًا'],['pending_desc','طلبات الانضمام: الأكثر أولًا'],['pending_asc','طلبات الانضمام: الأقل أولًا']]);
 assert.ok(sortOptions('teams','name_desc').some(([value,label])=>value==='name_desc'&&label==='اسم الفريق: عكس الأبجدية'));
 // The menu of the orders is the one it was, with the columns that a newer server sorts.
 assert.deepEqual(sortOptions('orders','newest',{server:false}),[['newest','الأحدث أولًا'],['oldest','الأقدم أولًا'],['updated','آخر تحديث'],['total_desc','الأعلى مبلغًا'],['total_asc','الأقل مبلغًا']]);
 assert.deepEqual(sortOptions('orders','newest').slice(5),[['customer_asc','الزبون: أبجديًا'],['captain_asc','الكابتن: أبجديًا'],['area_asc','المنطقة: أبجديًا'],['status_asc','الحالة: الجديدة أولًا']]);
});
