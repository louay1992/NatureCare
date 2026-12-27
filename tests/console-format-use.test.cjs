// One way of writing across the console (docs/console-names.ar.md): this test reads every console module for a formatter
// of its own, for a number glued to its noun without the counting rule, and for a noun the rule does not know.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const files=fs.readdirSync(root).filter(f=>/^console[\w-]*\.js$/.test(f)&&f!=='console-format.js');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const lineOf=(source,index)=>source.slice(0,index).split('\n').length;

// Each entry is a calculation, never a text on the screen: [file, a piece of its line, why].
const ALLOWED=[
 ['console-ambience-core.js',"const parts = new Intl.DateTimeFormat('en-GB'",'reads the hour in Damascus to place the sun and the moon; nothing of it is shown'],
 ['console-catalogue.js',"const ZONE_PARTS=new Intl.DateTimeFormat('en-US'",'reads the offset of Damascus on a given day, to turn a report day into two instants'],
];
test('no console module formats a number or a date by itself',()=>{
 const wrong=[],used=new Set();
 for(const file of files)read(file).split('\n').forEach((line,i)=>{
  if(!/\.toLocale(?:Date|Time)?String\(|\bIntl\.(?:DateTime|Number|RelativeTime|List)Format\b|\bIntl\.PluralRules\b/.test(line)||/^\s*(?:\/\/|\*)/.test(line))return;
  const allowed=ALLOWED.findIndex(([name,piece])=>name===file&&line.includes(piece));
  if(allowed<0)wrong.push(`${file}:${i+1}: ${line.trim().slice(0,120)}`);else used.add(allowed);
 });
 assert.deepEqual(wrong,[],'use console-format.js');
 assert.equal(used.size,ALLOWED.length,'an entry of the allow list is no longer needed');
});

const bare=word=>word.replace(/[\u064b-\u0650\u0652]/g,'');
async function forms(){
 const {NOUNS}=await import('../console-format.js'),known=new Map();
 for(const [noun,entry] of Object.entries(NOUNS)){
  const one=bare(noun),many=bare([].concat(entry)[0]),stem=/ة$/.test(one)?one.slice(0,-1)+'ت':one;
  for(const form of [one,one+'ا',many,many+'ا',stem+'ان',stem+'ين'])if(!known.has(form))known.set(form,noun);
 }
 return known;
}
// The expression that ends just before index: a template's ${…}, or the operand before a plus.
function before(source,index){
 const close={')':'(','}':'{',']':'['};let depth=0,i=index-1;
 for(;i>=0;i--){const c=source[i];if(close[c])depth++;else if('({['.includes(c)){if(!depth)break;depth--;if(!depth&&c==='{'&&source[i-1]==='$'&&source[index-1]==='}')return source.slice(i+1,index-1);}else if(!depth&&/[,;?:+=&|`'"\n]/.test(c))break;}
 return source.slice(i+1,index).trim();
}
const COUNT=/^(?:E\()?(?:N|number|num|count|fmt)\(|^(?:[\w$.?\[\]()]+\.)?(?:length|size|count|total|qty|units)\)*$|^(?:n|count|total|days|hours|minutes|pieces)$/;
test('a number and the noun it counts are written by counted()',async()=>{
 const known=await forms(),wrong=[];
 for(const file of files){
  const source=read(file);
  for(const m of source.matchAll(/(?:(\})(?:<\/(?:b|bdi|i|small|span|strong)>)*|\+\s*['"`](?:<\/(?:b|bdi|i|small|span|strong)>)*) (?:<\w+[^<>]*>)?([\u0621-\u0652]{2,})/g)){
   if(!known.has(bare(m[2])))continue;
   const said=before(source,m.index+(m[1]?1:0));
   if(!COUNT.test(said))continue;
   wrong.push(`${file}:${lineOf(source,m.index)}: ${said} ${m[2]}`);
  }
 }
 assert.deepEqual(wrong,[],'counted(number, noun, adjective) in console-format.js');
});

test('every noun handed to counted() or span() is one it knows',async()=>{
 const {counted}=await import('../console-format.js'),wrong=[];
 for(const file of files)for(const m of read(file).matchAll(/\b(?:counted|span)\((?:[^()'"`,]|\([^()]*(?:\([^()]*\)[^()]*)*\)|\?\?|['"][^'"]*['"]\))*?,\s*(['"])([\u0621-\u0652]+)\1/g))
  try{counted(3,m[2]);}catch(e){wrong.push(`${file}: ${m[2]}`);}
 assert.deepEqual(wrong,[]);
});

// ---- names and wording (docs/console-names.ar.md) ----
// The text of a comment is not on the screen.
const lines=file=>read(file).replace(/\/\*[\s\S]*?\*\//g,x=>x.replace(/[^\n]/g,' ')).split('\n').map(line=>line.replace(/^\s*\/\/.*|\s\/\/ .*/,''));
const screens=[...files,'console.html','owner-mfa.js'];
const word=list=>new RegExp(`(?<![\\u0621-\\u0652])(?:${list})(?![\\u0621-\\u0652])`,'u');
const found=(rule,allowed)=>{
 const wrong=[],used=new Set();
 for(const file of screens)lines(file).forEach((line,i)=>{
  const hit=rule.exec(line);if(!hit)return;
  const entry=allowed.findIndex(([name,piece])=>name===file&&line.includes(piece));
  if(entry<0)wrong.push(`${file}:${i+1}: ${line.slice(Math.max(0,hit.index-40),hit.index+50).trim()}`);else used.add(entry);
 });
 assert.equal(used.size,allowed.length,'an entry of the allow list is no longer needed');
 return wrong;
};
test('a section keeps one name: the former names live only in the search, which still finds it by them',()=>{
 assert.deepEqual(found(word('مساحة العمل|نظرة اليوم|طلبات السحب|طلبات سحب|طلب سحب|الأرصدة والسحب|قواعد السحب والحصص|مناقلات البضاعة|تحويلات العهدة|مطابقة عهدة الكباتن|مركز أخطاء التطبيقات|مركز النسخ|كابتن الشحن'),[
  ['console-daily-search.js','مساحة العمل','the other names people type for the home page'],
  ['console-daily-search.js','مناقلات البضاعة','the former name of the transfers between captains'],
  ['console-daily-search.js','طلبات السحب','the former names of the cash requests'],
 ]),[]);
});
test('a message is written in neutral words, with its shadda and its tanwin',()=>{
 assert.deepEqual(found(word('[وف]?(?:تعذر|تعذرت)'),[]),[],'«تعذّر»');
 assert.deepEqual(found(/اً/,[
  ['console-ambience-core.js','معاً نكبر','the marketer app shows the same text (tests/ambience-texts.test.cjs)'],
  ['console-ambience-core.js','شكراً لأنكِ معنا','the marketer app shows the same text (tests/ambience-texts.test.cjs)'],
  ['console-catalogue.js','وصل حديثاً','compared with a message of the server'],
  ['console-catalogue.js','اختر منتجاً','compared with a message of the server'],
 ]),[],'the tanwin stands before the alif: «طلبًا»');
 assert.deepEqual(found(/٪/,[]),[],'a percentage is written with %');
 assert.deepEqual(found(word('أعد|أعيدي|حاول|حاولي|جرّبي|اختاري|أدخل|أدخلي|اكتب|اكتبي|راجع|حدّثي|احفظ|احفظي|اضغط|ابحث|ابحثي|أضيفي|حدّد|استخدم|انتظر|شو|بدك|تانية|هيك|كمان'),[
  ['console-ad-partner-calculator.js','أدخل مرجع فاتورة Meta','the start of a message of the server, which names the field to mark'],
  ['console-club-views.js','اختاري هديتكِ','the name of the prize as the marketer app shows it'],
  ['console-monthly-activity-views.js','اختاري مساركِ','the preview of the marketer app'],
  ['console-express-settings.js','راجع صور المنتجات والكميات','a sample of the message that the server sends to the customer'],
 ]),[],'verbal nouns: «إعادة المحاولة»، «يلزم اختيار المحافظة»');
});
test('every section of the menu has its name in the glossary',async()=>{
 const {ROUTES}=await import('../console-model.js'),doc=fs.readFileSync(path.join(root,'docs/console-names.ar.md'),'utf8');
 const named=new Map([...doc.matchAll(/^\| `([\w-]+)` \| ([^|]+) \|/gm)].map(m=>[m[1],m[2].trim()]));
 assert.deepEqual(ROUTES.map(r=>[r[0],named.get(r[0])]),ROUTES.map(r=>[r[0],r[1]]));
});
test('a margin of a few pieces is a dash that says why, wherever the products are listed',async()=>{
 const source=read('console-profitability.js');
 assert.match(source,/const MARGIN_PIECES=10;/);
 assert.doesNotMatch(source.replace(/const margin=.*\n/,''),/percent\([^)]*margin/,'every margin of the page goes through margin()');
});
