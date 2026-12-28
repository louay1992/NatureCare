/* How the console writes amounts, dates, times and counts: the only file that formats them (tests/console-format.test.cjs
   reads the others for a formatter of their own). Arabic as it is written in Syria, Latin digits, Damascus days, a clock
   of 24 hours, the day before the month. Imports nothing, so that every part of the console can use it. */
const LOCALE='ar-SY-u-nu-latn',ZONE='Asia/Damascus',NONE='—';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kept=new Map();
const once=(key,make)=>{let f=kept.get(key);if(!f)kept.set(key,f=make());return f;};

// ---- numbers ----
const numeric=v=>Number.isFinite(Number(v))?Number(v):0;
// The minus of a number is drawn before it wherever it stands: Arabic text would move it to the other side.
const signed=(negative,text)=>negative?`\u2066-${text}\u2069`:text;
const digits=(v,min,max)=>once(`n${min}.${max}`,()=>new Intl.NumberFormat('en-US',{minimumFractionDigits:min,maximumFractionDigits:max})).format(Math.abs(v));
export const number=(v,{min=0,max=Math.max(min,2)}={})=>{const n=numeric(v),text=digits(n,min,max);return signed(n<0&&/[1-9]/.test(text),text);};
// Text for a sentence, a title or a message. In a cell or a card use amount(): it stays in one piece and in its order.
export const money=(v,currency='ل.س')=>`${number(v)} ${currency}`;
// A movement: its plus is written too, on the same side as a minus. «+3», «-3», «+20%», «+5,000 ل.س»; zero has no sign.
export const change=(v,unit='')=>{
 const n=numeric(v),text=number(Math.abs(n)),sign=text==='0'?'':n<0?'-':'+',figure=text+(unit==='%'?unit:'');
 return (sign?`\u2066${sign}${figure}\u2069`:figure)+(unit&&unit!=='%'?' '+unit:'');
};
// kind and tone name its class and data-tone: amount(v,c,{kind:'money-result',tone:resultTone(v)}).
export const amount=(v,currency='ل.س',{kind='',tone}={})=>v==null||v===''?NONE:`<bdi class="nc-amount${kind&&' '+kind}"${tone==null?'':` data-tone="${tone}"`} dir="rtl">${E(money(v,currency))}</bdi>`;
// The figure of a card: a long one shrinks to the card (console.css, .nc-fit) instead of leaving its currency on a second
// line. It takes HTML, as amount() gives it, or an escaped text.
/** The number of a record as «#1041»: its own left-to-right run, so the sign never changes sides in an Arabic sentence. */
export const numberTag=no=>`\u2066#${no}\u2069`;
export const fitted=html=>`<strong class="nc-fit" style="--len:${String(html).replace(/<[^>]*>|[\u2066-\u2069]/g,'').length}">${/^</.test(html)?html:`<span>${html}</span>`}</strong>`;
// A decimal kept as text because it may be longer than a JavaScript number holds: grouped, nothing rounded.
export const exact=text=>{
 const [whole,part='']=String(text).replace(/^-/,'').split('.'),rest=/[1-9]/.test(part)?'.'+part:'';
 return signed(String(text).startsWith('-')&&/[1-9]/.test(whole+rest),whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+rest);
};
export const percent=(v,{max=1}={})=>{
 if(v==null||v===''||!Number.isFinite(Number(v)))return NONE;
 const text=digits(Number(v),0,max);return signed(Number(v)<0&&/[1-9]/.test(text),text+'%');
};
// A percentage of a very small base says nothing («-2,940.8%» of five pieces): a dash, with the reason in its title. HTML.
export const share=(v,{base,least,why,max=1})=>v==null||v===''?NONE:Math.abs(numeric(base))<least?`<span class="nc-no-share" title="${E(why)}" aria-label="${E('بلا نسبة: '+why)}">${NONE}</span>`:percent(v,{max});

// ---- dates ----
// '2026-12-27' is that day itself: noon keeps it so in every time zone.
const at=v=>{
 if(v==null||v==='')return null;
 const d=typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?new Date(v+'T12:00:00Z'):new Date(v);
 return Number.isFinite(d.getTime())?d:null;
};
const said=(name,options)=>v=>{const d=at(v);return d?once(name,()=>new Intl.DateTimeFormat(LOCALE,{timeZone:ZONE,...options})).format(d):NONE;};
const joined=(one,two)=>v=>at(v)?`${one(v)}، ${two(v)}`:NONE;
export const shortDate=said('short',{day:'numeric',month:'long'});                          // 27 كانون الأول
export const longDate=said('long',{day:'numeric',month:'long',year:'numeric'});             // 27 كانون الأول 2026
export const clock=said('clock',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});         // 13:39
export const clockSeconds=said('seconds',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export const weekDay=said('weekday',{weekday:'long'});                                      // الأحد
export const monthName=said('month',{month:'long',year:'numeric'});                         // كانون الأول 2026
export const dateTime=joined(shortDate,clock);                                              // 27 كانون الأول، 13:39
export const longDateTime=joined(longDate,clock);                                           // 27 كانون الأول 2026، 13:39
export const weekDate=joined(weekDay,shortDate);                                            // الأحد، 27 كانون الأول
// For keys, date fields and the names of files: '2026-12-27' in Damascus.
const DAY=()=>once('day',()=>new Intl.DateTimeFormat('en-CA',{timeZone:ZONE,year:'numeric',month:'2-digit',day:'2-digit'}));
export const dayKey=(v=new Date())=>{const d=at(v);return d?DAY().format(d):'';};
// For the cells of an exported sheet, which sort and filter as text: '2026-12-27 13:39:07'.
export const sheetStamp=v=>{const d=at(v);return d?`${dayKey(d)} ${clockSeconds(d)}`:'';};
// For a datetime-local field: '2026-12-27T13:39' in Damascus.
export const fieldStamp=v=>{const d=at(v);return d?`${dayKey(d)}T${clock(d)}`:'';};
// The browser's own clock, only beside a datetime-local field that is typed in it.
export const localStamp=v=>{const d=at(v);if(!d)return '';const p=Object.fromEntries(once('local',()=>new Intl.DateTimeFormat(LOCALE,{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})).formatToParts(d).map(x=>[x.type,x.value]));return `${p.weekday}، ${p.day} ${p.month}، ${p.hour}:${p.minute}`;};
export const dayRange=(from,to)=>{
 const a=dayKey(from),b=dayKey(to);if(!a||!b)return longDate(a||b);
 if(a===b)return longDate(b);
 return `${a.slice(0,7)===b.slice(0,7)?String(Number(a.slice(8))):a.slice(0,4)===b.slice(0,4)?shortDate(a):longDate(a)} – ${longDate(b)}`;
};

// A day as people say it: «أمس», «اليوم», «الغد», the weekday within a week, then the date. It goes stale at midnight: write it
// again with time, and never in a file.
export const dayWord=(v,now=Date.now())=>{
 const day=dayKey(v),gap=Math.round((Date.parse(day)-Date.parse(dayKey(now)))/864e5);
 return !day?NONE:gap===0?'اليوم':gap===1?'الغد':gap===-1?'أمس':Math.abs(gap)<7?weekDay(v):shortDate(v);
};
// An hour as people say it: «2», «2:30», «9 مساءً». From eight in the morning to eight in the evening the figure is enough.
const hourOf=(v,evening=20)=>{const [h,m]=clock(v).split(':').map(Number);return {h,said:(h%12||12)+(m?':'+String(m).padStart(2,'0'):''),part:h<5?'ليلًا':h<8?'صباحًا':h<evening?'':'مساءً'};};
const spoken=({said,part})=>said+(part&&' '+part);
/** alone: a moment with no other hour beside it to read it by, so its evening is said from six. */
export const hourWord=(v,{alone=false}={})=>'الساعة '+spoken(hourOf(v,alone?18:20));
export const hours=(from,to)=>{
 const a=hourOf(from),b=hourOf(to);
 if(spoken(a)===spoken(b))return 'الساعة '+spoken(a);
 // One word for both ends when they share it; «من 9 صباحًا إلى 9 مساءً» needs its two.
 if(a.part===b.part)a.part='';else if(!a.part&&a.h<12&&b.part==='مساءً')a.part='صباحًا';
 return `من ${spoken(a)} إلى ${spoken(b)}`;
};

// ---- counts ----
// The singular names the noun; then its plural, its gender (a final «ة» is feminine by itself) and «people» for persons,
// whose plural takes a plural adjective. Add a noun here when the console starts to count it.
export const NOUNS={
 'طلب':'طلبات','قسم':'أقسام','منتج':'منتجات','نقص':'نواقص','بيان':'بيانات','سجل':'سجلات','فلتر':'فلاتر','توكن':'توكنات','تحميل':'تحميلات','بحث':'أبحاث','فريق':'فرق','حساب':'حسابات','بند':'بنود','يوم':'أيام','شهر':'أشهر','أسبوع':'أسابيع','اعتراض':'اعتراضات','استعلام':'استعلامات',
 'مستودع':'مستودعات','عرض':'عروض','رصيد':'أرصدة','قيد':'قيود','ملف':'ملفات','مرفق':'مرفقات','ظرف':'ظروف','إيصال':'إيصالات','حرف':'أحرف','تصنيف':'تصنيفات','حقل':'حقول',
 'خيار':'خيارات','إجراء':'إجراءات','مرتجع':'مرتجعات','تصعيد':'تصعيدات','اقتراح':'اقتراحات','استدعاء':'استدعاءات','سؤال':'أسئلة','سبب':'أسباب','صف':'صفوف','سطر':'أسطر',
 'مصروف':'مصاريف','تسليم':'تسليمات','رابط':'روابط','حافز':'حوافز','كشف':'كشوف','عطل':'أعطال','تنبيه':'تنبيهات','إشعار':'إشعارات','اكتتاب':'اكتتابات','طرد':'طرود','صنف':'أصناف','رمز':'رموز',
 'عمل':'أعمال','هدف':'أهداف','نشاط':'أنشطة','مستوى':'مستويات','جهاز':'أجهزة','إصدار':'إصدارات','سعر':'أسعار','كود':'أكواد','شريك':'شركاء','اختبار':'اختبارات','نموذج':'نماذج','فرق':'فروق',
 'تطبيق':'تطبيقات','تعديل':'تعديلات','موعد':'مواعيد','مشهد':'مشاهد','تحدٍّ':'تحديات','مبلغ':'مبالغ','قرار':'قرارات','إيداع':'إيداعات','حجز':'حجوزات','تحويل':'تحويلات','باب':'أبواب','رقم':'أرقام','رد':'ردود',
 'قطعة':'قطع','ساعة':'ساعات','دقيقة':'دقائق','ثانية':'ثوانٍ','سنة':'سنوات','نقطة':'نقاط','حركة':'حركات','عملية':'عمليات','صفحة':'صفحات','نتيجة':'نتائج','منطقة':'مناطق','محافظة':'محافظات',
 'محفظة':'محافظ','مناقلة':'مناقلات','فاتورة':'فواتير','دفعة':'دفعات','جولة':'جولات','حملة':'حملات','هدية':'هدايا','جائزة':'جوائز','قسيمة':'قسائم','دورة':'دورات','حصة':'حصص','علبة':'علب',
 'مجموعة':'مجموعات','صورة':'صور','بطاقة':'بطاقات','وحدة':'وحدات','حالة':'حالات','مرة':'مرات','درجة':'درجات','عضوية':'عضويات','متابعة':'متابعات','زيارة':'زيارات','ملاحظة':'ملاحظات','رسالة':'رسائل',
 'مشاركة':'مشاركات','مهمة':'مهمات','شريحة':'شرائح','نسخة':'نسخ','خطوة':'خطوات','خانة':'خانات','شركة':'شركات','مسودة':'مسودات','باقة':'باقات','سلة':'سلال','مكافأة':'مكافآت','محاولة':'محاولات',
 'كتلة':'كتل','عبوة':'عبوات','قراءة':'قراءات','ورقة':'أوراق','إشارة':'إشارات','طبقة':'طبقات','قاعدة':'قواعد','صلاحية':'صلاحيات','خدمة':'خدمات','خسارة':'خسائر','عهدة':'عهد',
 'كابتن':['كباتن','people'],'ممثل':['ممثلين','people'],'مستخدم':['مستخدمين','people'],'زبون':['زبائن','people'],'موظف':['موظفين','people'],'مسؤول':['مسؤولين','people'],
 'مسوّقة':['مسوّقات','people'],'مشرفة':['مشرفات','people'],'مديرة':['مديرات','people'],'نائبة':['نائبات','people'],'مستثمرة':['مستثمرات','people'],'زبونة':['زبونات','people'],'عضوة':['عضوات','people'],
};
// Adjectives whose forms do not follow the rule.
const ADJECTIVES={
 'آخر':{fem:'أخرى',many:'آخر',dual:['آخران','آخرين'],femDual:['أخريان','أخريين'],men:['آخرون','آخرين'],women:'أخريات'},
 'باقٍ':{fem:'باقية',many:'باقيًا',dual:['باقيان','باقيين'],men:['باقون','باقين'],women:'باقيات'},
 'جارٍ':{fem:'جارية',many:'جاريًا',dual:['جاريان','جاريين'],men:['جارون','جارين'],women:'جاريات'},
 'جديد':{men:['جدد','جدد']},
};
const pair=word=>word.endsWith('ة')?[word.slice(0,-1)+'تان',word.slice(0,-1)+'تين']:[word+'ان',word+'ين'];
const accusative=word=>/ة$/.test(word)?word:/اء$/.test(word)?word+'ً':/[ىا]$/.test(word)?word:word+'ًا';
function described(adjective,{fem,people},form,after){
 return adjective.split(' ').filter(Boolean).map(word=>{
  const own=ADJECTIVES[word]||{},female=own.fem||word+'ة',which=after?1:0;
  if(form==='dual')return (fem?own.femDual||pair(female):own.dual||pair(word))[which];
  if(form==='few')return !people?female:fem?own.women||word+'ات':(own.men||[word+'ون',word+'ين'])[1]; // three to ten put the noun in the genitive
  if(fem)return female;
  return form==='many'?own.many||accusative(word):word;
 }).join(' ');
}
/**
 * «طلب واحد», «طلبان», «3 طلبات», «11 طلبًا», «100 طلب», «لا طلبات»: the noun as its number asks, and the adjective after it.
 * of: the second word of a pair («طلب سحب») · after: it follows a preposition or a verb («من طلبين») · bare: one without
 * «واحد» («منذ يوم») · mark: wraps the number, or the whole of one and two, in HTML. The words are the console's own: no user text.
 */
export function counted(value,noun,adjective='',{of='',after=false,bare=false,mark=x=>x}={}){
 if(!Object.hasOwn(NOUNS,noun))throw new Error('counted: add «'+noun+'» to NOUNS in console-format.js');
 if(value==null||value===''||!Number.isFinite(Number(value)))return NONE;
 const n=Number(value),entry=[].concat(NOUNS[noun]),plural=entry[0],kind={fem:/ة$/.test(noun),people:entry[1]==='people'},pairOf=of?' '+of:'';
 const words=(head,form)=>[head+pairOf,adjective&&described(adjective,kind,form,after)].filter(Boolean).join(' ');
 if(n===0&&!after)return mark('لا '+words(plural,'few'));
 if(n===1)return mark(words(noun,'one')+(bare?'':kind.fem?' واحدة':' واحد'));
 if(n===2)return mark(words(pair(noun)[after?1:0].replace(/ن$/,of?'':'ن'),'dual'));
 const rest=Math.abs(n)%100,figure=mark(number(n))+' ';
 if(!Number.isInteger(n))return figure+words(noun,'one');
 return figure+(rest>=3&&rest<=10?words(plural,'few'):rest>=11?words(of?noun:accusative(noun),'many'):words(noun,'one'));
}
// A length of time in a sentence: «خلال 3 أيام», «ساعتين», «يوم».
export const span=(n,unit)=>counted(n,unit,'',{after:true,bare:true});
// «منذ 3 ساعات», «بعد يومين»; the date itself once it is more than thirty days away. '' without a date.
export function ago(v,now=Date.now()){
 const d=at(v);if(!d)return '';
 const gap=now-d.getTime(),minutes=Math.floor(Math.abs(gap)/6e4),word=gap>=0?'منذ ':'بعد ';
 if(minutes<1)return 'الآن';
 if(minutes<60)return word+span(minutes,'دقيقة');
 if(minutes<1440)return word+span(Math.floor(minutes/60),'ساعة');
 const days=Math.floor(minutes/1440);
 return days<=30?word+span(days,'يوم'):'في '+longDate(d);
}
