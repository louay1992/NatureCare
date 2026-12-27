// The teams list on a desk: the title with the counts, one row for the lists and the capacity filters, one row for the
// search and the filters, and short rows that still name the manager and the deputy one press away. Data is invented.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const LONG='فريق الياسمين الشامي للعناية بالشعر والبشرة في دمشق وريفها';
const teams=Array.from({length:42},(_,i)=>({id:id(i+1),team_no:i+1,name:i===3?LONG:'فريق الورد '+(i+1),code:'TEAM'+String(i+1).padStart(4,'0'),active:true,margin:10,capacity:100,
 marketers:i===1?95:i===2?104:i,pending:i===0?3:0,supervisor_id:id(90),supervisor:'لمى درويش',manager_id:id(91),manager:'هدى الحسن',deputy_id:null,deputy:null}));
const measure=page=>page.evaluate(()=>{
 const rows=[...document.querySelectorAll('#page .teams-table tbody tr')].map(r=>r.getBoundingClientRect()),box=q=>[...document.querySelectorAll('#page '+q)].map(e=>e.getBoundingClientRect()).filter(r=>r.width);
 const lines=q=>new Set(box(q).map(r=>Math.round((r.top+r.bottom)/2/12))).size;
 return {first:rows[0].top,low:Math.min(...rows.map(r=>r.height)),high:Math.max(...rows.map(r=>r.height)),mid:rows[7].height,whole:rows.filter(r=>r.bottom<=innerHeight).length,
  chips:lines('.team-chip'),filters:lines('.toolbar :is(.page-search,.filter-control)'),wide:document.documentElement.scrollWidth-innerWidth,
  cut:[...document.querySelectorAll('#page .teams-table .record-link b')].filter(e=>e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflow!=='visible').length};
});
withConsole(async open=>{
 const start=async viewport=>{
  const c=await open({viewport}),p=c.page;
  c.mode.answers.commerce_admin_data={categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}};
  c.mode.answers.team_directory={accounts:[],teams:[]};c.mode.answers.admin_team_filters={supervisors:[],managers:[],deputies:[]};
  c.mode.answers.admin_team_directory={total:42,offset:0,limit:50,rows:teams,summary:{teams:42,active:42,approved:3,pending:3,capacity:100}};
  await p.route('**/api/training',r=>r.fulfill({json:{accounts:[],teams:[],users:[]}}));
  await p.goto(p.url().replace(/#.*/,'#teams'));await p.reload();
  await p.locator('#page :is(.teams-table tbody tr,[data-team-row])').first().waitFor();await c.settle();
  return c;
 };
 let c=await start({width:2048,height:1050}),p=c.page,m=await measure(p);
 // The tabs of the entry («الفرق»، «المشرفات والتعيينات») take 45 px over the title.
 assert.ok(m.first<=390,'the first team starts near the top: '+m.first);
 assert.ok(m.whole>=13,'thirteen whole teams: '+m.whole);
 assert.ok(m.low>=40&&m.mid<=52,`rows: ${m.low}–${m.mid}`);
 assert.deepEqual([m.chips,m.filters,m.cut,m.wide],[1,1,0,0],'the lists and capacities share a row, the search and the filters another; names in full');
 assert.match(await p.locator('.page-heading p').innerText(),/42 فريقًا فعّالًا · 3 عضويات معتمدة/);
 for(const name of ['حفظ العرض','فريق جديد'])assert.ok(await p.locator('.page-heading').getByRole('button',{name}).isVisible(),name);
 // The heading of the panel says the same as the title; it stays for a screen reader only.
 assert.ok((await p.locator('.panel-head').boundingBox()).height<=2);
 // The manager and the deputy are one press away, in the same row.
 const row=p.locator('.teams-table tbody tr').nth(5);
 assert.equal(await row.getByText('هدى الحسن').isVisible(),false);
 await row.getByText('إدارة الفريق').click();
 assert.ok(await row.getByText('هدى الحسن').isVisible());assert.ok(await row.getByText('النائبة').isVisible());
 // Capacity says its state in words, not by the colour alone.
 for(const [n,words] of [[0,'متاح'],[1,'قارب الاكتمال'],[2,'فوق السعة بـ 4']])assert.ok(await p.locator('.teams-table tbody tr').nth(n).getByText(words,{exact:true}).isVisible(),words);
 await p.locator('[data-action="team-tab"][data-value=memberships]').click();
 await p.locator('[data-action="team-tab"][data-value=memberships][aria-pressed=true]').waitFor();
 assert.equal(await p.locator('.team-bands').count(),0);assert.ok(await p.locator('[data-team-query]').isVisible());
 await c.context.close();
 for(const [width,height,first,chips] of [[1440,900,390,1],[1280,800,440,2],[1024,768,495,3]]){
  c=await start({width,height});p=c.page;m=await measure(p);
  assert.ok(m.first<=first,`the first team at ${width}: ${m.first}`);
  assert.ok(m.low>=40&&m.mid<=78,`rows at ${width}: ${m.low}–${m.mid}`);
  assert.ok(m.chips<=chips,`lines of chips at ${width}: ${m.chips}`);assert.deepEqual([m.cut,m.wide],[0,0],'at '+width);
  await c.context.close();
 }
 // A phone gets its cards, and the bar names the section.
 c=await start({width:390,height:844});p=c.page;
 assert.equal(await p.locator('.teams-table').count(),0);
 assert.equal(await p.locator('.record-card[data-team-row]').count(),42);
 assert.ok((await p.locator('.team-tabs .team-chip').first().boundingBox()).height>=44);
 await c.context.close();
}).then(()=>console.log('✓ teams on a desk: thirteen whole teams at 2048×1050, the lists and capacities in one row, manager and deputy one press away')).catch(e=>{console.error(e);process.exit(1);});
