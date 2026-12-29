/* Shared interface behaviour for the console: the sliding indicator of every segmented tab group, the tooltips of
   the collapsed sidebar rail, and file drop zones. Plain DOM, no library; every motion stops when the person asks
   the system for reduced motion. */
import {counted} from './console-format.js';
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
// Strong ease-in-out for movement on screen (Emil Kowalski's --ease-in-out); tabs are switched often, so it is short.
const MOVE='cubic-bezier(.77,0,.175,1)',MOVE_MS=220;

// ---- Tab indicator ----
// Pages redraw their tabs on every change, so the indicator remembers where each group's selected tab was and slides
// from there (FLIP). It moves only right after a pointer chose a tab; keyboard choices and a page opened from the
// menu draw it in place (no motion on keyboard actions).
// Geometry comes from the real layout, so in RTL it travels the way the tabs read.
const TABLISTS='.segmented,[role="tablist"]';
const SELECTED='[aria-selected="true"],[aria-pressed="true"],.selected,.active,[aria-current="page"]';
const places=new Map();
let chosenAt=0,settle=()=>{};
// A group that changes size without a DOM change (the sidebar rail, a wrapping strip) is measured again.
const sized=typeof ResizeObserver==='function'?new ResizeObserver(()=>settle()):null;
const transparent=c=>!c||c==='transparent'||/rgba\([^)]*,\s*0\)$/.test(c);
function tabsOf(list){return [...list.children].filter(el=>!el.classList.contains('tab-indicator')&&el.matches('button,a,[role="tab"]'));}
function keyOf(list){return (list.closest('dialog')?.id||'page')+'|'+(list.getAttribute('aria-label')||'')+'|'+[...list.classList].filter(c=>!c.startsWith('tabs-')).join('.');}
function place(list,tab){
 const box=list.getBoundingClientRect(),r=tab.getBoundingClientRect();
 return {x:r.left-box.left-list.clientLeft+list.scrollLeft,y:r.top-box.top-list.clientTop+list.scrollTop,w:r.width,h:r.height};
}
function paintList(list){
 const tabs=tabsOf(list);
 let indicator=list.querySelector(':scope>.tab-indicator');
 const current=tabs.length>1?tabs.find(t=>t.matches(SELECTED)):null;
 if(!current||!list.getClientRects().length){indicator?.remove();list.classList.remove('tabs-animated');tabs.forEach(t=>t.classList.remove('tab-current'));return;}
 tabs.forEach(t=>{if(t!==current)t.classList.remove('tab-current');});
 const key=keyOf(list),before=places.get(key);
 const fresh=!indicator;
 if(!current.classList.contains('tab-current')||!indicator){
  // Copy the selected look onto the indicator before the tab itself turns transparent.
  const cs=getComputedStyle(current);
  indicator??=document.createElement('span');
  indicator.className='tab-indicator';indicator.setAttribute('aria-hidden','true');
  const underline=transparent(cs.backgroundColor)&&parseFloat(cs.borderBottomWidth)>0&&!transparent(cs.borderBottomColor)&&parseFloat(cs.borderTopWidth)===0;
  Object.assign(indicator.style,underline?{background:cs.borderBottomColor,border:'0',borderRadius:'2px',boxShadow:'none'}
   :{background:cs.backgroundColor,border:`${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,borderRadius:cs.borderRadius,boxShadow:cs.boxShadow});
  indicator.dataset.underline=underline?'1':'';
  indicator.dataset.color=cs.color;
  if(getComputedStyle(list).position==='static')list.classList.add('tabs-anchor');
  list.classList.add('tabs-animated');
  current.classList.add('tab-current');
  if(!indicator.isConnected)list.prepend(indicator);
  sized?.observe(list);
 }
 // A fresh group in a scroll strip brings its chosen tab into view (horizontally only, the page never jumps).
 if(fresh&&list.scrollWidth>list.clientWidth){
  const box=list.getBoundingClientRect(),r=current.getBoundingClientRect();
  if(r.left<box.left)list.scrollLeft-=box.left-r.left+16;else if(r.right>box.right)list.scrollLeft+=r.right-box.right+16;
 }
 const at=place(list,current);
 if(indicator.dataset.underline){const line=parseFloat(getComputedStyle(current).borderBottomWidth)||2;at.y+=at.h-line;at.h=line;}
 indicator.getAnimations().forEach(a=>a.cancel());
 indicator.style.width=at.w+'px';indicator.style.height=at.h+'px';indicator.style.transform=`translate(${at.x}px,${at.y}px)`;
 // Scroll origins differ between engines in RTL strips; correct the offset against where the indicator landed.
 const landed=indicator.getBoundingClientRect(),target=current.getBoundingClientRect();
 const dx=target.left-landed.left,dy=(indicator.dataset.underline?target.bottom-at.h:target.top)-landed.top;
 if(Math.abs(dx)>.5||Math.abs(dy)>.5){at.x+=dx;at.y+=dy;indicator.style.transform=`translate(${at.x}px,${at.y}px)`;}
 places.set(key,at);
 const moved=before&&(Math.abs(before.x-at.x)>.5||Math.abs(before.y-at.y)>.5||Math.abs(before.w-at.w)>.5);
 if(moved&&Date.now()-chosenAt<1500&&!reduced()&&at.w&&at.h){
  indicator.animate([{transform:`translate(${before.x}px,${before.y}px) scale(${before.w/at.w},${before.h/at.h})`},{transform:`translate(${at.x}px,${at.y}px) scale(1,1)`}],{duration:MOVE_MS,easing:MOVE});
  const other=tabs.find(t=>t!==current);
  if(other)current.animate([{color:getComputedStyle(other).color},{color:indicator.dataset.color}],{duration:MOVE_MS,easing:MOVE});
 }
}
export function paintTabs(root=document){for(const list of root.querySelectorAll(TABLISTS))paintList(list);}
function relevant(records){
 for(const r of records){
  const target=r.target.nodeType===1?r.target:r.target.parentElement;
  if(!target||target.classList?.contains('tab-indicator'))continue;
  if(target.closest(TABLISTS))return true;
  for(const node of r.addedNodes)if(node.nodeType===1&&(node.matches(TABLISTS)||node.querySelector(TABLISTS)))return true;
 }
 return false;
}
export function watchTabs(){
 const options={subtree:true,childList:true,attributes:true,attributeFilter:['class','aria-selected','aria-pressed','aria-current','hidden']};
 // Once a frame and before it is painted, so the selected tab never flashes its own background first; not at each change of
 // the page: the places it reads would have the browser lay out a page that is still being built.
 let frame=0;
 const observer=new MutationObserver(records=>{if(!frame&&relevant(records))settle();});
 observer.observe(document.body,options);
 const chose=e=>{if(e.target.closest?.(TABLISTS))chosenAt=Date.now();};
 document.addEventListener('pointerdown',chose,true);
 settle=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;observer.disconnect();try{paintTabs();}finally{observer.takeRecords();observer.observe(document.body,options);}});};
 addEventListener('resize',settle);
 document.fonts?.ready.then(settle);
}

// ---- Collapsed sidebar tooltips ----
// The rail keeps each label in the DOM for screen readers; this tooltip only shows it to sighted people. It opens
// toward the content (inline end) from the item it names, at once for keyboard focus, and without a fade when moving
// between neighbouring items.
let tip,hideTimer;
function railActive(){return document.querySelector('.workspace.rail')&&!matchMedia('(max-width:760px)').matches;}
function showTip(target){
 const text=target.dataset.tip;
 if(!text||!railActive())return;
 clearTimeout(hideTimer);
 if(!tip){tip=document.createElement('div');tip.className='rail-tip';tip.setAttribute('aria-hidden','true');document.body.append(tip);}
 const wasVisible=tip.classList.contains('visible');
 tip.classList.toggle('instant',wasVisible);
 tip.textContent=text;
 const r=target.getBoundingClientRect(),rtl=getComputedStyle(target).direction==='rtl';
 tip.style.top=Math.round(r.top+r.height/2)+'px';
 if(rtl){tip.style.right=Math.round(innerWidth-r.left+10)+'px';tip.style.left='auto';}else{tip.style.left=Math.round(r.right+10)+'px';tip.style.right='auto';}
 tip.dataset.side=rtl?'left':'right';
 tip.classList.add('visible');
}
function hideTip(now=false){if(!tip)return;clearTimeout(hideTimer);const go=()=>tip.classList.remove('visible','instant');now?go():hideTimer=setTimeout(go,60);}
export function watchRailTips(){
 const find=e=>e.target.closest?.('.sidebar [data-tip]');
 document.addEventListener('pointerover',e=>{const t=find(e);if(t&&e.pointerType!=='touch')showTip(t);});
 document.addEventListener('pointerout',e=>{const t=find(e);if(t&&!t.contains(e.relatedTarget))hideTip();});
 document.addEventListener('focusin',e=>{const t=find(e);if(t&&t.matches(':focus-visible'))showTip(t);else hideTip(true);});
 document.addEventListener('focusout',e=>{if(find(e))hideTip();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip(true);});
 document.addEventListener('scroll',()=>hideTip(true),true);
}
export const hideRailTip=()=>hideTip(true);

// ---- The full text of what a table had to cut ----
// A name or a product too long for its column ends in «…». The mouse on it, or the keyboard on its row, reads it whole:
// after a short rest for the mouse, so that crossing a list opens nothing, and at once for the keyboard. The text is in
// the page already, so the bubble is for the eyes alone. A text with a title of its own keeps the browser's for the mouse.
let whole,restTimer;
const isCut=el=>el.clientWidth>2&&getComputedStyle(el).overflowX!=='visible'&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+3);
const cutIn=row=>[...row.querySelectorAll('td :is(.clip,.product-name,.note-pill>span)')].filter(el=>el.getClientRects().length&&isCut(el));
function showWhole(at,texts,instant){
 if(!whole){whole=document.createElement('div');whole.className='cut-tip';whole.setAttribute('aria-hidden','true');document.body.append(whole);}
 whole.classList.toggle('instant',instant);
 whole.replaceChildren(...texts.map(text=>Object.assign(document.createElement('span'),{textContent:text})));
 // An open record is a modal layer of its own on a phone only; beside the list the bubble stays above both.
 const r=at.getBoundingClientRect(),w=whole.offsetWidth,h=whole.offsetHeight,below=r.bottom+6+h<=innerHeight-8;
 whole.style.left=Math.round(Math.min(Math.max(8,r.right-w),innerWidth-w-8))+'px';
 whole.style.top=Math.round(below?r.bottom+6:Math.max(8,r.top-6-h))+'px';
 whole.classList.add('visible');
}
export const hideWhole=()=>{clearTimeout(restTimer);whole?.classList.remove('visible','instant');};
// The bubble lives outside the page, so whoever signs out takes the name it said last along.
export const forgetWhole=()=>{hideWhole();whole?.replaceChildren();};
export function watchCutText(){
 const text=el=>el.textContent.replace(/\s+/g,' ').trim();
 document.addEventListener('pointerover',e=>{
  if(e.pointerType==='touch')return;
  const el=e.target.closest?.('#page td :is(.clip,.product-name,.note-pill>span)');
  if(!el){if(whole?.classList.contains('visible')||restTimer)hideWhole();return;}
  if(el.closest('[title]')||!isCut(el))return;
  const moving=whole?.classList.contains('visible');clearTimeout(restTimer);
  restTimer=setTimeout(()=>{if(el.isConnected)showWhole(el,[text(el)],moving);},moving?0:300);
 });
 document.addEventListener('focusin',e=>{
  hideWhole();
  const row=e.target.closest?.('#page tbody tr');if(!row||!e.target.matches(':focus-visible'))return;
  const cut=cutIn(row);if(cut.length)showWhole(cut[0],[...new Set(cut.map(text))],true);
 });
 document.addEventListener('focusout',hideWhole);
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hideWhole();});
 document.addEventListener('pointerdown',hideWhole,true);
 document.addEventListener('scroll',hideWhole,true);
}

// ---- File drop zone ----
// One component for every upload: drag a file onto it or click (or press Enter or Space on it) to choose. The real
// file input stays inside, keeps its name or id, and receives dropped files, so each screen's existing change and
// submit handlers read it exactly as before. Hover, drag-over, refused and chosen states are shown in words too.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// label: the field's name, given to the input itself so assistive technology (and tests) find it by that name.
export function dropZone({name='',id='',accept='',multiple=false,label='',title='سحب الملف إلى هنا',hint='',action='أو الاختيار من الجهاز',compact=false,icon='upload-simple'}={}){
 return `<label class="drop-zone${compact?' compact':''}" data-drop-zone>
  <input class="drop-input" type="file"${name?` name="${esc(name)}"`:''}${id?` id="${esc(id)}"`:''}${accept?` accept="${esc(accept)}"`:''}${multiple?' multiple':''}${label?` aria-label="${esc(label)}"`:''}>
  <span class="drop-icon" aria-hidden="true"><svg class="icon"><use href="/console-assets/icons.svg#${esc(icon)}"></use></svg></span>
  <span class="drop-copy"><b>${esc(title)}</b> <u>${esc(action)}</u>${hint?`<small>${esc(hint)}</small>`:''}</span>
  <span class="drop-status" aria-live="polite"></span></label>`;
}
function accepts(input,file){
 const list=(input.accept||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 if(!list.length)return true;
 const type=(file.type||'').toLowerCase(),name=(file.name||'').toLowerCase();
 return list.some(rule=>rule.startsWith('.')?name.endsWith(rule):rule.endsWith('/*')?type.startsWith(rule.slice(0,-1)):type===rule);
}
// While dragging only the MIME types are known; an empty type (some systems for .xlsx) is checked on drop.
const EXTENSION_TYPES={'.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.pdf':'application/pdf'};
function dragVerdict(input,items){
 const files=[...items||[]].filter(i=>i.kind==='file');
 if(!files.length)return 'invalid';
 if(!input.multiple&&files.length>1)return 'invalid';
 const rules=(input.accept||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 const unknownExtension=rules.some(r=>r.startsWith('.')&&!EXTENSION_TYPES[r]);
 const known=type=>accepts(input,{type,name:''})||rules.some(r=>EXTENSION_TYPES[r]===type);
 return files.every(i=>!i.type||unknownExtension||known(i.type.toLowerCase()))?'over':'invalid';
}
function status(zone,text,state){
 const line=zone.querySelector('.drop-status');if(line)line.textContent=text;
 if(state)zone.dataset.state=state;else delete zone.dataset.state;
}
const hasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
// Grey rows that a slow answer has brought on (.wait-rows and its like in console.css): they stay while the section is drawn
// again, and what takes their place fades in. A quick answer never shows them, so nothing fades either.
const GREY=':is(.wait-rows,.skeleton-grid,.ld-skeleton,.ship-skeleton,.inv-skeleton,.offer-skeleton,.ofr-skeleton,.wsup-skeleton,.club-skeleton,.ads-skeleton-wrap,.ap-skeleton)';
export function watchWaits(){
 document.addEventListener('animationstart',e=>{
  const page=e.animationName==='wait-in'?e.target.closest?.('#page'):null;
  if(!page||'waited' in page.dataset)return;
  page.dataset.waited='';
  const lists=()=>[...page.querySelectorAll('.table-scroll,.record-cards,.order-cards-list,.product-grid')].filter(list=>list.getClientRects().length),here=new Set(lists());
  const watch=new MutationObserver(()=>{
   if(page.querySelector(GREY))return;
   watch.disconnect();delete page.dataset.waited;
   if(!reduced()&&document.documentElement.dataset.motion!=='reduced')for(const list of lists())if(!here.has(list)&&!list.matches('.product-grid:not([data-still])'))list.animate([{opacity:0},{opacity:1}],{duration:180,easing:'linear'});
  });
  watch.observe(page,{childList:true,subtree:true});
 });
}
export function watchDropZones(){
 let refuseTimer;
 document.addEventListener('dragover',e=>{
  if(!hasFiles(e))return;
  e.preventDefault();// never let the browser open a dropped file and lose unsaved work
  const zone=e.target.closest?.('[data-drop-zone]'),input=zone?.querySelector('.drop-input');
  document.querySelectorAll('[data-drop-zone][data-state="over"],[data-drop-zone][data-state="invalid"]').forEach(z=>{if(z!==zone)delete z.dataset.state;});
  if(!zone||input.disabled){e.dataTransfer.dropEffect='none';return;}
  const verdict=dragVerdict(input,e.dataTransfer.items);
  zone.dataset.state=verdict;e.dataTransfer.dropEffect=verdict==='over'?'copy':'none';
 });
 document.addEventListener('dragleave',e=>{
  const zone=e.target.closest?.('[data-drop-zone]');
  if(zone&&!zone.contains(e.relatedTarget)&&['over','invalid'].includes(zone.dataset.state))delete zone.dataset.state;
 });
 document.addEventListener('drop',e=>{
  if(!hasFiles(e))return;
  e.preventDefault();
  const zone=e.target.closest?.('[data-drop-zone]'),input=zone?.querySelector('.drop-input');
  if(!zone||input.disabled)return;
  const files=[...e.dataTransfer.files],chosen=input.multiple?files:files.slice(0,1),refused=chosen.filter(f=>!accepts(input,f));
  if(!chosen.length||refused.length||(!input.multiple&&files.length>1)){
   clearTimeout(refuseTimer);
   status(zone,!input.multiple&&files.length>1?'يلزم اختيار ملف واحد فقط.':`نوع الملف غير مدعوم: ${refused[0]?.name||''}`,'invalid');
   refuseTimer=setTimeout(()=>{if(zone.dataset.state==='invalid')delete zone.dataset.state;},2600);
   return;
  }
  const transfer=new DataTransfer();chosen.forEach(f=>transfer.items.add(f));
  input.files=transfer.files;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
 });
 // Capture runs before any screen handler that clears the input after reading it.
 document.addEventListener('change',e=>{
  const input=e.target;if(!input.matches?.('[data-drop-zone] .drop-input'))return;
  const zone=input.closest('[data-drop-zone]'),files=[...input.files||[]];
  if(!files.length){status(zone,'',null);return;}
  const bad=files.find(f=>!accepts(input,f));
  if(bad){status(zone,`نوع الملف غير مدعوم: ${bad.name}`,'invalid');return;}
  status(zone,files.length>1?`اختير ${counted(files.length,'ملف')}`:`اختير: ${files[0].name}`,'chosen');
 },true);
}

// ---- Arabic and Persian digits ----
// A number field takes Latin digits only and drops anything else without a word, so «١٢» left it empty. Whatever is typed,
// composed or pasted into a field for numbers is written in Latin digits at the caret instead; undo and the field's own
// input event stay the browser's. One listener for the document, because most of these fields are drawn later.
const NUMBER_FIELDS='input[type="number"],input[inputmode="numeric"],input[inputmode="decimal"]';
const FOREIGN=/[٠-٩۰-۹٫٬]/;
/** The number as it is written in Latin digits: «١٬٢٣٤٫٥» → 1234.5. A comma goes only where it parts thousands. */
export function plainNumber(text){
 const s=String(text??'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-0x660).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-0x6f0)
  .replace(/٫/g,'.').replace(/[٬\s\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
 return /^\D?\d{1,3}([,،]\d{3})+(\.\d*)?$/.test(s)?s.replace(/[,،]/g,''):s;
}
function writeNumber(field,text){
 if(!text)return;
 if(document.activeElement!==field)field.focus();
 if(document.execCommand('insertText',false,text))return;
 field.value+=text;field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
}
export function watchDigits(){
 document.addEventListener('beforeinput',e=>{
  const field=e.target,text=e.data??e.dataTransfer?.getData('text/plain');
  if(!e.cancelable||!FOREIGN.test(text||'')||!field.matches?.(NUMBER_FIELDS))return;
  e.preventDefault();writeNumber(field,plainNumber(text));
 },true);
 // A composition cannot be stopped, only mended once it ends: a number field has dropped it by then, or holds it as a wrong
 // value; a text field shows it before the caret.
 document.addEventListener('compositionend',e=>{
  const field=e.target,text=e.data||'';
  if(!FOREIGN.test(text)||!field.matches?.(NUMBER_FIELDS))return;
  if(field.type!=='number'){
   const at=field.selectionEnd;
   if(field.value.slice(at-text.length,at)!==text)return;
   field.setSelectionRange(at-text.length,at);
  }else if(field.validity.badInput)for(let i=0;i<text.length;i++)document.execCommand('delete');
  writeNumber(field,plainNumber(text));
 },true);
}
