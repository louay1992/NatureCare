// The way to a record: a notice, the activity log, a message and the home page name what they speak of as the server does,
// {route, page, id, search, filter}, and one function opens it (openTarget() of console-app.js). Here is where each leads: a
// record with a window of its own opens over the place she stands on, a case in the desk of exchanges, and all else in its
// section, at its row. A target this account cannot open is words without a link.
import {escapeHTML as E} from './console-model.js';
import {button} from './console-views.js';

const ID=/^[A-Za-z0-9_-]{1,64}$/;
// The kind of record an id names in each section. A new one is a line here, beside its address (console-links.js).
const RECORDS={orders:'order',decisions:'decision',followups:'followup',rounds:'round',pickups:'pickup','captain-requests':'creq',finance:'creq',
 'peer-cash':'peer-cash','peer-stock':'peer-stock',investments:'deposit',teams:'team'};
const PEOPLE=['captain','marketer','supervisor','manager','deputy'];
// What the notice says and its target does not: these words alone name another record in the activity log, or none.
const PAGES={team_request:'requests',supervisor_application:'applications',supervisor_escalation:'escalations'};
// «info» is a reward of the club that waits again; without it the same page is the shop of rewards.
const CLUB={rewards:'store',settings:'overview'};

/** {section, record} | {section, desk:{order, id, mode}} | {section, express: the task of its window} | {section, place:{page, id, search, filter}}, or null for no link.
    `kind`: the kind of the notice, when there is one. */
export function wayTo(target,{kind='',canRead=()=>true}={}){
 const section=target?.route;if(!section||!canRead(section))return null;
 const filter=target.filter||{},id=ID.test(target.id??'')?target.id:'',order=ID.test(target.order_id??'')?target.order_id:'';
 const page=target.page||filter.page||PAGES[kind||target.kind]||(section==='leadership'&&id?order?'escalations':'applications':'');
 if(section==='points')return {section,place:{page:(kind||target.kind)==='info'?'claims':CLUB[page]||page,id,search:target.search||'',filter}};
 if(section==='coverage'&&page==='express')return {section,express:filter.task||'waiting'};
 if(section==='orders'&&page==='exchanges')return {section,desk:{order,id,mode:filter.mode||''}};
 if(id){
  if(section==='staff'&&PEOPLE.includes(page))return {section,record:{kind:'person',role:page,id}};
  if(section==='catalogue'&&page==='products')return {section,record:{kind:'product',id}};
  if(RECORDS[section]&&(!page||section==='orders'))return {section,record:{kind:RECORDS[section],id}};
 }
 return {section,place:{page,id,search:target.search||'',filter}};
}
/** The words of a target: a link when this account can follow it, the same words alone when it cannot. */
export function wayLink(target,words,{kind='',canRead=()=>true,style='text',icon=''}={}){
 return wayTo(target,{kind,canRead})?button(words,'way',JSON.stringify({...target,...kind&&{kind}}),style,icon):`<span class="way-text">${E(words)}</span>`;
}
