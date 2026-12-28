// Ready sets of sections for an account of the console, and what the person will see with the sections chosen: the menu and
// the phone's bar from the console's own functions, and what the server lets those sections read of the customers and the
// cost and record in the money. A description before the invitation is sent or the access saved; the access itself is the
// server's.
import {ROUTES,SECTION_ROUTES,sectionOf,escapeHTML as E,counted} from './console-model.js';
import {icon} from './console-views.js';
import {menuGroups,sectionTabs} from './console-presentation.js';
import {tabRoutes} from './console-shell.js';
import {firstRoute} from './console-daily-nav.js';

// What each set may change and what it may read (owner's decision, 27 December 2026). An account keeps the sections it was
// given: a set changed here later changes nobody.
export const SETS=[
 ['orders','الطلبات','متابعة الطلبات والزبائن والشحن','package',{write:['orders','followups','decisions','shipping'],read:['stock','coverage']}],
 ['stock','المستودع','المخزون والفواتير والمناقلات','warehouse',{write:['stock','invoices','transfers','peer-stock']}],
 ['money','المالية','التحصيل والجولات والدفعات والأرصدة','wallet',{write:['finance','rounds','captain-requests','pickups','rewards','custody-reconciliation','peer-cash'],read:['financial-statements','incentives']}],
 ['full','كل الأقسام','قراءة وتعديل كل شيء','shield-check',{write:SECTION_ROUTES.map(([id])=>id)}],
 ['custom','اختيار قسم بقسم','يبدأ من المجموعة المختارة ويُعدَّل','sliders-horizontal'],
];
/** The sections of a set and the level of each. */
export function setLevels(id){
 const {write=[],read=[]}=SETS.find(([key])=>key===id)?.[4]||{};
 return new Map([...write.map(section=>[section,'write']),...read.map(section=>[section,'read'])]);
}
const same=(a,b)=>a.size===b.size&&[...a].every(([id,level])=>b.get(id)===level);
/** The ready set these levels make, or '' when they are nobody's. */
export const setOf=levels=>SETS.find(([id,,,,grants])=>grants&&id!=='full'&&same(setLevels(id),levels))?.[0]||'';
/** How many sections differ between two choices. */
export const edits=(a,b)=>SECTION_ROUTES.filter(([id])=>a.get(id)!==b.get(id)).length;
/** The pages an account with these sections may open: its own, and those that read one of them. This is what every count and
    every change below is counted in, as the menu shows it: taking the stock away takes «طلبات انتظار المنتجات» with it. */
export const grantedRoutes=levels=>ROUTES.filter(([id])=>levels.has(sectionOf(id)));

// The sections whose answers carry the cost of the products and the profit of the company. The server decides: when it stops
// sending them to a section, that section leaves this line and every statement below follows.
const COST_SECTIONS=['orders','catalogue','profitability','investments'];
// What each section records in the money with its write access.
const MONEY=[
 ['orders','تأكيد التسليم'],['shipping','الدفع المسبق وأجور الشحن وتعويضاته'],['finance','استلام دفعات الكباتن'],
 ['captain-requests','تأكيد دفعات الكباتن ومصاريفهم'],['pickups','صرف طلبات القبض'],['rewards','تعديل الأرصدة وصرفها'],
 ['peer-cash','التحويلات بين الكباتن'],['investments','إيداعات المستثمرين وأرصدتهم'],['profitability','مصاريف الشركة'],
 ['points','النقاط والقسائم'],['my-goals','مكافآت تحدّي الفريق'],['ad-funding','تسويات الإعلانات'],
];
// What only an account with full access has, beside the sections: every section for writing does not open these.
const FULL_ONLY=['مؤشرات الرئيسية ومخططاتها','الموافقة على المسوّقات وإيقافهن','إعدادات التوصيل السريع'];
function customers(levels){
 const has=id=>levels.has(id);
 if(has('orders'))return [true,'يرى أسماء الزبائن وأرقامهم وعناوينهم'];
 const names=has('followups')||has('decisions');
 if(has('shipping'))return [true,names?'يرى أسماء الزبائن، وأرقام زبائن الشحن':'يرى أسماء زبائن الشحن وأرقامهم'];
 if(names)return [true,'يرى أسماء الزبائن، دون أرقامهم'];
 return has('stock')?[true,'يرى أسماء زبائن الطلبات المنتظرة، دون أرقامهم']:[false,'لا يرى بيانات الزبائن'];
}
function money(levels){
 const may=id=>levels.get(id)==='write',acts=MONEY.filter(([id])=>may(id)).map(([,act])=>act);
 // The server pays an incentive only for whoever may write both.
 if(may('incentives')&&may('finance'))acts.push('صرف حوافز التوصيل');
 if(!acts.length)return [[false,'لا يسجّل قبضًا ولا دفعًا']];
 const said=acts.length>MONEY.length?'يسجّل كل العمليات المالية':'يسجّل في المال: '+(acts.length>5?[...acts.slice(0,4),'وغيرها']:acts).join('، ');
 return [['wallet',said],...(may('finance')||may('captain-requests')?[]:[[false,'لا يستلم دفعات الكباتن']])];
}
/** What an account with these sections sees of the customers and the cost, and records in the money: [is it so, sentence]… */
export const facts=levels=>[customers(levels),COST_SECTIONS.some(id=>levels.has(id))?[true,'يرى تكلفة المنتجات وربح الشركة']:[false,'لا يرى التكلفة ولا الربح'],...money(levels),
 // «المستخدمون» for writing is not the accounts of the console: those stay with the owner.
 ...(levels.get('staff')==='write'?[[false,'لا يدعو مستخدمين للوحة ولا يغيّر صلاحياتهم']]:[])];

/** What a new choice takes from an account, what it leaves for reading only and what it gives: a level for each key. */
export function changes(before,after){
 const keys=[...new Set([...before.keys(),...after.keys()])],by=test=>keys.filter(id=>test(before.get(id),after.get(id)));
 return {lost:by((a,b)=>a&&!b),less:by((a,b)=>a==='write'&&b==='read'),gained:by((a,b)=>b&&(!a||a==='read'&&b==='write'))};
}
// The pages with the level of each. A page of full access alone has no section of its own.
const pages=(routes,levels)=>new Map(routes.map(([id])=>[id,levels.get(sectionOf(id))||'write']));
// The same comparison for the eye and for the ear: what an account had, and what is chosen for it.
function compare({levels,routes,full,before,beforeRoutes,beforeFull,scopes}){
 const had=pages(beforeRoutes,before),all=changes(had,pages(routes,levels)),raised=all.gained.filter(id=>had.has(id));
 const found={...all,raised,gained:all.gained.filter(id=>!had.has(id)),turned:full===beforeFull?'':full?'full':'limited'};
 return {...found,same:!found.turned&&!scopes.length&&!found.lost.length&&!found.less.length&&!all.gained.length};
}
const MANY=9;
function changeList(x){
 const {lost,less,gained,raised,turned,same}=compare(x),names=new Map([...x.beforeRoutes,...x.routes]);
 if(same)return `<p class="access-same">${icon('check')}<span>لا تغيير عن صلاحياته الحالية.</span></p>`;
 const say=(ids,rest,mark='')=>ids.length>MANY?[rest]:ids.map(id=>mark+names.get(id));
 const row=(tone,mark,head,said)=>said.length?`<p class="access-change is-${tone}">${icon(mark)}<span><b>${head}</b> ${E(said.join('، '))}</span></p>`:'';
 const count=ids=>counted(ids.length,'قسم'),here='في قائمته أدناه';
 // Every section for writing is not full access, so a change between the two is said even when no section differs.
 return (turned?row(turned==='full'?'gained':'lost','shield-check',turned==='full'?'سيصبح حسابًا كامل الصلاحيات، ومما يُضاف له:':'لن يبقى حسابًا كامل الصلاحيات، ومما يغيب عنه:',FULL_ONLY):'')
  +row('lost','minus','سيفقد الوصول إلى:',[...x.scopes,...say(lost,`كل ما ليس في قائمته أدناه، ${count(lost)}`)])
  +row('lost','eye','سيصبح للقراءة فقط:',say(less,`${count(less)} ${here}`))
  +row('gained','plus','سيُضاف:',[...say(raised,'التعديل في '+counted(raised.length,'قسم','',{after:true})+' من أقسامه الآن','تعديل '),...say(gained,`${count(gained)} ${here}`)]);
}
/** The same in one short sentence, for whoever hears the choice instead of seeing the preview beside it. */
export function accessSaid(choice){
 const x=whole(choice);
 if(!x.routes.length)return 'لن يرى شيئًا بعد.';
 const head=counted(x.routes.length,'قسم')+' في قائمته.';
 if(!x.before)return head;
 const {lost,less,gained,raised,turned,same}=compare(x);
 if(same)return head+' لا تغيير عن صلاحياته الحالية.';
 return [head,turned&&(turned==='full'?'سيصبح حسابًا كامل الصلاحيات.':'لن يبقى حسابًا كامل الصلاحيات.'),
  ...[['المفقود',lost.length+x.scopes.length],['للقراءة فقط',less.length],['المضاف',gained.length],['التعديل المضاف',raised.length]].map(([name,n])=>n&&`${name}: ${counted(n,'قسم')}.`)].filter(Boolean).join(' ');
}

const LEVEL={write:'تعديل',read:'قراءة فقط'};
function menu(routes,levels,full,name){
 const level=id=>levels.get(sectionOf(id)),mark=l=>`<i class="is-${l}">${LEVEL[l]}</i>`;
 const entry=({title,icon:symbol,routes:behind})=>{
  const tabs=sectionTabs(routes,behind[0]),one=new Set(behind.map(level)).size===1;
  // Sections that share an entry are named under it, each with its own level when they differ.
  return `<li class="access-entry">${icon(symbol)}<span><b>${E(title)}</b>${one&&tabs.length?`<small>${E(tabs.map(([,tab])=>tab).join('، '))}</small>`:''}</span>${one?mark(level(behind[0])):''}</li>`
   +(one?'':tabs.map(([id,tab])=>`<li class="access-tab"><span>${E(tab)}</span>${mark(level(id))}</li>`).join(''));
 };
 // With everything open for writing, the levels say nothing: the names are enough.
 const names=entries=>`<li class="access-names">${E(entries.map(x=>x.title).join('، '))}</li>`;
 return `<div class="access-menu"><p class="access-menu-head">${icon('leaf')}<b dir="auto">${E('قائمة '+(name||'المستخدم'))}</b><small>${counted(routes.length,'قسم')}</small></p>${
  menuGroups(routes).map(([title,entries])=>`<p class="access-group">${E(title)}</p><ul>${full?names(entries):entries.map(entry).join('')}</ul>`).join('')}</div>`;
}
function bar(routes){
 const tabs=tabRoutes(routes),first=firstRoute(routes);
 if(!tabs.length)return '';
 const tab=([id,label,symbol])=>`<span class="access-bar-tab${id===first?' is-first':''}"><i>${icon(symbol)}</i>${E(label)}</span>`;
 return `<div class="access-phone"><p>${icon('device-mobile')}شريط هاتفه</p><div class="access-bar">${tabs.map(tab).join('')}${tab(['','المزيد','dots-three'])}</div></div>`;
}
const whole=x=>({full:false,before:null,beforeFull:false,scopes:[],name:'',...x,beforeRoutes:x.beforeRoutes||(x.before?grantedRoutes(x.before):[])});
/**
 * What the person will see. `levels`: the sections chosen; `routes`: the pages they open, of those the console has now;
 * `full`: full access, not every section one by one; `before`, `beforeRoutes`, `beforeFull`: the same of what the account
 * has today, none for an invitation; `scopes`: the names of the older permissions it would lose.
 */
export function accessPreview(choice){
 const x=whole(choice),{levels,routes,full,before,scopes,name}=x;
 if(!routes.length)return `<div class="access-none">${icon('eye')}<b>${scopes.length?'لا أقسام بعد':'لن يرى شيئًا بعد'}</b><span>${scopes.length?'صلاحياته الآن: '+E(scopes.join('، '))+'. ':''}يلزم اختيار قسم واحد على الأقل ${before?'لحفظ الصلاحيات':'لإرسال الدعوة'}.</span></div>`;
 // A section the console does not have now is in no menu, and nothing is said of it.
 const here=new Map([...levels].filter(([section])=>routes.some(([id])=>sectionOf(id)===section)));
 return `${before?changeList(x):''}${menu(routes,levels,full,name)}${bar(routes)}<ul class="access-facts">${
  facts(here).map(([yes,said])=>`<li${yes?'':' class="is-no"'}>${icon(yes===true?'eye':yes||'x')}<span>${said}</span></li>`).join('')}</ul>`;
}

const from=base=>base==='account'?'صلاحياته الحالية':`«${SETS.find(([id])=>id===base)[1]}»`;
/** What «اختيار قسم بقسم» says of itself: what it starts from, and how far the choice went from it. */
export const customNote=(base,count)=>!base?SETS.at(-1)[2]:`بدأت من ${from(base)}${count?' مع '+counted(count,'تعديل','',{after:true}):''}`;
export function setsPicker(chosen){
 return `<div class="access-sets" role="radiogroup" aria-label="ماذا يستطيع أن يفعل؟">${SETS.map(([id,title,text,symbol])=>
  `<label class="access-set"><input type="radio" name="access_set" value="${id}"${id===chosen?' checked':''}>${icon(symbol)}<span><b>${title}</b><small${id==='custom'?' data-access-custom':''}>${text}</small></span></label>`).join('')}</div>`;
}
