import {escapeHTML as E} from './console-model.js';

const labels={
 'filtered-orders':'اختصارات البحث',person:'الحسابات',order:'الطلبات',
 team:'الفرق','team-row':'الفرق',statement:'السجلات المالية',product:'المنتجات',route:'الأقسام'
};
const scope={person:'staff',order:'orders',team:'teams','team-row':'teams',statement:'financial-statements',product:'catalogue','filtered-orders':'orders'};
export function groupSearch(local,remote,canRead,quick){
 const groups=new Map(),seen=new Set();
 const all=[...(quick?[{...quick,type:'filtered-orders',id:'quick',icon:'faders'}]:[]),...remote,...local];
 for(const item of all){
  const {type,id}=item;
  if(!id||!Object.hasOwn(labels,type)||!canRead(type==='route'?id:scope[type]))continue;
  const label=labels[type],key=label+'~'+(item.teamId||id);
  if(seen.has(key))continue;
  seen.add(key);
  if(!groups.has(label))groups.set(label,[]);
  groups.get(label).push(item);
 }
 return [...groups];
}
export function searchMarkup(groups,icon){
 return groups.map(([label,rows])=>'<section class="nc-result-group" aria-label="'+label+'"><h3>'+label+' <b>'+rows.length+'</b></h3>'+
  rows.map(r=>'<button type="button" class="search-result" data-action="search-result" data-value="'+E(r.type+':'+r.id)+'">'+
    '<span class="round-icon green">'+icon(r.icon)+'</span><span><b>'+E(r.title)+'</b><small>'+E(r.subtitle)+'</small></span>'+icon('arrow-left')+'</button>').join('')+'</section>').join('');
}
// Query by phone only after a deliberate, sufficiently specific input. One matching
// account can have several memberships. Never associate a balance by name.
export async function relatedSearch(backend,q,canRead){
 const digits=q.replace(/[\s()-]/g,'').replace(/^(?:\+|00)?963(?=9)/,'0');
 const phone=/^09\d{5,8}$/.test(digits);
 const jobs=[];
 const more={};
 if(canRead('financial-statements')&&(phone||(!/\d/.test(q)&&q.length>=3))){
  jobs.push(backend.rpc('admin_financial_people',{p_search:phone?digits:q,p_offset:0,p_role:null}).then(result=>{
   more.statements=(result?.rows||[]).filter(r=>r.id&&['user','captain','membership','legacy'].includes(r.person_type)).slice(0,6);
  }));
 }
 if(phone&&canRead('staff')){
  jobs.push(backend.users('marketer',digits,0,10).then(result=>{
   const rows=result?.rows||[];
   more.marketers=rows.map(r=>({...r,role:'marketer'}));
   if(canRead('teams'))more.linkedTeams=rows.filter(r=>r.team_id&&r.team_code).map(r=>({id:r.team_id,code:r.team_code,name:r.team}));
  }));
 }
 const done=await Promise.allSettled(jobs);
 if(done.some(r=>r.status==='rejected'))more.incomplete=true;
 return more;
}
export function wireSearchKeys(command){
 command.addEventListener('keydown',e=>{
  if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
  const rows=[...command.querySelectorAll('.search-result')],i=rows.indexOf(e.target);
  if(!rows.length)return;
  if(e.target.id==='global-search'&&e.key==='Enter'){e.preventDefault();rows[0].click();return;}
  if(i<0||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?rows.length-1:e.key==='ArrowDown'?Math.min(i+1,rows.length-1):i-1;
  (rows[next]||command.querySelector('input')).focus();
 });
}
