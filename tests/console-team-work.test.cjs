const test=require('node:test');
const assert=require('node:assert/strict');

test('team work: active capacity bands distinguish the exact threshold and inherited overage',async()=>{
 const {capacityBand,capacityTotals,teamTerm}=await import('../console-team-work.js');
 assert.deepEqual([94,95,99,100,101,438].map(marketers=>capacityBand({marketers})),['available','near','near','exact','over','over']);
 assert.equal(capacityBand({marketers:438,active:false}),'inactive');
 assert.equal(capacityBand({marketers:12,warn:10,capacity:16}),'near');
 assert.equal(teamTerm(' ۰١۲٣۴٥٦۷۸۹ '),'0123456789');
 const teams=[91,95,100,438].map((n,id)=>({id,n,active:true}));
 const memberships=teams.flatMap(t=>Array.from({length:t.n},()=>({team_id:t.id,status:'approved'})));
 const summary={active:4,full:2,near:1,approved:memberships.length};
 memberships.push({team_id:2,status:'pending'});
 assert.deepEqual(capacityTotals({teams,memberships},summary),{available:1,near:1,exact:1,over:1});
 assert.equal(capacityTotals({teams,memberships:[]},summary).over,undefined);
});

test('team work: split the entire authorized result before applying the page offset; preserve leader filters',async()=>{
 const {readTeamDirectory,blankTeams}=await import('../console-team-work.js');
 const t=blankTeams(),calls=[];
 Object.assign(t.filters,{manager:'none',search:'٣۲',status:'over'});
 const all=Array.from({length:161},(_,id)=>({id,marketers:id%2?100:109}));
 const backend={teams:async(f,offset,limit)=>{
  calls.push([f.status,f.manager,f.search,offset,limit]);
  return {offset,total:all.length,rows:all.slice(offset,offset+limit)};
 }};
 t.offset=50;
 const result=await readTeamDirectory(backend,t);
 assert.equal(result.total,81);
 assert.deepEqual(result.rows.map(r=>r.id),Array.from({length:31},(_,i)=>100+i*2));
 assert.deepEqual(calls,[['full','none','32',0,100],['full','none','32',100,100]]);
 assert.equal(t.filters.status,'over');
 t.filters.status='exact';assert.equal((await readTeamDirectory(backend,t)).total,80);
 t.filters.status='near';await readTeamDirectory(backend,t);
 assert.deepEqual(calls.at(-1),['near','none','32',50,50]);
 t.filters.status='over';const prev=calls.length;
 assert.equal(await readTeamDirectory(backend,t,()=>false),null);
 assert.equal(calls.length,prev+1);
 await assert.rejects(readTeamDirectory({teams:async()=>({offset:0,total:2,rows:[{id:1},{id:1}]})},t));
});

test('team work: all pending requests stay reachable, Arabic search is scoped and links respect staff access',async()=>{
 const {teamsPage,blankTeams}=await import('../console-teams.js');
 const data={memberships:Array.from({length:125},(_,id)=>({name:'<test>'+id,phone:'999'+id,status:'pending',team_id:'a'})),teams:[{id:'a',name:'Rose',join_code:'101'}]};
 const s={teams:blankTeams(),routes:[['teams']],filters:{pending:true},data};
 s.teams.memberships.offset=100;
 const html=teamsPage(s);
 assert.match(html,/101–125/);assert.match(html,/&lt;test&gt;124/);assert.doesNotMatch(html,/data-action="team-members"|<test>/);
 s.routes.push(['staff']);s.teams.memberships.query='٩٩٩١٢٤';
 const match=teamsPage(s);
 assert.match(match,/data-action="team-members"/);assert.match(match,/1–1/);
 s.teams.tab='live';assert.doesNotMatch(teamsPage(s),/999124/);
 s.teams.tab='memberships';assert.match(teamsPage(s),/999124/);
});

test('team work: invitations respect the supplied capacity and membership links require staff access',async()=>{
 const {teamSheet}=await import('../console-teams.js');
 const team={active:true,members:{approved:120}};
 assert.doesNotMatch(teamSheet(team,{capacity:120,staff:false}),/team-invite|team-members/);
 assert.match(teamSheet(team,{capacity:125}),/team-invite/);
 assert.match(teamSheet(team,{capacity:100}),/الانضمام مغلق/);
});
