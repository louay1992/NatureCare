const assert=require('node:assert/strict');
const test=require('node:test');

test('named directory views store typed criteria and never copy rows or hidden privileges',async()=>{
 const {criteria,normalizeView}=await import('../console-daily-views.js');
 const template=criteria({route:'staff',users:{role:'marketer',query:'',withoutTeam:true,result:{rows:[{balance:230}]}}});
 assert.deepEqual(template,{role:'marketer',query:'',withoutTeam:true});
 assert.equal(criteria({route:'staff',users:{role:'admin'}}),null);
 assert.equal(criteria({route:'teams',teams:{tab:'practice'}}),null);
 assert.equal(normalizeView(template,{...template,role:'admin'}),null);
 assert.equal(normalizeView(template,{...template,withoutTeam:'yes'}),null);
 assert.deepEqual(normalizeView(template,{...template,canEdit:true}),template);
 assert.equal(normalizeView({statuses:[]},{statuses:['<input>']}),null);
 assert.deepEqual(normalizeView({statuses:[]},{statuses:['in_delivery']}),{statuses:['in_delivery']});
});

test('the last orders search is not shared between operators',async t=>{
 const m=await import('../console-orders.js');
 const previous=global.localStorage;
 t.after(()=>{if(previous===undefined)delete global.localStorage;else global.localStorage=previous;});
 const store=new Map();
 global.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 m.rememberOrderFilters({...m.blankOrderFilters(),search:'test query'},'qa-a');
 assert.equal(m.blankOrders('qa-a').filters.search,'test query');
 assert.equal(m.blankOrders('qa-b').filters.search,'');
 assert.equal(m.blankOrders().filters.search,'');
});

test('linked search requests only permitted sources and keeps different identities separate',async()=>{
 const {relatedSearch,groupSearch,searchMarkup}=await import('../console-daily-search.js');
 const calls=[];
 const backend={
  users:async(role,q)=>{calls.push([role,q]);return {rows:[{id:'m1',team_id:'t3',team_code:'7'}]};},
  rpc:async(name,args)=>{calls.push([name,args.p_search]);return {rows:[{person_type:'user',id:'u3'}]};}
 };
 await relatedSearch(backend,'0900000001',()=>false);
 assert.deepEqual(calls,[]);
 const result=await relatedSearch(backend,'+963 900 000 001',s=>s==='staff');
 assert.deepEqual(calls,[['marketer','0900000001']]);
 assert.equal(result.linkedTeams,undefined);
 const finance=await relatedSearch(backend,'0900000001',s=>s==='financial-statements');
 assert.equal(finance.statements[0].id,'u3');
 assert.equal(calls.length,2);
 const rows=groupSearch([{type:'team',id:'t3'},{type:'route',id:'finance'}],
  [{type:'team-row',teamId:'t3',id:'7',title:'<b>QA</b>'},{type:'statement',id:'user~u3'}],s=>s==='teams');
 assert.equal(rows.length,1);assert.equal(rows[0][1].length,1);
 assert.ok(searchMarkup(rows,()=>'').includes('&lt;b&gt;QA&lt;/b&gt;'));
});

test('sequential review uses absolute server offsets, excludes stale roles and secondary tabs',async()=>{
 const {cursor}=await import('../console-daily-sequence.js');
 const result={total:125,offset:50,rows:[{id:'a'},{id:'b'}],role:'marketer'};
 const s={route:'staff',users:{role:'marketer',result},teams:{tab:'memberships',result}};
 assert.equal(cursor(s,'staff','b').position,51);
 s.users.role='captain';assert.equal(cursor(s,'staff','a'),null);
 s.route='teams';assert.equal(cursor(s,'teams','a'),null);
 s.teams.tab='live';assert.equal(cursor(s,'teams','a').total,125);
 s.teams.error='failed';assert.equal(cursor(s,'teams','a'),null);
});

test('the products are walked as they are listed: filtered, an option by its product, and only from their own tab',async()=>{
 const {cursor}=await import('../console-daily-sequence.js'),{blankCatalogue}=await import('../console-catalogue.js');
 // The products are walked once their section is open, and its files with it (console-parts.js).
 await (await import('../console-parts.js')).bring('catalogue');
 const product=(id,extra)=>({id,name:'منتج '+id,status:'published',active:true,category:'صنف',tags:[],collections:[],issues:[],...extra});
 const catalogue={...blankCatalogue(),data:{products:[product('a'),product('b'),product('b2',{family_id:'b',option_value:'كبير'}),product('c')],collections:[],tags:[]}};
 const s={route:'catalogue',catalogue};
 const at=id=>{const c=cursor(s,'catalogue',id);return c&&[c.position,c.total,c.action];};
 assert.deepEqual(['a','b','b2','c'].map(at),[[0,3,'edit'],[1,3,'edit'],[1,3,'edit'],[2,3,'edit']]);
 catalogue.filters.search='منتج c';assert.deepEqual([at('c'),at('a')],[null,null],'one product has no next, and one outside the list no place');
 catalogue.filters.search='';catalogue.tab='categories';assert.equal(at('a'),null);
 catalogue.tab='products';catalogue.data=null;assert.equal(at('a'),null);
});
