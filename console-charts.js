/* Home workspace trends: orders and captain cash over the last days, drawn as inline SVG (no chart library).
   The server counts per Damascus day (admin_home_trends). Time runs right to left like the rest of the RTL console:
   the oldest day sits at the right edge and today at the left. Every value shown in a tooltip is also in the table
   view, two series always carry a legend, and the bars grow once from the baseline unless motion is reduced. */
import {escapeHTML as E,number as N,money as M} from './console-model.js';

// Series hues checked with the dataviz validator against the white panel: CVD ΔE 12.9, normal-vision ΔE 32.
// Gold sits under 3:1, so every bar is backed by the legend, tooltip and table view.
const CREATED='#c9a24a',DELIVERED='#2f8a5f',COLLECTED='#3d657c';
const SVG='http://www.w3.org/2000/svg';
const dayLabel=(day,style='short')=>new Intl.DateTimeFormat(style==='long'?'ar-SY':'ar-SY-u-nu-latn',style==='long'
 ?{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}:{day:'numeric',month:'numeric',timeZone:'UTC'}).format(new Date(day+'T00:00:00Z')).replace(/[\u200e\u200f\u061c]/g,'');
const compact=v=>Math.abs(v)>=1e6?N(Math.round(v/1e5)/10)+'M':Math.abs(v)>=1e4?N(Math.round(v/1e3))+'K':N(v);
// Round the axis top to a clean step so ticks read 0 / half / top.
function niceMax(v){if(v<=0)return 4;const p=10**Math.floor(Math.log10(v)),m=v/p;return (m<=1?1:m<=2?2:m<=2.5?2.5:m<=5?5:10)*p;}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
let grown=false,lastModel=null;
// Plots follow their own width (the sidebar rail and the window both change it) and redraw without growing again.
const resized=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
 for(const {target} of entries)if(target.isConnected&&lastModel)paintTrends(target.parentElement,lastModel);
}):null;

export function trendsPanel(model){
 const t=model?.result;
 const frame=(body,extra='')=>`<section class="panel trends-panel" aria-label="اتجاه الطلبات والتحصيل"${extra}>${body}</section>`;
 if(model?.error&&!t)return frame(`<div class="trends-status" role="alert"><p>تعذّر تحميل رسوم آخر 14 يوماً.</p><button type="button" class="button secondary" data-action="trends-retry">إعادة المحاولة</button></div>`);
 if(!t)return frame(`<div class="trends-grid" aria-busy="true"><div class="chart-skeleton"></div><div class="chart-skeleton"></div><div class="chart-skeleton ring"></div></div>`);
 const totals=t.totals||{},created=Number(totals.created)||0,done=Number(totals.created_delivered)||0;
 const share=created?Math.round(done/created*100):0;
 if(!created&&!Number(totals.delivered)&&!Number(totals.collected))return frame(`<div class="trends-status"><p><b>لا طلبات ولا تحصيل في آخر ${N(t.days)} يوماً.</b> تظهر الرسوم عند إنشاء أول طلب أو تسجيل أول دفعة.</p></div>`);
 const rows=(t.series||[]).map(r=>`<tr><th scope="row">${E(dayLabel(r.day,'long'))}</th><td>${N(r.created)}</td><td>${N(r.delivered)}</td><td>${M(r.collected,t.currency||'ل.س')}</td></tr>`).join('');
 return frame(`<div class="trends-grid${model.loading?' refreshing':''}">
  <article class="chart-card" data-chart="orders"><header><div><h2>الطلبات خلال ${N(t.days)} يوماً</h2><p>${N(created)} طلب أُنشئ · ${N(totals.delivered)} تسليم</p></div>
   <ul class="chart-legend"><li><i style="background:${CREATED}"></i>أُنشئ</li><li><i style="background:${DELIVERED}"></i>سُلّم</li></ul></header>
   <div class="chart-plot" data-chart-plot="orders"></div></article>
  <article class="chart-card" data-chart="cash"><header><div><h2>التحصيل من الكباتن</h2><p>${M(totals.collected,t.currency||'ل.س')} في ${N(totals.payments)} دفعة</p></div></header>
   <div class="chart-plot" data-chart-plot="cash"></div></article>
  <article class="chart-card ring-card"><header><div><h2>نسبة التسليم</h2><p>من طلبات الفترة نفسها</p></div></header>
   <div class="ring-meter" role="img" aria-label="${E(`سُلّم ${N(done)} من ${N(created)} طلباً أُنشئت في آخر ${N(t.days)} يوماً، أي ${N(share)}٪`)}">
    <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-track" cx="60" cy="60" r="50"/><circle class="ring-value" cx="60" cy="60" r="50" pathLength="100" stroke="${DELIVERED}" style="stroke-dashoffset:${100-share}"/></svg>
    <strong dir="ltr">${N(share)}%</strong></div>
   <p class="ring-caption">${N(done)} من ${N(created)} طلب سُلّمت</p>
   <button type="button" class="button text" data-action="route" data-value="orders">فتح الطلبات</button></article>
 </div>
 <details class="chart-table"><summary>عرض الأرقام كجدول</summary><div class="table-scroll"><table><thead><tr><th>اليوم</th><th>أُنشئ</th><th>سُلّم</th><th>التحصيل</th></tr></thead><tbody>${rows}</tbody></table></div></details>`,
 ` data-trend-from="${E(t.from)}"`);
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
   label:kind==='orders'?'الطلبات المنشأة والمسلّمة يومياً':'المبالغ المحصّلة من الكباتن يومياً'});
 }
 if(animate)scope.querySelector('.ring-meter')?.classList.add('grow');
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
  if((series.length-1-i)%every===0){const text=el('text',{x:x0+band/2,y:height-6,class:'tick','text-anchor':'middle'},svg);text.textContent=dayLabel(row.day);}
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
  const title=document.createElement('b');title.textContent=dayLabel(row.day,'long');tip.append(title);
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
