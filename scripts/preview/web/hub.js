/* The page around the three apps: one database in a worker, one frame for each role, and the trial's tools. */
{
const $=id=>document.getElementById(id),stage=document.querySelector('.stage'),dialog=document.querySelector('dialog');
const ROLES=[
 {app:'marketer',name:'المسوّقة',steps:['افتح «المنتجات» ثم «ساعدني»، اختر خطة ثم «تطبيق الأسعار»، وجرّب «تراجع».','عدّل نسبة شريحة واحفظها قالباً، ثم افتح «قوالبي».','من «حسابي» افتح «متجري» ضمن «متجري و زبائني» ثم «تحرير المتجر»: عروضي، مجموعاتي، روتيناتي، الهوية.','غيّر عرضاً أو مجموعة ثم «مراجعة ونشر»، وانتقل إلى الزبون.','في «قوالبي» فعّل «استخدمي هذا القالب للمنتجات الجديدة»، ثم انشر منتجين من الزر أدناه وأعد فتح «قوالبي».']},
 {app:'supervisor',name:'المشرفة',steps:['من بطاقة «فريقي» اختر فريقاً، فيظهر اسمه في العنوان.','افتح إدارة الفريق ثم التسعير، واختر «ساعدني».','اكتب نسبة أعلى من المسموح لترى الحد، ثم طبّق خطة وتراجع عنها.','ارجع إلى «المنتجات» لترى أن أسعار زبائنها الشخصيين لم تتغيّر.']},
 {app:'customer',name:'الزبون',steps:['أضف منتجين إلى السلة واتركها مفتوحة.','انتقل إلى المسوّقة وطبّق خطة أخرى أو أوقف عرضاً.','ارجع إلى الزبون واضغط «إعادة فتح هذا التطبيق»: السلة تشرح ما تغيّر قبل إكمال الطلب.']},
];
let role=ROLES[0],ready=false,world,worker,acts=0;const waiting=new Map(),frames=new Map();
const bar=document.querySelector('.bar i');

const frameOf=app=>{
 if(frames.has(app))return frames.get(app);
 const box=document.createElement('section'),title=document.createElement('h2'),frame=document.createElement('iframe');
 box.className='phone';box.dataset.app=app;title.textContent=ROLES.find(r=>r.app===app).name;frame.title=title.textContent;frame.src=app+'.html';
 box.append(title,frame);stage.append(box);frames.set(app,box);return box;
};
const desk=matchMedia('(min-width:1080px)');
function show(app){
 role=ROLES.find(r=>r.app===app);
 for(const b of document.querySelectorAll('.roles button'))b.setAttribute('aria-pressed',b.dataset.app===app);
 $('stepsTitle').textContent='ماذا تجرّب مع '+role.name;$('steps').replaceChildren(...role.steps.map(t=>Object.assign(document.createElement('li'),{textContent:t})));
 if(!ready)return;
 frameOf(app);if(desk.matches)frameOf('customer');
 for(const [name,box] of frames)box.classList.toggle('on',name===app);
}
document.querySelector('.roles').append(...ROLES.map(r=>{const b=document.createElement('button');b.textContent=r.name;b.dataset.app=r.app;b.onclick=()=>show(r.app);return b;}));
desk.addEventListener('change',()=>show(role.app));

const act=(name,body)=>new Promise(done=>{const id=++acts;waiting.set(id,done);worker.postMessage({kind:'act',id,name,body});});
addEventListener('message',({data,ports,source})=>{
 if(data?.preview!=='line'||![...frames.values()].some(b=>b.querySelector('iframe').contentWindow===source))return;
 worker.postMessage({kind:'line'},[ports[0]]);
});
worker=new Worker('worker.js',{type:'module'});
const failed=text=>{$('state').textContent='تعذّر تشغيل المعاينة على هذا المتصفح. حدّثه أو افتحها من جهاز آخر. ('+text+')';};
worker.onerror=e=>failed(e.message||'worker');
worker.onmessage=({data})=>{
 if(data.kind==='progress')bar.style.transform=`scaleX(${data.share*.9})`;
 if(data.kind==='starting')$('state').textContent='تبدأ قاعدة البيانات التجريبية…';
 if(data.kind==='failed')failed(data.message);
 if(data.kind==='ready'){bar.style.transform='scaleX(1)';ready=true;show(role.app);setTimeout(()=>{$('cover').classList.add('off');setTimeout(()=>$('cover').remove(),320);},900);}
 if(data.kind==='acted'){waiting.get(data.id)?.(data);waiting.delete(data.id);}
};

$('help').onclick=()=>dialog.showModal();
dialog.onclick=e=>{if(e.target===dialog||e.target.closest('[data-close]'))dialog.close();};
$('wide').onclick=()=>{const on=document.body.classList.toggle('wide');$('wide').setAttribute('aria-pressed',on);$('wide').textContent=on?'عرض الهاتفين':'عرض الكمبيوتر';};
const reopen=app=>{const f=frames.get(app)?.querySelector('iframe');if(f)f.src=app+'.html?'+Date.now();};
$('again').onclick=()=>{reopen(role.app);dialog.close();};
$('reset').onclick=()=>location.reload();
$('fresh').onclick=async()=>{
 const button=$('fresh');button.disabled=true;$('told').textContent='';
 const names=['زيت اللوز الحلو','عطر العنبر'];
 await act('new-product',{price:2000,name:names[0]});await act('new-product',{price:12000,name:names[1]});
 const r=await act('run-job');button.disabled=false;
 $('told').textContent=r.status!==200?'تعذّر النشر. أعد المحاولة.':r.result.done?`نُشر «${names[0]}» و«${names[1]}»، وسعّرت المهمة ${r.result.done===1?'منتجاً واحداً':r.result.done+' منتجات'}. أعد فتح تطبيق المسوّقة لترى النتيجة في «قوالبي».`:'نُشر المنتجان. لا قالب مفعّل للجديد عند المسوّقة، فلم يُسعّر شيء.';
};
show('marketer');
}
