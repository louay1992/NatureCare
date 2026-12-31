import {arabicError} from './console-errors.js';
import {working} from './console-feedback.js';
import {escapeHTML as E,number as N,money as M,resultTone,longDateTime,counted,span,matches} from './console-model.js';
import {reviewCatalogue,marginPlan,transfers} from './catalogue-planning.js';
import {decodeCover,paintCover} from './catalogue-cover.js';

const filters=[['all','كل المنتجات'],['imported','المنقولة'],['tiers','تشملها الشرائح'],['cover','غلاف معزول'],['original','الصورة الأصلية'],['published','منشور'],['draft','مسودة'],['paused','بيع موقوف'],['available','رصيد حرّ'],['stock','بلا رصيد حرّ'],['costed','تكلفة موجبة'],['cost','تكلفة ناقصة'],['media','مراجعة الصور'],['health','مراجعة مختص'],['duplicate','أسماء متشابهة'],['price','خلل تسعير'],['outlier','سعر شاذ'],['mismatch','تعارض حجم'],['note','ملاحظات داخلية'],['forecast','توقع متاح'],['quiet','ركود محتمل'],['expiry','قرب الانتهاء'],['reorder','توريد مقترح'],['ready','اجتاز الفحص'],['blocked','بحاجة لمراجعة']];
function has(x,key){
 if(key==='all')return true;
 if(key==='original')return !x.cover&&!!x.first;
 if(key==='available')return x.free>0;
 if(key==='costed')return +x.p.cost>0;
 return x.flags.has(key);
}
const button=(key,title,id='')=>`<button type="button" class="button secondary" data-lc="${key}" data-ref="${E(id)}">${E(title)}</button>`;
const option=(id,title)=>`<option value="${E(id)}">${E(title)}</option>`;
const stat=(key,value,tone='')=>`<div><dt>${E(key)}</dt><dd${tone?` class="money-result" data-tone="${tone}"`:''}>${E(value)}</dd></div>`;
const cash=n=>n==null?'غير محسوب':M(n);
const photo=x=>x.first?`<img decoding="async" loading="lazy" referrerpolicy="no-referrer" alt="" width="56" height="56" src="${E(x.cover?.gallery_cover.url||x.first.thumb_url||x.first.url)}">`:'';
const label=(s,id)=>{const w=s.warehouses.find(w=>w.id===id);return w?[w.name,w.province].filter(Boolean).join(' · '):'مبيعات بلا مستودع محدد';};
const sizes=[[1080,1080,'منشور'],[1080,1920,'قصة'],[1200,628,'إعلان']];

function pricing(box,x,s,c){
 const {p}=x;
 box.innerHTML=`<h3>التسعير والربحية</h3>
 <p>محاكاة لقطعة مدفوعة بالسعر الحالي. عند اختيار فريق نستخدم نسبته ونوزّع حصص القيادة حسب التكليف. في المحاكاة اليدوية نفترض وجود المديرة والنائبة.</p>
 <div class="lc-grid">
 <label>الفريق<select data-team>${option('','محاكاة يدوية')+s.teams.map(t=>option(t.id,t.name)).join('')}</select></label>
 <label>نسبة المشرفة (%)<input type="number" step=".01" min="${s.min}" max="${s.max}" value="${s.min}" data-rate></label>
 <label>مصاريف القطعة<input type="number" min="0" max="9999999999" step=".01" placeholder="0 إن لم توجد" data-expense></label>
 <label>ربح المسوّقة<input type="number" min="0" step=".01" placeholder="السقف تلقائيًا" data-profit></label></div>
 <div aria-live="polite" data-result></div><p>الخصم الآمن حتى نقطة التعادل إذا تحملته الشركة وحدها وبقيت الحصص ثابتة. لا يشمل الهدايا والباقات. لا تغيّر المحاكاة الأسعار والطلبات.</p>`;
 const field=k=>box.querySelector('[data-'+k+']');
 function calculate(){
  const team=s.teams.find(t=>t.id===field('team').value);
  field('rate').disabled=!!team;
  const r=marginPlan(p,s,team,field('rate').value,field('expense').value,field('profit').value,c.marketer_tiers);
  const target=field('result');
  if(team)field('rate').value=r?.rate??'';
  if(!r||box.querySelector('input:invalid')){target.textContent='يلزم التحقق من حدود السعر والنسبة وصلاحية تسعير الفريق.';return;}
  target.innerHTML=`<dl>${stat('تكلفة الشراء',cash(+p.cost>0?p.cost:null))+stat('السعر الإداري',cash(r.base))+stat('المديرة',cash(r.manager))+stat('النائبة',cash(r.deputy))+stat('ربح المشرفة',cash(r.supervisor))+stat('سعر الفريق',cash(r.gross))+stat('سقف المسوّقة',r.cap===Infinity?'مفتوح':cash(r.cap))+stat('سعر الزبون',cash(r.customer))+stat('صافي الشركة',cash(r.net),resultTone(r.net))+stat('الخصم الآمن',cash(r.safe))}</dl>
  ${r.net==null?'<p>يلزم إثبات تكلفة شراء موجبة وإدخال المصاريف أولًا.</p>':r.net<0?'<p>تنبيه · البيع بخسارة</p>':''}
  ${r.customer==null?'<p>يلزم إدخال ربح ضمن شريحة السعر.</p>':''}`;
 }
 box.oninput=calculate;calculate();
}
function stock(box,x,s,write){
 box.innerHTML=`<h3>المخزون والتوريد</h3>
 <p>مبيعات مسلّمة بعد المرتجعات حتى أمس بتوقيت دمشق. نعتمد حتى 30 يومًا، بحد أدنى 14 يومًا من أول بيع مرصود و3 طلبات في الشهر. هدف التوريد يغطي مهلة ${span(s.lead,'يوم')} وأسبوعًا إضافيًا.</p>
 ${x.rows.map(m=>`<article><b>${E(label(s,m.wid))}</b><dl>${stat('فعلي',N(m.qty))+stat('محجوز',N(m.reserved))+stat('حرّ',N(m.free))+stat('مبيعات 30 يومًا',N(m.units))}</dl>
 ${m.daily==null?'بيانات غير كافية للتنبؤ':`<dl>${stat('قطعة يوميًا',m.daily.toFixed(2))+stat('نفاد متوقّع',m.date||'بعد أكثر من 10 سنوات')+stat('توريد قبل النقل',N(m.order))}</dl>`}
 ${m.urgent?'<b>خطر نفاد أثناء مهلة التوريد</b>':''}${m.quiet?'<b>ركود محتمل · لا مبيعات صافية منذ 30 يومًا، يلزم مراجعة تاريخ الاستلام.</b>':''}</article>`).join('')||'<p>لا رصيد أو مبيعات مسجّلة للتوقع.</p>'}
 <h4>اقتراحات نقل قبل الشراء</h4>${transfers(x.rows).map(t=>`<p>${N(t.qty)} من ${E(label(s,t.from))} إلى ${E(label(s,t.to))}</p>`).join('')||'<p>لا يوجد فائض موثّق يقابل حاجة حاليًا.</p>'}
 <p>اقتراحات فقط. يلزم مراجعة الصلاحية والتغطية قبل أي تحويل.</p>
 <h4>دفعات الصلاحية</h4><p>سجل تخطيطي يدوي مستقل عن الجرد. يلزم تحديث الكميات بعد البيع أو النقل. يلزم إدخال صفر لإغلاق دفعة.</p>
 ${x.batches.map(l=>`<article>${E(label(s,l.warehouse_id))} · ${E(l.lot)} · ${counted(l.qty,'قطعة')} · ${E(l.expires)} ${l.expires<s.today?'منتهية':x.expiring.includes(l)?'تنتهي قريبًا':''}
 ${write?button('batch','تعديل',String(s.lots.indexOf(l))):''}</article>`).join('')||'<p>لا دفعات مسجّلة. مدة الصلاحية غير معروفة.</p>'}
 ${write?button('batch','إضافة دفعة'):''}<div data-batch></div>`;
}
function batch(box,x,s,index,save){
 const l=index===''?null:s.lots[+index];
 box.innerHTML=`<form class="lc-grid" data-unsaved>
 <label>المستودع<select required name="warehouse" ${l?'disabled':''}>${s.warehouses.map(w=>option(w.id,label(s,w.id))).join('')}</select></label>
 <label>رقم الدفعة<input required maxlength="60" name="lot" value="${E(l?.lot||'')}" ${l?'readonly':''}></label>
 <label>تاريخ الانتهاء<input required type="date" name="expires" value="${E(l?.expires||'')}"></label>
 <label>الكمية<input required name="qty" type="number" min="${l?0:1}" step="1" value="${l?.qty??''}"></label>
 <button class="button primary" type="submit">حفظ الدفعة</button><span role="status"></span></form>`;
 const form=box.querySelector('form'),f=form.elements;
 if(l)f.warehouse.value=l.warehouse_id;
 form.onsubmit=async e=>{
  e.preventDefault();e.stopPropagation();
  const submit=form.querySelector('button');if(submit.disabled)return;
  const free=working(submit);
  const lot=f.lot.value.trim(),old=l||s.lots.find(b=>b.product_id===x.p.id&&b.warehouse_id===f.warehouse.value&&b.qty===0&&b.lot===lot);
  try{await save({p_product:x.p.id,p_warehouse:f.warehouse.value,p_lot:lot,p_expires:f.expires.value,p_qty:+f.qty.value,p_version:old?.changed_at??null});}
  catch(err){form.querySelector('[role=status]').textContent=arabicError(err);}
  finally{free();}
 };
 f.expires.focus();
}

async function studio(box,x,write){
 box.innerHTML='<h3>استوديو الصور</h3><p role="status">نفحص الدقة والحواف ونقارن الصور…</p><div data-pics></div><div data-stage></div>';
 const choices=[],status=box.querySelector('p'),pics=box.querySelector('[data-pics]'),stage=box.querySelector('[data-stage]');
 for(const m of x.images){
  if(!box.isConnected)return;
  try{
   const input=await decodeCover(m.url),{cut}=paintCover(input);
   const [, ,w,h]=cut.box;
   const score=(cut.state==='ready'?60:0)+Math.min(25,Math.min(w,h)/24)+10*Math.min(w/h,h/w)+(m.role==='card'?5:0);
   choices.push({m,score,ready:cut.state==='ready'});
  }catch{/* Keep the original in the editor even when the source cannot be decoded. */}
 }
 choices.sort((a,b)=>b.score-a.score);
 status.textContent=choices.length?'الأولى هي اقتراحنا حسب سلامة العزل ودقّة العبوة وموضع الصورة. يلزم مراجعة الهوية والحواف قبل الحفظ.':'تعذّر تحميل الصور. يلزم مراجعة الوسائط الأصلية.';
 let turn=0;
 async function choose(index){
  const token=++turn,{m}=choices[index];
  for(const [i,b] of Array.from(pics.children).entries())b.setAttribute('aria-pressed',String(i===index));
  stage.textContent='جارٍ تجهيز المعاينة…';
  try{
   const input=await decodeCover(m.url);
   if(token!==turn||!stage.isConnected)return;
   const {output,cut}=paintCover(input);
   stage.innerHTML=`<p>${cut.state==='ready'?'معاينة معزولة · الأصل محفوظ':'العزل غير موثوق، سنستخدم الصورة كاملة'}</p><div class="lc-actions"></div>${write?button('choose','ضبط هذه الصورة في محرّر الغلاف',m.url):''}`;
   stage.prepend(output);
   for(const [width,height,title] of sizes){
    const b=document.createElement('button');b.type='button';b.className='button secondary';b.textContent=title+' '+width+'×'+height;
    b.onclick=()=>{
     const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
     const ctx=canvas.getContext('2d'),side=Math.min(width,height)*.96;
     ctx.fillStyle='#f6f7ee';ctx.fillRect(0,0,width,height);
     const src=document.createElement('canvas');src.width=input.width;src.height=input.height;
     const data=new ImageData(new Uint8ClampedArray(input.data),input.width,input.height);
     if(cut.alpha)for(let i=0;i<cut.alpha.length;i++)data.data[4*i+3]=cut.alpha[i];
     src.getContext('2d').putImageData(data,0,0);
     const [a,c,w,h]=cut.box,scale=side/Math.max(w,h);
     ctx.imageSmoothingQuality='high';
     ctx.drawImage(src,a,c,w,h,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);
     canvas.toBlob(blob=>{
      if(!blob)return;
      const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='NatureCare-'+x.p.id+'-'+width+'x'+height+'.png';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
     },'image/png');
    };
    stage.querySelector('.lc-actions').append(b);
   }
  }catch{if(token===turn)stage.textContent='تعذّر تجهيز هذه الصورة.';}
 }
 choices.forEach(({m,ready},i)=>{
  const b=document.createElement('button');b.type='button';
  b.innerHTML=`<img loading="lazy" decoding="async" width="58" height="58" alt="" referrerpolicy="no-referrer" src="${E(m.thumb_url||m.url)}">${i===0?'مرشحة · ':''}${ready?'عزل':'أصل'} ${N(i+1)}`;
  b.onclick=()=>void choose(i);pics.append(b);
 });
 if(choices.length)await choose(0);
}

export async function launchCentre({root,read,save,edit,inspect,valid,write}){
 let c,s,all,scope=false,key='all',page=0,q='',current;
 const alive=()=>root.isConnected&&valid();
 async function load(id){
  root.innerHTML='<p role="status">جارٍ جلب المنتجات والأرصدة…</p>';
  try{
   [c,s]=await read();
   if(!alive())return;
   all=reviewCatalogue(c,s).sort((a,b)=>a.score-b.score);
   const x=all.find(x=>x.p.id===id);
   if(x)detail(x);else list();
  }catch{if(alive())root.innerHTML='<p role="alert">تعذّر تحميل بيانات الجاهزية. يلزم التحقق من الاتصال وصلاحيات المنتجات والأصناف.</p>'+button('reload','إعادة المحاولة');}
 }
 function focus(){root.closest('dialog').scrollTop=0;root.querySelector('h3')?.focus({preventScroll:true});}
 function list(){
  current=null;
  const rows=scope?all.filter(x=>has(x,'imported')):all;
  root.innerHTML=`<div class="lc-actions"><h3 tabindex="-1">${counted(rows.length,'منتج')} خارج الأرشيف</h3>${button('reload','تحديث')}</div>
  <p>${longDateTime(s.at)} بتوقيت دمشق · مؤشرات للمراجعة، لا تنشر المنتجات.</p>
  <label class="lc-inline"><input type="checkbox" data-scope ${scope?'checked':''}> المنقولة فقط</label>
  <div class="lc-grid">${filters.slice(0,12).concat(filters.slice(-2)).map(([k,v])=>`<button type="button" class="lc-stat" data-lc="filter" data-ref="${k}" aria-pressed="${key===k}"><strong>${N(rows.filter(x=>has(x,k)).length)}</strong>${v}</button>`).join('')}</div>
  <h3>مدير المنتجات الذكي</h3><div class="lc-grid"><label>حالة المراجعة<select data-filter>${filters.map(([k,v])=>option(k,v+' · '+N(rows.filter(x=>has(x,k)).length))).join('')}</select></label>
  <label>اسم أو صنف<input type="search" value="${E(q)}" data-q></label></div><div data-list></div>`;
  const selector=root.querySelector('[data-filter]');selector.value=key;
  selector.onchange=()=>{key=selector.value;page=0;render();};
  root.querySelector('[data-q]').oninput=e=>{q=e.target.value;page=0;render();};
  root.querySelector('[data-scope]').onchange=e=>{scope=e.target.checked;page=0;list();};
  function render(){
   const result=rows.filter(x=>has(x,key)&&matches(q,x.p.name,x.p.category));
   page=Math.min(page,Math.max(0,Math.ceil(result.length/20)-1));
   for(const b of root.querySelectorAll('.lc-stat'))b.setAttribute('aria-pressed',String(b.dataset.ref===key));
   root.querySelector('[data-list]').innerHTML=`<p role="status">${counted(result.length,'نتيجة')} · الأدنى تقييمًا أولًا</p>${result.slice(page*20,page*20+20).map(x=>`<button class="lc-product" type="button" data-lc="detail" data-ref="${x.p.id}">${photo(x)}<span>${E(x.p.name)}<small>${E(x.issues.slice(0,2).map(i=>i.label).join(' · ')||'اجتاز الفحص')}</small></span><b dir="ltr">${N(x.score)}/100</b></button>`).join('')}
   <div class="lc-actions">${page?button('prev','السابق'):''}${(page+1)*20<result.length?button('next','التالي'):''}</div>`;
  }
  render();
 }
 function detail(x){
  current=x;
  root.innerHTML=`<div class="lc-actions">${button('back','كل النتائج')}${write?button('edit','تعديل المنتج','basics'):''}</div>
  <h3 tabindex="-1">${E(x.p.name)} · ${N(x.score)} من 100</h3>
  <p>${x.p.app_published?'منشور':'مسودة'} · ${x.flags.has('tiers')?'ضمن الشرائح':'بانتظار إعداد الشرائح'} · ${counted(x.free,'قطعة','حرّ')}</p>
  ${x.issues.map(i=>`<article>${E(i.label)} · خصم ${N(i.weight)} ${write&&i.code!=='stock'?button('edit','مراجعة',i.tab):''}</article>`).join('')||'<p>اجتاز الفحص الآلي. يلزم التحقق من مطابقة الصورة والمعلومات قبل النشر.</p>'}
  ${x.note?`<p>${E(x.note)}</p>`:''}${x.dupes.slice(0,6).map(d=>button('detail',d.name,d.id)).join('')}
  <div class="lc-actions">${x.first?button('inspect','مطابقة الصورة والمواصفات بالذكاء الاصطناعي')+button('studio','استوديو الصور'):''}</div>
  <p data-inspect role="status">تُرسل صورة المنتج ومواصفاته فقط عند طلب المطابقة. النتيجة للمراجعة ولا تغني عن المختص.</p>
  <div data-studio></div><div data-pricing></div><div data-stock></div>`;
  pricing(root.querySelector('[data-pricing]'),x,s,c);
  stock(root.querySelector('[data-stock]'),x,s,write);
  focus();
 }
 root.onclick=async e=>{
  const b=e.target.closest('[data-lc]');if(!b||!alive())return;
  const {lc,ref}=b.dataset;
  if(lc==='reload')return load();
  if(lc==='back'){list();root.querySelector('[data-filter]').focus();return;}
  if(lc==='filter'){key=ref;page=0;list();root.querySelector('[data-filter]').focus();return;}
  if(lc==='prev'||lc==='next'){page+=lc==='next'?1:-1;list();root.querySelector('[data-filter]').focus();return;}
  if(lc==='detail')return detail(all.find(x=>x.p.id===ref));
  const x=current;if(!x)return;
  if(write&&lc==='edit')return edit(x.p.id,ref);
  if(write&&lc==='choose')return edit(x.p.id,'media',ref);
  if(write&&lc==='batch')return batch(root.querySelector('[data-batch]'),x,s,ref,async args=>{
   if(!alive())return;
   await save(args);if(alive()&&b.isConnected)await load(x.p.id);
  });
  if(lc==='studio'){b.disabled=true;return studio(root.querySelector('[data-studio]'),x,write);}
  if(lc==='inspect'){
   const status=root.querySelector('[data-inspect]');b.disabled=true;status.textContent='نقارن الاسم والعبوة والمواصفات…';
   try{const result=await inspect(x.p.id);if(!result?.message)throw Error();status.textContent=result.message;}
   catch{status.textContent='المطابقة غير متاحة حاليًا. يلزم مراجعة الصورة يدويًا أو إعادة المحاولة لاحقًا.';}
   finally{b.disabled=false;}
  }
 };
 await load();
}
