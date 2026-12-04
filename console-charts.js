/* Home workspace trends: orders and captain cash over the last days, drawn as inline SVG (no chart library).
   The server counts per Damascus day (admin_home_trends). Time runs right to left like the rest of the RTL console:
   the oldest day sits at the right edge and today at the left. Every value shown in a tooltip is also in the table
   view, two series always carry a legend, and the bars grow once from the baseline unless motion is reduced.
   Today's numbers sit beside «يحتاج تدخلك»: each against yesterday up to the same hour, and one bar splitting the
   period's orders by where each stands now; every number opens the list it counts. */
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
 // A failed read is named once at the top of the page (console-home.js); no card repeats it.
 if(model?.error&&!t)return '';
 if(!t)return frame(`<div class="trends-grid" aria-busy="true"><div class="chart-skeleton"></div><div class="chart-skeleton"></div></div>`);
 const totals=t.totals||{},created=Number(totals.created)||0;
 if(!created&&!Number(totals.delivered)&&!Number(totals.collected))return frame(`<div class="trends-status"><p><b>لا طلبات ولا تحصيل في آخر ${N(t.days)} يوماً.</b> تظهر الرسوم عند إنشاء أول طلب أو تسجيل أول دفعة.</p></div>`);
 const rows=(t.series||[]).map(r=>`<tr><th scope="row">${E(dayLabel(r.day,'long'))}</th><td>${N(r.created)}</td><td>${N(r.delivered)}</td><td>${M(r.collected,t.currency||'ل.س')}</td></tr>`).join('');
 return frame(`<div class="trends-grid${model.loading?' refreshing':''}">
  <article class="chart-card" data-chart="orders"><header><div><h2>الطلبات خلال ${N(t.days)} يوماً</h2><p>${N(created)} طلب أُنشئ · ${N(totals.delivered)} تسليم في الفترة</p></div>
   <ul class="chart-legend"><li><i style="background:${CREATED}"></i>أُنشئ</li><li><i style="background:${DELIVERED}"></i>سُلّم</li></ul></header>
   <div class="chart-plot" data-chart-plot="orders"></div></article>
  <article class="chart-card" data-chart="cash"><header><div><h2>التحصيل من الكباتن</h2><p>${M(totals.collected,t.currency||'ل.س')} في ${N(totals.payments)} دفعة</p></div></header>
   <div class="chart-plot" data-chart-plot="cash"></div></article>
 </div>
 <details class="chart-table"><summary>عرض الأرقام كجدول</summary><div class="table-scroll"><table><thead><tr><th>اليوم</th><th>أُنشئ</th><th>سُلّم</th><th>التحصيل</th></tr></thead><tbody>${rows}</tbody></table></div></details>`,
 ` data-trend-from="${E(t.from)}"`);
}

// ---- Today, beside the action list ----
// A delta only when yesterday's base is big enough to mean something; a tiny base reads as a quiet number.
const SPLIT=[['delivered','مسلَّم','#2f8a5f'],['moving','جارية','#8fb3a0'],['postponed','مؤجل','#c5a768'],['ended','أُغلق دون تسليم','#a8604f']];
// Deltas stay in muted ink: a day is uneven by the hour. Only a real drop on a real base turns warm.
function delta(value,base,money){
 if(base==null)return {text:'',label:'',tone:'quiet'};
 if(money?base<=0:base<5)return {text:'',label:'',tone:'quiet'};
 const p=Math.round((value-base)/base*100),drop=p<=-25&&(money||base>=20);
 return {text:(p>0?'+':p<0?'\u2212':'')+N(Math.abs(p))+'٪',label:p>0?`، أعلى بـ ${N(p)}٪`:p<0?`، أقل بـ ${N(-p)}٪`:'، بلا تغيير',tone:drop?'down':'flat'};
}
export function todayPanels(model,{open=null,waiting=null}={}){
 const t=model?.result,failed=model?.error&&!t,series=t?.series||[],last=series.at(-1),today=last&&last.day===t.to?last:null;
 // Yesterday up to this hour from the server; a server without it compares with the whole of yesterday.
 const y=t?.yesterday,whole=!y&&series.length>1?series.at(-2):null,cur=t?.currency||'ل.س';
 const base=k=>y?Number(y[k])||0:whole?Number(whole[k])||0:null;
 const since=y?'أمس حتى هذه الساعة':'أمس كاملاً';
 const kpi=(key,label,value,{money=false,baseValue=null,baseText='',aria=''}={})=>{
  const ready=value!=null&&!failed,d=ready&&baseValue!=null?delta(value,baseValue,money):{text:'',label:'',tone:'quiet'};
  // Millions read as «1.2 مليون» on the card; the exact amount is in the accessible name and the charts' table.
  const big=money&&Math.abs(value)>=1e6,shown=big?Math.round(value/1e5)/10:value;
  const number=!ready?(failed?'<strong class="today-none">—</strong>':'<span class="today-skel" aria-hidden="true"></span>')
   :`<span class="today-value"><strong data-count="${Number(shown)}"${big?' data-decimals="1"':''}>${N(shown)}</strong>${money?`<small class="today-unit">${E((big?'مليون ':'')+cur)}</small>`:''}</span>`;
  const baseLine=ready&&baseText?`<span class="today-base tone-${d.tone}">${E(baseText)}${d.text?` <bdi dir="ltr" class="today-delta">${d.text}</bdi>`:''}</span>`:'';
  const name=ready?`${label}: ${money?M(value,cur):N(value)}${aria?'، '+aria:''}${d.label}`:label;
  return `<button type="button" class="today-kpi" data-today="${key}" data-action="home-today" data-value="${key}" aria-label="${E(name)}"><span class="today-label">${E(label)}</span>${number}${baseLine}</button>`;
 };
 const b={created:base('created'),delivered:base('delivered'),collected:base('collected')};
 const yest=(k,money)=>b[k]==null?{}:{baseValue:b[k],baseText:'أمس '+N(b[k]),aria:`${since} ${money?M(b[k],cur):N(b[k])}`};
 const status=model?.loading&&t?'<span class="today-status" role="status">جارٍ التحديث…</span>':'';
 const panel=`<section class="panel today-panel" aria-labelledby="today-title"><div class="panel-head"><h2 id="today-title">اليوم</h2>${status}</div><div class="today-grid">
  ${kpi('created','طلبات اليوم',t?Number(today?.created)||0:null,yest('created'))}
  ${kpi('delivered','المسلَّم اليوم',t?Number(today?.delivered)||0:null,yest('delivered'))}
  ${kpi('collected','التحصيل اليوم',t?Number(today?.collected)||0:null,{money:true,...yest('collected',true)})}
  ${open==null?`<button type="button" class="today-kpi" data-today="open" data-action="home-today" data-value="open" aria-label="طلبات مفتوحة"><span class="today-label">طلبات مفتوحة</span><span class="today-skel" aria-hidden="true"></span></button>`
   :`<button type="button" class="today-kpi" data-today="open" data-action="home-today" data-value="open" aria-label="${E(`طلبات مفتوحة: ${N(open)}، منها ${N(waiting||0)} بانتظار الإسناد`)}"><span class="today-label">طلبات مفتوحة</span><span class="today-value"><strong data-count="${open}">${N(open)}</strong></span><span class="today-base tone-quiet">بانتظار الإسناد ${N(waiting||0)}</span></button>`}
 </div></section>`;
 return panel+splitPanel(t);
}
function splitPanel(t){
 const sp=t?.split;if(!sp)return '';
 const parts=SPLIT.map(([k,label,color])=>[k,label,color,Number(sp[k])||0]),total=parts.reduce((a,p)=>a+p[3],0);
 if(!total)return '';
 const share=n=>n&&n/total<.01?'<1٪':N(Math.round(n/total*100))+'٪';
 const aria=`طلبات آخر ${N(t.days)} يومًا (${N(total)}): `+parts.map(([,l,,n])=>`${l} ${N(n)}`).join('، ');
 return `<section class="panel split-panel" aria-labelledby="split-title"><div class="panel-head"><h2 id="split-title">أين طلبات آخر ${N(t.days)} يومًا الآن</h2><b class="split-total">${N(total)}</b></div>
  <div class="split-bar" role="img" aria-label="${E(aria)}">${parts.filter(p=>p[3]).map(([k,,c,n])=>`<i class="split-seg" data-part="${k}" style="flex-grow:${n};background:${c}"></i>`).join('')}</div>
  <ul class="split-legend">${parts.map(([k,l,c,n])=>`<li><button type="button" data-action="home-split" data-value="${k}" aria-label="${E(`${l}: ${N(n)} من ${N(total)}، افتح الطلبات`)}"><i style="background:${c}"></i><span>${E(l)}</span><b>${N(n)}</b><small>${share(n)}</small></button></li>`).join('')}</ul></section>`;
}
// Numbers count up once per visit and the bar grows from the right; a copy carries the moving digits so the real
// number never changes under a reader or an assistive technology. Nothing moves when motion is reduced.
let counted=false;
export function paintToday(scope){
 if(!scope||reduced()||document.documentElement.dataset.motion==='reduced')return;
 const bar=scope.querySelector('.split-bar');
 if(bar&&!bar.dataset.grown){bar.dataset.grown='1';if(!paintToday.barGrown){paintToday.barGrown=true;bar.classList.add('grow');}}
 const nums=[...scope.querySelectorAll('.today-kpi strong[data-count]')];
 if(counted||nums.length<4)return;
 counted=true;
 const start=performance.now(),dur=700,live=nums.map(n=>{const g=document.createElement('span');g.className='count-ghost';g.setAttribute('aria-hidden','true');g.textContent='0';n.after(g);n.classList.add('counting');return [n,g,Number(n.dataset.count)||0,n.dataset.decimals?10:1];});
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
   label:kind==='orders'?'الطلبات المنشأة والمسلّمة يومياً':'المبالغ المحصّلة من الكباتن يومياً'});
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
