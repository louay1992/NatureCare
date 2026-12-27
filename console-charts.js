/* Home workspace trends: orders and captain cash over the last days, drawn as inline SVG (no chart library).
   The server counts per Damascus day (admin_home_trends). Time runs right to left like the rest of the RTL console:
   the oldest day sits at the right edge and today at the left. Every value shown in a tooltip is also in the table
   view, two series always carry a legend, and the bars grow once from the baseline unless motion is reduced.
   The line and bar charts count events. The ring counts orders created during the reporting period, by state. */
import {escapeHTML as E,number as N,money as M,clock,weekDate,change,percent,counted,span,dayRange} from './console-model.js';

// Use the same hues in both activity charts, always paired with text and a table.
const CREATED='var(--nc-series-a,#087e64)',DELIVERED='var(--nc-series-b,#506dcc)',COLLECTED='var(--nc-series-b,#506dcc)';
const SVG='http://www.w3.org/2000/svg';
const dayLabel=weekDate;
// Under a chart each day is its number; the months are said once, in the range beside the legend.
const dayNumber=day=>Number(String(day).slice(8,10));
const compact=v=>Math.abs(v)>=1e6?N(Math.round(v/1e5)/10)+'M':Math.abs(v)>=1e4?N(Math.round(v/1e3))+'K':N(v);
// Round the axis top to a clean step so ticks read 0 / half / top.
function niceMax(v){if(v<=0)return 4;const p=10**Math.floor(Math.log10(v)),m=v/p;return (m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*p;}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.dataset.ncMotion==='reduce'||document.documentElement.dataset.motion==='reduced';
let grown=false,lastModel=null;
// Plots follow their own width (the sidebar rail and the window both change it) and redraw without growing again.
const resized=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
 for(const {target} of entries)if(target.isConnected&&lastModel)paintTrends(target.parentElement,lastModel);
}):null;

export function trendsPanel(model){
 const t=model?.result;
 const frame=(body,extra='')=>`<section class="panel trends-panel" aria-label="اتجاه الطلبات والتحصيل"${extra}>${body}</section>`;
 // A failed read is named once at the top of the page (console-home.js); no card repeats it.
 if(model?.error&&!t)return '';
 if(!t)return frame(`<div class="trends-grid" aria-busy="true"><div class="chart-skeleton"></div><div class="chart-skeleton"></div></div>`);
 const totals=t.totals||{};
 if(!completeTrends(t)){
  return frame('<div class="trends-status" role="status"><p>البيانات اليومية غير مكتملة. تعذّر عرض التفاصيل.</p><button class="button secondary" type="button" data-action="trends-retry">إعادة المحاولة</button></div>');
 }
 const created=Number(totals.created);
 if(!created&&!Number(totals.delivered)&&!Number(totals.collected))return frame(`<div class="trends-status"><p><b>لا طلبات ولا تحصيل في آخر ${span(t.days,'يوم')}.</b> تظهر الرسوم عند إنشاء أول طلب أو تسجيل أول دفعة.</p></div>`);
 const rows=(t.series||[]).map(r=>`<tr><th scope="row">${E(dayLabel(r.day))}</th><td>${N(r.created)}</td><td>${N(r.delivered)}</td><td>${E(M(r.collected,t.currency||'ل.س'))}</td></tr>`).join('');
 return frame(`<div class="trends-grid${model.loading?' refreshing':''}">
  <article class="chart-card" data-chart="orders"><header><div><h2>الطلبات خلال ${span(t.days,'يوم')}</h2><p>${counted(created,'طلب','جديد')} · ${counted(totals.delivered,'تسليم')} · ${dayRange(t.from,t.to)}</p></div>
   <ul class="chart-legend"><li><i style="background:${CREATED}"></i>أُنشئ</li><li><i style="background:${DELIVERED}"></i>سُلّم</li></ul></header>
   <div class="chart-plot" data-chart-plot="orders"></div></article>
  <article class="chart-card" data-chart="cash"><header><div><h2>التحصيل من الكباتن</h2><p>${E(M(totals.collected,t.currency||'ل.س'))} في ${counted(totals.payments,'دفعة','',{after:true})}</p></div></header>
   <div class="chart-plot" data-chart-plot="cash"></div></article>
 </div>
 <details class="chart-table"><summary>عرض الأرقام كجدول</summary><div class="table-scroll"><table><thead><tr><th>اليوم</th><th>أُنشئ</th><th>سُلّم</th><th>التحصيل</th></tr></thead><tbody>${rows}</tbody></table></div></details>`,
 ` data-trend-from="${E(t.from)}"`);
}

// Trends are activity by day. Delivery on day X does not imply the order was created on day X.
// The distribution below uses a different, explicit cohort: orders created within the entire reporting period.
const metricIcons={created:'package',delivered:'check-circle',collected:'wallet',open:'clock-counter-clockwise'};
const numeric=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v));
function validDay(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const date=new Date(v+'T00:00:00Z');
 return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===v;
}
function completeTrends(t){
 return numeric(t.days)&&Array.isArray(t.series)&&t.series.length>0&&
  ['created','delivered','collected','payments'].every(k=>numeric(t.totals?.[k]))&&
  t.series.every(r=>validDay(r?.day)&&['created','delivered','collected'].every(k=>numeric(r[k])));
}
function smoothLine(values,max,min=0){
 const dx=100/(values.length-1),y=v=>100-100*(v-min)/(max-min||1);
 return values.map((v,i)=>{
  const x=100-i*dx;
  if(!i)return 'M100 '+y(v);
  return 'C'+(x+dx*.6)+' '+y(values[i-1])+' '+(x+dx*.4)+' '+y(v)+' '+x+' '+y(v);
 }).join('');
}
function sparkline(series,key){
 const data=series.slice(-7).map(r=>r?.[key]);
 if(data.length<2||data.some(v=>!numeric(v)))return '';
 const path=smoothLine(data,Math.max(...data),Math.min(...data));
 return `<svg class="nc-home-spark" viewBox="-4 -12 108 135" preserveAspectRatio="none" aria-hidden="true">
   <path d="${path}L0 123H100Z" fill="currentColor" opacity=".09"/>
   <path class="nc-trace" d="${path}" pathLength="1" vector-effect="non-scaling-stroke" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
}
function linePlot(rows,hidden){
 const longest=rows.length,last=longest-1,created=rows.map(r=>Number(r.created)),delivered=rows.map(r=>Number(r.delivered));
 const ceiling=niceMax(Math.max(0,...created,...delivered)),step=ceiling<4?1:Math.ceil(ceiling/4),max=step*4;
 const lines=[smoothLine(created,max),smoothLine(delivered,max)];
 const ticks=[0,1,2,3,4].map(i=>`<i style="bottom:${25*i}%"><bdi>${compact(step*i)}</bdi></i>`).join('');
 const dots=rows.map((r,i)=>{
  const label=dayLabel(r.day),text=label+'، أُنشئ '+N(r.created)+'، سُلّم '+N(r.delivered);
  return `<span class="nc-line-day" style="left:${100-i/last*100}%;--c:${100-100*r.created/max}%;--d:${100-100*r.delivered/max}%" data-day-label="${E(text)}">
    <i></i><i></i><bdi>${dayNumber(r.day)}</bdi>
    <span class="nc-day-tip" dir="rtl"><b>${E(label)}</b><span>أُنشئ <bdi>${N(r.created)}</bdi></span><span>سُلّم <bdi>${N(r.delivered)}</bdi></span></span></span>`;
 }).join('');
 return `<div class="nc-line-plot" data-overview-days="${longest}" dir="ltr"${hidden?' hidden':''}>
   <div class="nc-axis" aria-hidden="true">${ticks}</div>
   <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="nc-area-${longest}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--nc-series-a)" stop-opacity=".26"/><stop offset="1" stop-color="var(--nc-series-a)" stop-opacity=".015"/></linearGradient></defs>
    <path d="${lines[0]}V100H100Z" fill="url(#nc-area-${longest})" class="nc-overview-area"/>
    ${lines.map((d,i)=>`<path class="nc-trace" d="${d}" fill="none" stroke="var(--nc-series-${i?'b':'a'})" vector-effect="non-scaling-stroke" stroke-width="${i?2.3:3}" pathLength="1" stroke-linecap="round"/>`).join('')}
   </svg>
   <div class="nc-line-days" aria-hidden="true">${dots}</div>
   <input type="range" dir="rtl" data-value="line-${longest}" min="0" max="${last}" value="${last}" step="1" aria-label="تاريخ حركة الطلبات، ${counted(longest,'يوم')}">
 </div>`;
}
let lineRange=7;
function orderLine(t){
 const series=Array.isArray(t?.series)?t.series:[];
 if(series.length<2||series.some(r=>!validDay(r?.day)||!numeric(r.created)||!numeric(r.delivered))||
    !series.some(r=>+r.created||+r.delivered))return '';
 const sizes=series.length>7?[7,series.length]:[series.length];
 const active=sizes.includes(lineRange)?lineRange:series.length;
 return `<section class="panel nc-home-line" aria-label="حركة الطلبات">
   <div class="panel-head"><h2>حركة الطلبات</h2><div class="nc-line-tools">
    ${sizes.length>1?`<div role="group" aria-label="فترة الرسم الخطي" class="nc-line-range">${sizes.map(n=>`<button type="button" aria-pressed="${n===active}" data-range-days="${n}" data-value="range-${n}">${counted(n,'يوم')}</button>`).join('')}</div>`:''}
    ${completeTrends(t)?`<button type="button" class="nc-line-table" data-value="open-chart-table" title="عرض جدول آخر ${span(t.days,'يوم')}" aria-label="عرض جدول آخر ${span(t.days,'يوم')}">
     <svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9H21 M3 14.5H21 M15 9V20"/></svg>
    </button>`:''}
   </div></div>
   <div class="nc-series-labels"><span>أُنشئ</span><span>سُلّم</span>${sizes.map(n=>`<small data-range-of="${n}"${n!==active?' hidden':''}>${dayRange(series.at(-n).day,series.at(-1).day)} · دمشق</small>`).join('')}</div>
   ${sizes.map(n=>linePlot(series.slice(-n),n!==active)).join('')}
 </section>`;
}
const bound=new WeakSet();
function bindOverview(scope){
 const jump=scope.querySelector('[data-overview-jump]');
 if(jump){
  const count=jump.querySelector('[data-overview-count]');
  const list=document.querySelector('[data-attention-list]');
  if(count&&list?.dataset.loaded==='true')count.textContent=N(list.querySelectorAll('.attention-group>.attention-row:not(.live-gone)').length);
  if(!bound.has(jump)){
   bound.add(jump);
   jump.addEventListener('click',()=>{const title=document.getElementById('attention-title');title?.focus({preventScroll:true});title?.scrollIntoView({block:'start'});});
  }
 }
 const chart=scope.querySelector('.nc-home-line');
 if(!chart||bound.has(chart))return;
 bound.add(chart);
 chart.querySelector('.nc-line-table')?.addEventListener('click',()=>{
  const table=document.querySelector('[data-trends-slot] .chart-table');
  if(!table)return;
  table.open=true;
  table.querySelector('summary')?.focus({preventScroll:true});
  table.scrollIntoView({block:'start'});
 });
 const plots=[...chart.querySelectorAll('[data-overview-days]')];
 const buttons=[...chart.querySelectorAll('[data-range-days]')];
 for(const button of buttons)button.addEventListener('click',()=>{
  lineRange=Number(button.dataset.rangeDays);
  for(const other of buttons)other.setAttribute('aria-pressed',String(other===button));
  for(const plot of plots)plot.hidden=Number(plot.dataset.overviewDays)!==lineRange;
  for(const range of chart.querySelectorAll('[data-range-of]'))range.hidden=Number(range.dataset.rangeOf)!==lineRange;
 });
 for(const plot of plots){
  const input=plot.querySelector('input'),days=plot.querySelectorAll('.nc-line-day');
  let selected=days.length-1;
  function show(index,detail=true){
   days[selected].classList.remove('nc-marked');
   selected=index;
   const day=days[index];
   day.classList.add('nc-marked');
   input.value=String(index);
   input.setAttribute('aria-valuetext',day.dataset.dayLabel);
   plot.classList.toggle('nc-detail',detail);
  }
  show(selected,false);
  const close=()=>show(days.length-1,false);
  input.addEventListener('input',()=>show(+input.value));
  input.addEventListener('focus',()=>show(selected));
  input.addEventListener('blur',close);
  input.addEventListener('pointermove',e=>{
   if(e.buttons||e.pointerType!=='mouse')return;
   const box=input.getBoundingClientRect();
   if(box.width)show(Math.max(0,Math.min(days.length-1,Math.round((box.right-e.clientX)/box.width*(days.length-1)))));
  });
  input.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!input.matches(':focus-visible'))close();});
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape')close();
   if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();
    show(Math.max(0,Math.min(days.length-1,selected+(e.key==='ArrowRight'?-1:1))));
   }
  });
 }
}
// Deltas use like-for-like counts when yesterday's matching cut-off is available.
const SPLIT=[['delivered','مسلَّم','var(--nc-series-a)'],['moving','جارية','var(--nc-series-b)'],['postponed','مؤجل','var(--nc-series-c)'],['ended','أُغلق دون تسليم','var(--nc-series-d)']];
// Deltas stay in muted ink: a day is uneven by the hour. Only a real drop on a real base turns warm.
function delta(value,base,money){
 if(base==null)return {text:'',label:'',tone:'quiet'};
 if(money?base<=0:base<5)return {text:'',label:'',tone:'quiet'};
 const p=Math.round((value-base)/base*100),drop=p<=-25&&(money||base>=20);
 return {text:change(p,'%'),label:p>0?`، أعلى بـ ${N(p)}%`:p<0?`، أقل بـ ${N(-p)}%`:'، بلا تغيير',tone:drop?'down':p>0?'up':'flat'};
}
export function todayPanels(model,{open=null,waiting=null,icon=()=>'',synced=null}={}){
 const t=model?.result,failed=!!model?.error,series=Array.isArray(t?.series)?t.series:[],last=series.at(-1),today=validDay(last?.day)&&last.day===t.to?last:null;
 const y=t?.yesterday,prior=series.at(-2),cur=t?.currency||'ل.س';
 const whole=!y&&today&&validDay(prior?.day)&&Date.parse(today.day)-Date.parse(prior.day)===86400000?prior:null;
 const since=y?'أمس حتى هذه الساعة':'أمس كاملًا';
 const kpi=(key,label,value,options={})=>{
  const money=key==='collected',base=options.base,ready=numeric(value);
  const d=ready&&numeric(base)?delta(Number(value),Number(base),money):{text:'',label:'',tone:'quiet'};
  const number=ready?`<span class="today-value"><strong data-count="${Number(value)}" data-decimals="2" dir="ltr">${N(value)}</strong>${money?`<small class="today-unit">${E(cur)}</small>`:''}</span>`
   :failed||t?'<strong class="today-none">—</strong>':'<span class="today-skel" aria-hidden="true"></span>';
  const context=numeric(base)?(y?'أمس ':'أمس كاملًا ')+N(base):options.description;
  const baseLine=ready&&context?`<span class="today-base tone-${d.tone}">${E(context)}${d.text?` <bdi dir="ltr" class="today-delta">${E(d.text)}</bdi>`:''}</span>`:'';
  const display=v=>money?M(v,cur):N(v);
  const hint=numeric(base)?since+' '+display(base)+(d.label||''):options.description;
  const name=ready?label+'، '+display(value)+(hint?'، '+hint:''):label+'، '+(t||failed?'غير متاح':'جارٍ التحميل');
  return `<button type="button" class="today-kpi" data-today="${key}" data-action="home-today" data-value="${key}" aria-label="${E(name)}" title="${E(name)}">
   <span class="today-label"><span>${icon(metricIcons[key])}</span>${E(label)}</span>${number}${baseLine}${ready&&key!=='open'?sparkline(series,key):''}</button>`;
 };
 const status=failed&&t?'<span class="today-status" role="status">آخر بيانات متاحة</span>':model?.loading&&t?'<span class="today-status" role="status">جارٍ التحديث…</span>':'';
 const date=validDay(t?.to)?dayLabel(t.to):'';
 const panel=`<section class="panel today-panel" aria-labelledby="today-title">
  <div class="panel-head"><div><h2 id="today-title">أرقام اليوم</h2>
  <p>${icon('calendar-blank')}${E(date||'بتوقيت دمشق')}${synced&&Number.isFinite(Date.parse(synced))?' · آخر مزامنة '+clock(synced):''}</p></div>
  ${status}<button type="button" class="nc-home-jump" data-value="attention" data-overview-jump>${icon('bell')}المهام <bdi data-overview-count>…</bdi>${icon('arrow-left')}</button></div>
  <div class="today-grid">
  ${kpi('created','طلبات اليوم',today?.created,{base:(y||whole)?.created})}
  ${kpi('delivered','المسلَّم اليوم',today?.delivered,{base:(y||whole)?.delivered})}
  ${kpi('open','طلبات مفتوحة',open,{description:waiting==null?'':'بلا كابتن '+N(waiting)})}
  ${kpi('collected','التحصيل اليوم',today?.collected,{base:(y||whole)?.collected})}
 </div></section>`;
 return panel+orderLine(t)+splitPanel(t);
}
function splitPanel(t){
 const sp=t?.split;
 if(!sp||!numeric(t?.days)||!validDay(t?.from)||!validDay(t?.to)||SPLIT.some(([k])=>!numeric(sp[k])||sp[k]<0))return '';
 const parts=SPLIT.map(([k,label,color])=>[k,label,color,Number(sp[k])]),total=parts.reduce((a,p)=>a+p[3],0);
 if(!total)return '';
 const share=n=>n&&n/total<.01?'<1%':percent(n/total*100,{max:0});
 const aria=`طلبات آخر ${span(t.days,'يوم')} (${N(total)}): `+parts.map(([,l,,n])=>`${l} ${N(n)}`).join('، ');
 const active=parts.filter(p=>p[3]);
 let offset=0;
 const arcs=active.map(([key,,color,value])=>{
  const size=value/total*100,gap=active.length===1?0:Math.min(.8,size/4);
  const arc=`<circle class="nc-fraction" data-segment="${key}" cx="62" cy="62" r="52" stroke="${color}" pathLength="100" stroke-dasharray="${size-gap} 100" stroke-dashoffset="${-offset-gap/2}"/>`;
  offset+=size;
  return arc;
 }).join('');
 return `<section class="panel split-panel" aria-labelledby="split-title"><div class="panel-head"><h2 id="split-title">توزيع الطلبات</h2>
  <span>المنشأة في آخر ${span(t.days,'يوم')}</span></div>
  <div class="nc-distribution">
   <div class="nc-order-ring" aria-hidden="true"><svg viewBox="0 0 124 124"><g fill="none" stroke-width="17" transform="rotate(-90 62 62)">${arcs}</g></svg><b class="split-total">${N(total)}</b><span>طلب</span></div>
   <ul class="split-legend">${parts.map(([k,l,c,n])=>`<li><button type="button" data-action="home-split" data-value="${k}" aria-label="${E(`${l}: ${N(n)} من ${N(total)}، فتح الطلبات`)}"><i style="background:${c}"></i><span>${E(l)}</span><b>${N(n)}</b><small>${E(share(n))}</small></button></li>`).join('')}</ul>
  </div>
  <div class="nc-ratio"><span>نسبة التسليم من طلبات الفترة</span><bdi>${E(share(parts[0][3]))}</bdi></div>
  <div class="split-bar" role="img" aria-label="${E(aria)}">${active.map(([k,,c,n])=>`<i class="split-seg" data-part="${k}" style="flex-grow:${n};background:${c}"></i>`).join('')}</div>
 </section>`;
}
// Numbers count up once per visit and the bar grows from the right; a copy carries the moving digits so the real
// number never changes under a reader or an assistive technology. Nothing moves when motion is reduced.
let rolled=false;
export function paintToday(scope){
 if(!scope)return;
 bindOverview(scope);
 if(reduced())return;
 const bar=scope.querySelector('.split-bar');
 if(bar&&!bar.dataset.grown){bar.dataset.grown='1';if(!paintToday.barGrown){paintToday.barGrown=true;bar.classList.add('grow');}}
 const nums=[...scope.querySelectorAll('.today-kpi strong[data-count]')];
 if(rolled||nums.length<4)return;
 rolled=true;
 const start=performance.now(),dur=700,live=nums.map(n=>{const g=document.createElement('span');g.className='count-ghost';g.setAttribute('aria-hidden','true');g.textContent='0';n.after(g);n.classList.add('counting');return [n,g,Number(n.dataset.count)||0,10**Number(n.dataset.decimals||0)];});
 const step=now=>{const p=Math.min(1,(now-start)/dur),e=1-(1-p)**3;
  for(const [,g,v,k] of live)g.textContent=N(Math.round(v*e*k)/k);
  if(p<1)requestAnimationFrame(step);else for(const [n,g] of live){g.remove();n.classList.remove('counting');}};
 requestAnimationFrame(step);
}

// Draw (or redraw at a new width) every plot in the slot. Called after each render of the home page and on resize.
export function paintTrends(scope,model){
 const t=model?.result;if(!t)return;
 lastModel=model;
 const series=t.series||[],animate=!grown&&!reduced();
 for(const plot of scope.querySelectorAll('[data-chart-plot]')){
  resized?.observe(plot);
  const width=Math.round(plot.clientWidth);
  if(!width||plot.dataset.width===String(width)&&plot.firstChild)continue;
  plot.dataset.width=String(width);
  const kind=plot.dataset.chartPlot;
  const keys=kind==='orders'?[['created',CREATED,'أُنشئ'],['delivered',DELIVERED,'سُلّم']]:[['collected',COLLECTED,'التحصيل']];
  drawBars(plot,series,keys,{width,money:kind==='cash',currency:t.currency||'ل.س',animate,
   label:kind==='orders'?'الطلبات المنشأة والمسلّمة يوميًا':'المبالغ المحصّلة من الكباتن يوميًا'});
 }
 grown=true;
}

function el(name,attrs={},parent){const node=document.createElementNS(SVG,name);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);parent?.append(node);return node;}

function drawBars(plot,series,keys,{width,money,currency,animate,label}){
 const height=168,axis=40,top=12,bottom=24,inner=width-axis-4,plotHeight=height-top-bottom;
 const max=niceMax(Math.max(0,...series.flatMap(r=>keys.map(([k])=>Number(r[k])||0))));
 const band=inner/Math.max(1,series.length),gap=2;
 const bar=Math.max(3,Math.min(keys.length>1?10:18,(band-6-gap*(keys.length-1))/keys.length));
 const group=bar*keys.length+gap*(keys.length-1);
 const y=v=>top+plotHeight-(v/max)*plotHeight;
 // RTL: the axis sits on the right and the oldest day next to it; today is the leftmost band.
 const bandX=i=>inner-(i+1)*band;
 const svg=el('svg',{viewBox:`0 0 ${width} ${height}`,width,height,role:'img','aria-label':label+'. التفاصيل في جدول الأرقام.',tabindex:'0',class:'bar-chart'});
 for(const tick of [0,max/2,max]){
  el('line',{x1:0,x2:inner,y1:y(tick),y2:y(tick),class:tick?'grid':'baseline'},svg);
  const text=el('text',{x:width-2,y:y(tick)+4,class:'tick','text-anchor':'end'},svg);
  text.textContent=money?compact(tick):N(tick);
 }
 const every=band<22?3:band<34?2:1;
 const columns=series.map((row,i)=>{
  const x0=bandX(i),start=x0+(band-group)/2,g=el('g',{class:'bar-group'},svg);
  el('rect',{x:x0,y:top,width:band,height:plotHeight+bottom,class:'hit'},g);
  keys.forEach(([key,color],k)=>{
   const v=Number(row[key])||0;if(!v)return;
   // In RTL the first series stands to the right of its partner.
   const x=start+(keys.length-1-k)*(bar+gap),yy=y(v),h=Math.max(2,top+plotHeight-yy),r=Math.min(4,bar/2,h);
   const path=el('path',{d:`M${x},${top+plotHeight}V${top+plotHeight-h+r}Q${x},${top+plotHeight-h} ${x+r},${top+plotHeight-h}H${x+bar-r}Q${x+bar},${top+plotHeight-h} ${x+bar},${top+plotHeight-h+r}V${top+plotHeight}Z`,fill:color,class:'bar'},g);
   if(animate)path.style.animationDelay=Math.min(i,13)*20+'ms';
  });
  // Count labels back from today so the newest day is always named and labels never touch.
  if((series.length-1-i)%every===0){const text=el('text',{x:x0+band/2,y:height-6,class:'tick','text-anchor':'middle'},svg);text.textContent=dayNumber(row.day);}
  return g;
 });
 if(animate)svg.classList.add('grow');
 const tip=document.createElement('div');tip.className='chart-tip';tip.setAttribute('aria-hidden','true');
 plot.replaceChildren(svg,tip);
 let active=-1;
 const show=i=>{
  if(i<0||i>=series.length){hide();return;}
  active=i;columns.forEach((g,j)=>g.classList.toggle('active',j===i));
  const row=series[i];tip.replaceChildren();
  const title=document.createElement('b');title.textContent=dayLabel(row.day);tip.append(title);
  for(const [key,color,name] of keys){
   const line=document.createElement('span'),swatch=document.createElement('i'),value=document.createElement('strong'),caption=document.createElement('small');
   swatch.style.background=color;value.textContent=money?M(row[key],currency):N(row[key]);caption.textContent=name;
   line.append(swatch,value,caption);tip.append(line);
  }
  const center=bandX(i)+band/2;
  tip.style.insetInlineStart='auto';tip.style.left=Math.max(4,Math.min(width-tip.offsetWidth-4,center-tip.offsetWidth/2))+'px';
  tip.classList.add('visible');
 };
 const hide=()=>{active=-1;columns.forEach(g=>g.classList.remove('active'));tip.classList.remove('visible');};
 svg.addEventListener('pointermove',e=>{const box=svg.getBoundingClientRect(),x=e.clientX-box.left;show(Math.floor((inner-x)/band));});
 svg.addEventListener('pointerleave',hide);
 svg.addEventListener('blur',hide);
 svg.addEventListener('focus',()=>show(active<0?series.length-1:active));
 // Arrow keys follow the visual direction: left moves toward today, right toward older days.
 svg.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const step=e.key==='ArrowLeft'?1:-1;show(Math.max(0,Math.min(series.length-1,(active<0?series.length-1:active)+step)));}
  if(e.key==='Home'){e.preventDefault();show(0);}if(e.key==='End'){e.preventDefault();show(series.length-1);}
  if(e.key==='Escape')hide();
 });
}
