import {controls,defaults,decodeCover,paintCover,encodeCover} from './catalogue-cover.js';

const sessions=new WeakMap();
const sliders=[['scale','حجم المنتج',65,115],['x','الإزاحة الأفقية',-18,18],['y','الإزاحة الرأسية',-18,18],['tolerance','حساسية العزل',6,52]];
export const galleryPanel=`<section class="gallery-edit" aria-labelledby="gallery-title">
 <div><h4 id="gallery-title">غلاف المعرض</h4>
 <p>تظلّ الصورة الأصلية محفوظة. يُجهّز العزل نسخة شفافة وغلافًا خفيفًا للمعرض.</p>
 <div class="gallery-stage"><img alt="معاينة غلاف المعرض" referrerpolicy="no-referrer" hidden></div>
 <p role="status" aria-live="polite"></p></div>
 <div class="gallery-options">
 <label class="field"><span>صورة الغلاف</span><select data-cover="source"></select></label>
 <label class="field"><span>أسلوب العرض</span><select data-cover="mode">
 <option value="ai">عزل بالذكاء الاصطناعي بعد الحفظ</option>
 <option value="candidate" hidden>الغلاف المعزول بعد المراجعة</option>
 <option value="auto">عزل محلي مع ظل خفيف</option><option value="frame">ضبط الحجم دون عزل</option>
 <option value="manual">رفع غلاف شفّاف جاهز</option><option value="original">عرض الصورة الأصلية</option></select></label>
 <label data-manual class="field" hidden><span>غلاف شفّاف لنفس المنتج</span><input type="file" accept="image/png,image/webp" data-cover="manual"><small>PNG أو WebP حتى 8 ميغابايت</small></label>
 ${sliders.map(([key,title,min,max])=>`<label class="gallery-slider"><span>${title}</span><output dir="ltr"></output><input type="range" dir="ltr" min="${min}" max="${max}" step="1" value="${defaults[key]}" data-cover="${key}"></label>`).join('')}
 <button class="button secondary" type="button" data-gallery-reset>إعادة الضبط والعزل</button>
 <button type="button" class="button secondary" data-cutout-check hidden>مراجعة العزل</button>
 </div>
 <div class="cutout-review" data-cutout-panel hidden>
   <p aria-live="polite" data-cutout-summary></p>
   <div class="cutout-pair" data-cutout-pair hidden>
    <figure><img alt="صورة المنتج الأصلية" referrerpolicy="no-referrer"><figcaption>الأصل</figcaption></figure>
    <figure><img alt="نتيجة عزل العبوة" referrerpolicy="no-referrer"><figcaption>بعد العزل</figcaption></figure>
   </div>
   <div class="button-row">
    <button type="button" class="button secondary" data-cutout-tone aria-pressed="false" hidden>خلفية داكنة</button>
    <a data-cutout-hd target="_blank" rel="noopener noreferrer" hidden>فتح النسخة الكاملة</a>
    <button type="button" class="button primary" data-cutout-use hidden>استخدام الغلاف عند الحفظ</button>
    <button type="button" class="button secondary" data-cutout-keep hidden>إبقاء الأصل عند الحفظ</button>
    <button type="button" class="button secondary" data-cutout-retry hidden>إعادة المحاولة</button>
   </div>
 </div></section>`;

const messages={ready:'الغلاف جاهز. يلزم التأكد من سلامة الحواف والكتابة قبل الحفظ.',original:'ستظهر الصورة الأصلية في المعرض.',
 frame:'حافظنا على كامل الصورة وعدّلنا حجمها.',review:'يحتاج العزل لمراجعة. ستظهر الصورة الأصلية حتى تختار صورة أخرى أو ترفع غلافًا شفّافًا.'};
const rows=form=>[...form.querySelectorAll('.studio-media')];
const original=row=>row.querySelector('[name=media_source]').value.trim();
const saved=row=>JSON.parse(row.dataset.gallery||'null');
const source=(row,pending)=>pending(row)||original(row);
const automatic={...defaults,mode:'ai'};
const pendingMessage='سيُعزل المنتج بعد الحفظ. ستبقى الصورة الأصلية ظاهرة إذا احتاجت الحواف إلى مراجعة.';
const reasons={edge:'العبوة تلامس الحافة',area:'حجم العبوة داخل الصورة',small:'دقّة الصورة منخفضة',
 detail:'دقّة الحواف والطباعة',parts:'وجود عدة أجزاء أو كتابة خارجية',disagree:'حدود العبوة غير مؤكدة',review:'مراجعة مطلوبة'};
function bindReview(form,s,rpc) {
 const find=k=>s.box.querySelector('[data-cutout-'+k+']');
 const panel=find('panel'),check=find('check'),pair=find('pair'),summary=find('summary');
 const choice=s.input('mode').querySelector('[value="candidate"]');
 function reset(){
  s.read=(s.read||0)+1;
  s.candidate=null;choice.hidden=true;panel.hidden=true;check.disabled=false;
  for(const key of ['pair','use','keep','hd','tone','retry'])find(key).hidden=true;
  for(const img of pair.querySelectorAll('img'))img.removeAttribute('src');
  find('hd').removeAttribute('href');
 }
 s.resetReview=reset;
 s.reviewable=()=>{check.hidden=!rpc||!form.dataset.id||!s.row||s.url!==original(s.row);};
 const select=mode=>{s.input('mode').value=mode;s.input('mode').dispatchEvent(new Event('change',{bubbles:true}));};
 find('tone').onclick=()=>find('tone').setAttribute('aria-pressed',String(pair.classList.toggle('dark')));
 find('keep').onclick=()=>select('original');
 find('use').onclick=()=>{if(s.candidate)select('candidate');};
 async function load(retry){
  if(check.disabled||!s.row)return;
  if(s.input('mode').value==='candidate')select('ai');
  reset();const turn=s.read,src=s.url;
  check.disabled=true;panel.hidden=false;summary.textContent='جارٍ التحقق من العزل…';
  try{
   const data=await rpc({p_product:form.dataset.id,p_retry:retry});
   if(turn!==s.read||!form.isConnected)return;
   if(!data||data.source!==src){summary.textContent='لا توجد نتيجة لهذه الصورة. يلزم اختيار العزل بالذكاء الاصطناعي وحفظ المنتج لتجهيزها.';return;}
   if(data.state==='failed'){
    summary.textContent='تعذّرت معالجة الصورة. لم يتغيّر الأصل.';find('retry').hidden=false;return;
   }
   if(!['applied','review'].includes(data.state)){summary.textContent='الصورة بانتظار اكتمال المعالجة. يمكنك إغلاق المحرّر والعودة لاحقًا.';return;}
   const valid=url=>typeof url==='string'&&/^https:\/\/[a-z0-9]+[.]supabase[.]co\/storage\/v1\/object\/public\/catalogue-media\/[a-f0-9-]{36}[.]webp$/.test(url)&&new URL(url).origin===new URL(src).origin;
   if(!valid(data.master)||!valid(data.card))throw Error('invalid cover');
   const [before,after]=pair.querySelectorAll('img');
   before.src=src;after.src=data.master;
   await Promise.all([before.decode(),after.decode()]);
   if(turn!==s.read||!form.isConnected)return;
   pair.hidden=false;find('tone').hidden=false;find('hd').href=data.master;find('hd').hidden=false;
   if(data.state==='applied'){summary.textContent='تم ربط الغلاف بالمعرض مع حفظ الأصل.';return;}
   s.candidate=data;choice.hidden=false;
   const notes=(data.issues||[]).map(k=>reasons[k]).filter(Boolean).join('، ');
   summary.textContent='يلزم مراجعة الصورة على خلفيتين قبل الحفظ. '+notes;
   find('use').hidden=false;find('keep').hidden=false;
  }catch{if(turn===s.read)summary.textContent='تعذّر عرض النتيجة. يمكن إعادة المحاولة.';}
  finally{if(turn===s.read)check.disabled=false;}
 }
 check.onclick=()=>void load(false);find('retry').onclick=()=>void load(true);
}

function editor(form,box,refresh,rpc){
 const input=key=>box.querySelector('[data-cover="'+key+'"]');
 const image=box.querySelector('.gallery-stage img'),status=box.querySelector('[role=status]');
 const state={input,image,status,box,ticket:0};
 state.show=(url,message)=>{
  if(url)image.src=url;else image.removeAttribute('src');
  image.hidden=!url;status.textContent=message;
 };
 state.set=value=>{
  input('mode').value=value.mode;
  for(const [k] of sliders)input(k).value=value[k];
 };
 bindReview(form,state,rpc);
 const change=e=>{
  const key=e.target.dataset.cover;
  if(!key)return;
  state.edited=true;
  if(key==='source'){
   state.pinned=rows(form)[Number(input('source').value)];state.set(automatic);
   input('manual').value='';
  }
  clearTimeout(state.timer);state.ticket++;state.key='';
  state.timer=setTimeout(refresh,e.type==='input'?100:0);
 };
 box.addEventListener('change',change);
 box.addEventListener('input',e=>{if(e.target.type==='range')change(e);});
 box.querySelector('[data-gallery-reset]').addEventListener('click',()=>{
  state.set(defaults);input('manual').value='';state.cache=null;state.edited=true;state.key='';state.ticket++;
  input('mode').dispatchEvent(new Event('change',{bubbles:true}));
 });
 sessions.set(form,state);
 return state;
}
async function render(s,row,url,settings,manual,ticket){
 const preview=(pic,message)=>{if(ticket===s.ticket&&s.box.isConnected)s.show(pic,message);};
 const result=(state,blob)=>({meta:{v:1,...settings,state},blob});
 if(settings.mode==='ai'){
  if(!url.startsWith('blob:')&&!/^https:\/\/[a-z0-9]+[.]supabase[.]co\/storage\/v1\/object\/public\/catalogue-media\/[a-fA-F0-9-]{36}[.](png|webp|jpg|jpeg|avif)$/.test(url)){
   preview(url,'لعزل صورة خارجية، يلزم رفع الملف إلى مكتبة المنتج. ستبقى الصورة الأصلية.');
   return {meta:{...defaults,v:1,mode:'original',state:'original'}};
  }
  preview(url,pendingMessage);
  return {meta:{...defaults,v:1,mode:'auto',state:'review'}};
 }
 if(settings.mode==='candidate'){
  if(!s.candidate||s.candidate.source!==url)return {error:'تغيّر مصدر الغلاف. يلزم مراجعة العزل مجددًا.'};
  preview(s.candidate.card,'سيُستخدم الغلاف المعزول عند حفظ المنتج.');
  return {meta:{...defaults,v:1,mode:'manual',state:'ready',url:s.candidate.card}};
 }
 if(settings.mode==='original'){preview(url,messages.original);return result('original');}
 preview(url,'جارٍ تجهيز المعاينة…');
 let object;
 try{
  if(settings.mode==='manual'&&!manual)throw Error('يلزم رفع ملف شفّاف لتعديل الغلاف أو اختيار أسلوب آخر.');
  if(manual&&(!['image/webp','image/png'].includes(manual.type)||manual.size>8*1024*1024))throw Error('يلزم اختيار غلاف شفّاف ضمن الحجم المحدد.');
  const key=manual||url;
  if(!s.cache||s.cache.key!==key){
   if(manual)object=URL.createObjectURL(manual);
   const raster=await decodeCover(object||url);
   if(ticket!==s.ticket)return null;
   s.cache={key,raster};
  }
  const cache=s.cache,signature=settings.mode+':'+settings.tolerance;
  const {output,cut}=paintCover(cache.raster,settings,signature===cache.signature?cache.cut:undefined);
  cache.cut=cut;cache.signature=signature;
  if(manual&&cut.reason!=='alpha')throw Error('يلزم التأكد من شفافية حواف الملف ووضوح العبوة.');
  if(cut.state==='review'){preview(url,messages.review);return result('review');}
  const blob=await encodeCover(output);
  preview(output.toDataURL('image/webp',.94),messages[cut.state]);
  return result(cut.state,blob);
 }catch(e){
  const message=manual||settings.mode==='manual'?e.message:messages.review;
  preview(url,message);
  return settings.mode==='manual'?{error:message}:result('review');
 }finally{if(object)URL.revokeObjectURL(object);}
}

export function refreshGallery(form,pending,refresh,onPreview,rpc){
 const box=form.querySelector('.gallery-edit');if(!box)return;
 const s=sessions.get(form)||editor(form,box,refresh,rpc),{input}=s;
 const list=rows(form),pics=list.filter(r=>r.querySelector('[name=media_kind]').value==='image'&&source(r,pending));
 const initial=pics.find(r=>saved(r)),byRole=pics.find(r=>r.querySelector('[name=media_role]').value==='card')||pics[0];
 const row=pics.includes(s.pinned)?s.pinned:initial||byRole;
 const choices=pics.map(r=>[list.indexOf(r),r.querySelector('[name=media_alt]').value.trim().slice(0,55)]);
 const serial=JSON.stringify(choices);
 if(serial!==s.choices){
  input('source').replaceChildren(...choices.map(([i,alt])=>new Option('صورة '+(i+1)+(alt?' · '+alt:''),String(i))));
  s.choices=serial;
 }
 box.querySelector('.gallery-options').hidden=!row;
 if(!row){
  s.resetReview();s.ticket++;s.row=null;s.cache=null;s.key='';s.job=null;s.pinned=null;s.show('','يلزم إضافة صورة لتجهيز الغلاف تلقائيًا.');return;
 }
 const url=source(row,pending),index=list.indexOf(row),old=saved(row);
 input('source').value=String(index);
 if(!s.initialized){
  s.initialized=true;s.edited=false;
  if(initial)s.pinned=initial;
  s.set(old?.state==='review'&&old.mode==='auto'?automatic:old||automatic);
 }
 if(s.row&&(s.row!==row||s.url!==url)){
  s.resetReview();s.edited=true;s.cache=null;s.set(automatic);input('manual').value='';
 }
 s.row=row;s.url=url;s.reviewable();
 const mode=input('mode').value;
 const options={...controls(Object.fromEntries(sliders.map(([k])=>[k,Number(input(k).value)]))),mode};
 for(const [key] of sliders){
  const label=input(key).closest('label');
  label.hidden=['original','ai','candidate'].includes(mode)||(key==='tolerance'&&mode!=='auto');
  label.querySelector('output').textContent=options[key]+(key==='tolerance'?'':'%');
 }
 box.querySelector('[data-manual]').hidden=mode!=='manual';
 const manual=mode==='manual'?input('manual').files[0]:null;
 const unchanged=!s.edited&&!pending(row)&&url===row.querySelector('[name=media_source]').defaultValue.trim();
 const keep=unchanged&&(old||!!form.dataset.id&&!row.dataset.pending&&!!row.querySelector('[name=media_source]').defaultValue.trim());
 const key=JSON.stringify([url,options,!!keep]);
 if(s.key===key&&s.previousRow===row&&s.file===manual)return;
 s.key=key;s.file=manual;s.previousRow=row;
 const ticket=++s.ticket;
 if(keep){
  s.job=null;s.show(old?.url||row.dataset.thumb||url,old?(mode==='ai'?'بانتظار العزل أو مراجعة النتيجة.':messages[old.state]):'الصورة الحالية محفوظة. يمكن الضغط على «إعادة الضبط» لتجربة العزل.');return;
 }
 s.job=render(s,row,url,options,manual,ticket);
 s.job.then(()=>{if(s.ticket===ticket&&form.isConnected)onPreview();});
}

export function galleryPreview(form){
 const image=sessions.get(form)?.image;
 return image&&!image.hidden?image.getAttribute('src'):'';
}
export async function prepareGallery(form,pending,refresh){
 refresh();
 const s=sessions.get(form);
 if(!s?.row||!s.job)return null;
 const ticket=s.ticket,row=s.row;
 const value=await s.job;
 if(!value||ticket!==s.ticket||!row.isConnected||source(row,pending)!==s.url)throw Error('تغيّرت الصورة. يلزم مراجعة الغلاف وإعادة الحفظ.');
 if(value.error)throw Error(value.error);
 return {row,value};
}
export async function appendGallery(prepared,form,data,upload){
 if(!prepared)return;
 const {row,value}=prepared,index=rows(form).indexOf(row),target=data.media[index];
 if(!target||target.kind!=='image'||target.url!==original(row))throw Error('تغيّر ترتيب صور الغلاف. يمكن إعادة الحفظ.');
 if(value.blob&&!value.meta.url)value.meta.url=await upload(value.blob);
 target.gallery_cover=value.meta;data.gallery_v1=true;
}
