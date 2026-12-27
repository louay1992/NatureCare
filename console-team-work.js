// The database owns access, leader filtering, active status, approved counts and thresholds.
// Keep supplementary screens and cursors in this session's teams object, never local storage.
export const TEAM_PAGE=50;
export const blankTeams=()=>({
 filters:{search:'',supervisor:'',manager:'',deputy:'',status:'all'},offset:0,result:null,options:null,loading:false,error:'',
 tab:'live',practice:{query:'',offset:0},memberships:{query:'',offset:0}
});
export {fold as teamTerm} from './console-search.js';
export function capacityBand(t){
 if(t.active===false)return 'inactive';
 const cap=Number(t.capacity)||100,n=Number(t.marketers)||0;
 if(n>cap)return 'over';
 if(n===cap)return 'exact';
 const near=t.near??(n>=(Number(t.warn)||95));
 return near?'near':'available';
}

// The existing "full" server filter includes teams above capacity after the import.
// Read every matching page before splitting that group. Never infer totals from just the visible rows.
// sort: the order of the whole list, from its headings (console-sort.js).
export async function readTeamDirectory(backend,t,current=()=>true,sort=null){
 const f={...t.filters,...(sort?{sort}:{}),search:t.filters.search.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16))},offset=t.offset;
 const band=f.status;
 if(!['exact','over','available'].includes(band))return backend.teams(f,offset,TEAM_PAGE);
 f.status=band==='available'?'active':'full';
 const matches=[],seen=new Set();
 let start=0,first;
 do{
  const result=await backend.teams(f,start,100);
  if(!current())return null;
  first??=result;
  if(Number(result.offset)!==start||Number(first.total)!==Number(result.total)||(!result.rows.length&&start<Number(result.total)))throw Error('تغيّرت قائمة الفرق أثناء التحميل. يمكن إعادة المحاولة.');
  for(const row of result.rows){
   if(seen.has(row.id))throw Error('تكرّر فريق أثناء تحميل النتائج. يمكن إعادة تحميل قائمة الفرق.');
   seen.add(row.id);
   if(capacityBand(row)===band)matches.push(row);
  }
  start+=result.rows.length;
 }while(start<Number(first.total));
 const from=Math.min(offset,Math.max(0,Math.floor((matches.length-1)/TEAM_PAGE))*TEAM_PAGE);
 t.offset=from;
 return {...first,limit:TEAM_PAGE,offset:from,total:matches.length,rows:matches.slice(from,from+TEAM_PAGE)};
}

// The overview returns global totals. Calculate the split only when both the team roster and
// membership snapshot reconcile to those totals. Do not silently substitute zero for missing data.
export function capacityTotals(data,sum){
 const active=Number(sum.active),near=Number(sum.near),full=Number(sum.full);
 const available=active-near-full;
 const totals={near:sum.near,available:available>=0?available:undefined};
 if(full===0)return {...totals,exact:0,over:0};
 if(!(full>0))return totals;
 const members=new Map(data.teams.filter(x=>x.active).map(x=>[x.id,0]));
 if(members.size!==active)return totals;
 let approved=0;
 for(const m of data.memberships)if(m.status==='approved'){
  approved++;
  if(members.has(m.team_id))members.set(m.team_id,members.get(m.team_id)+1);
 }
 if(approved!==Number(sum.approved))return totals;
 const counts={over:0,exact:0,near:0,available:0};
 for(const marketers of members.values())counts[capacityBand({marketers,capacity:sum.capacity,warn:sum.warn})]++;
 return counts.exact+counts.over===full&&counts.near===near?counts:totals;
}
export function teamWorkAction(action,value,t,paint,load){
 if(action==='team-tab'&&['live','requests','memberships','practice'].includes(value)){
  t.tab=value;paint();
  document.querySelector('.team-work [aria-pressed=true][data-action="team-tab"]')?.focus({preventScroll:true});
 }else if(action==='team-band'){
  t.filters.status=t.filters.status===value?'all':value;t.offset=0;
  void load().then(()=>{if(document.activeElement===document.body)document.querySelector('.team-bands [aria-pressed=true]')?.focus({preventScroll:true});});
 }else if(action==='team-reset'){
  t.filters=blankTeams().filters;t.offset=0;void load();
 }else if(action==='team-turn'&&['memberships','practice'].includes(t.tab)){
  const section=t[t.tab];section.offset=Math.max(0,section.offset+(value==='next'?TEAM_PAGE:-TEAM_PAGE));
  paint();document.querySelector('[data-team-query]')?.focus();
 }else return false;
 return true;
}
export function teamWorkInput(input,t,paint){
 if(!input.matches('[data-team-query]')||!['memberships','practice'].includes(t.tab))return false;
 const {selectionStart,selectionEnd,value}=input;
 t[t.tab]={query:value,offset:0};
 paint();
 const next=document.querySelector('[data-team-query]');
 next?.focus({preventScroll:true});next?.setSelectionRange(selectionStart,selectionEnd);
 return true;
}
