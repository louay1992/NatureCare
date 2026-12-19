// Console catalogue (PR 10 of the performance plan): the products list is filtered on every keystroke. The search keys,
// the families and the counts are built once per catalogue the server sent (its products array), never per keystroke,
// and the list they give is exactly the list the old filter gave, for every filter combination.
const {test}=require('node:test');
const assert=require('node:assert/strict');

// The filter as it stood before the index (console-catalogue.js on main at 3a8cca3), kept verbatim as the oracle.
const rankOf=p=>Number.isSafeInteger(p?.popular_rank)&&p.popular_rank>0?p.popular_rank:null;
function legacyFiltered(c,f,overview,availabilityMatches){
 const q=(f.search||'').trim().toLowerCase();
 const rows=(c?.products||[]).filter(p=>(!q||(p.name+' '+(p.tags||[]).join(' ')+' '+(p.category||'')+' '+(p.barcode||'')).toLowerCase().includes(q))
  &&(!f.status||p.status===f.status)&&(!f.category||p.category_id===f.category)&&(!f.collection||(p.collections||[]).includes(f.collection))
  &&(!f.issue||(f.issue==='any'?p.issues.length>0:p.issues.includes(f.issue)))&&(!f.tag||(p.tags||[]).includes(f.tag))
  &&(!f.rank||(f.rank==='fresh'?p.fresh===true:rankOf(p)!=null))
  &&(!f.availability||availabilityMatches(overview?.[p.id],f.availability)));
 if(f.rank==='popular')rows.sort((a,b)=>rankOf(a)-rankOf(b));
 if(f.rank==='fresh')rows.sort((a,b)=>(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0));
 return rows;
}

// A deterministic catalogue: plain products, option families (roots and options, out of position order), tags, Latin
// names in mixed case, barcodes, collections, issues, statuses, ranks, fresh products and an availability overview.
function synthetic(n=240){
 let seed=7;const rnd=()=>((seed=(seed*1103515245+12345)%2147483648)/2147483648);
 const pick=list=>list[Math.floor(rnd()*list.length)];
 const uuid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
 const statuses=['published','published_issues','draft','stopped','archived'];
 const cats=[['c1','العناية بالبشرة'],['c2','العناية بالشعر'],['c3','Hair CARE']];
 const tags=['ترطيب','تنظيف','Vegan','عناية'];
 const issues=['name','category','price','cover','content'];
 const states=['available','provinces','out','soon','unavailable'];
 const products=[],overview={};
 for(let i=1;i<=n;i++){
  const [category_id,category]=pick(cats);
  const p={id:uuid(i),name:pick(['زيت أرغان','صابون الغار','Rose Water','كريم','شامبو'])+' '+i,category_id,category:rnd()<.1?null:category,
   tags:rnd()<.2?null:tags.filter(()=>rnd()<.4),barcode:rnd()<.5?'62910'+i:null,collections:rnd()<.2?null:['k1','k2'].filter(()=>rnd()<.4),
   issues:issues.filter(()=>rnd()<.15),status:pick(statuses),popular_rank:pick([null,0,-1,1.5,1,2,3,4,5]),fresh:pick([true,false,undefined]),
   published_at:pick([null,'2026-12-01T00:00:00Z','2026-12-05T10:00:00Z','2026-11-20T00:00:00Z','not a date']),option_value:null,family_id:null,option_position:null};
  // Every fourth product heads a family; the next two are its options, listed in another order than their positions.
  if(i%4===1&&i+2<=n){p.option_value='أحمر';p.option_position=2;p.family_name='عائلة '+i;}
  else if(i%4===2&&products[i-2]?.option_value){p.option_value='أزرق';p.option_position=0;p.family_id=products[i-2].id;}
  else if(i%4===3&&products[i-3]?.option_value){p.option_value='أخضر';p.option_position=1;p.family_id=products[i-3].id;}
  products.push(p);
  if(rnd()<.8)overview[p.id]={state:pick(states),mode:pick(['auto','manual']),soon:rnd()<.1,demand:{watchers:pick([0,1,3])}};
 }
 return {products,collections:[{id:'k1'},{id:'k2'}],tags,availability:overview};
}

test('the index is built once per catalogue and filters exactly as the old filter, for every combination', async () => {
 const {filteredProducts,catalogueIndex}=await import('../console-catalogue.js');
 const {availabilityMatches,AVAIL_FILTERS}=await import('../console-availability.js');
 const c=synthetic();
 const index=catalogueIndex(c);
 assert.equal(catalogueIndex(c),index,'the same catalogue answers from the same index');
 assert.equal(catalogueIndex({...c}),index,'the index follows the products the server sent, not the wrapper');
 assert.notEqual(catalogueIndex({...c,products:[...c.products]}),index,'a new catalogue gets a new index');
 const searches=['','  ','زيت','ROSE','vegan','62910','عناية','hair care','لا يوجد'];
 let combos=0;
 for(const search of searches)for(const status of ['','published','draft','published_issues'])for(const category of ['','c2'])
  for(const collection of ['','k1'])for(const issue of ['','any','cover'])for(const tag of ['','ترطيب'])for(const rank of ['','fresh','popular'])
   for(const [availability] of AVAIL_FILTERS){
    const f={search,status,category,collection,issue,tag,rank,availability};
    const expected=legacyFiltered(c,f,c.availability,availabilityMatches).map(p=>p.id);
    assert.deepEqual(filteredProducts(c,f).map(p=>p.id),expected,JSON.stringify(f));
    combos++;
   }
 assert.ok(combos>10000,'every combination is checked: '+combos);
 assert.equal(catalogueIndex(c),index,'filtering never rebuilds the index');
});

test('pages keep each family whole, and families read from the index equal the old filter and sort', async () => {
 const {filteredProducts,catalogueSlice,familyOf,famOf}=await import('../console-catalogue.js');
 const c=synthetic(400);
 const byOption=(a,b)=>(a.option_position??0)-(b.option_position??0)||String(a.option_value).localeCompare(String(b.option_value),'ar');
 for(const fam of new Set(c.products.map(famOf).filter(Boolean))){
  const expected=c.products.filter(x=>famOf(x)===fam).sort(byOption).map(p=>p.id);
  assert.deepEqual(familyOf(c.products,fam).map(p=>p.id),expected,fam);
  familyOf(c.products,fam).reverse();
  assert.deepEqual(familyOf(c.products,fam).map(p=>p.id),expected,'a caller changing the list never changes the index');
  assert.deepEqual(familyOf([...c.products],fam).map(p=>p.id),expected,'any other list is filtered as before');
 }
 for(const search of ['','زيت','عائلة','62910']){
  const filters={search,status:'',category:'',collection:'',issue:'',tag:'',rank:'',availability:''};
  const rows=filteredProducts(c,filters),key=p=>famOf(p)||p.id,seen=new Map();
  let offset=0,pages=0;
  for(;;pages++){
   const st={filters,page:{query:JSON.stringify(filters),offset}},slice=catalogueSlice(st,rows);
   assert.equal(slice.offset,offset);
   for(const p of slice.visible){
    assert.ok(!seen.has(key(p))||seen.get(key(p))===pages,'a family never spans two pages: '+key(p));
    seen.set(key(p),pages);
   }
   offset+=slice.size;
   if(offset>=slice.total)break;
  }
  assert.equal(seen.size,new Set(rows.map(key)).size,'every family is on a page');
 }
});
