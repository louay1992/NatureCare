// One table of questions for the two homes of the console's search rule: the server (search_* in
// supabase/migrations/20261231030000_console_search.sql, asked by console-search.test.cjs) and the browser
// (console-search.js, asked by console-list-search.test.cjs). A new case goes here, so that both answer it.
module.exports={
 // [text, its one form; null when nothing is left]
 FORMS:[['  أإآٱ ةىؤئ  مُؤَسَّـسَة ','اااا هيوي موسسه'],['NC-INV-٥۶','nc-inv-56'],['ک ی','ك ي'],['a\u00a0b','a b'],[' \u200f ',null],[null,null]],
 // [typed, its number; null when it is a text]
 NUMBERS:[...['0933000005','+963933000005','00963 933 000 005','963933000005','0933-000-005','٠٩٣٣.٠٠٠.٠٠٥','۰۹۳۳۰۰۰۰۰۵','933000005','(+963) 0933/000/005','0933–000–005','+963 0933 000 005'].map(typed=>[typed,'0933000005']),
  ['#5','5'],['#٥','5'],['# ٥','5'],['٥','5'],['1250','1250'],['\u200f1250','1250'],['0933-000','0933000'],['+963 933',null],['12-5',null],['NC-5',null],['سارة 5',null],['',null],['#',null],['1.5',null],[null,null]],
 // [typed, a stored text, whether it is found]
 TEXTS:[['هبه قاسم','هبة قاسم',true],['هِبَة','هبة قاسم',true],['قاسم','هبة قاسم',true],['موسسه الزهرا','مؤسسة الزهراء',true],['مؤسّسة','مؤسسة الزهراء',true],['سلمي','سـلـمى الحلبي',true],
  ['ليلي','ليلى',true],['فاطمه','فَاطِمَة',true],['الاء مومنه','آلاء مؤمنة',true],['ربي عيسي','رُبى عيسى',true],['الثوره 12','دمشق، شارع الثورة ١٢',true],['50 مل','زيت الأرغان ٥٠ مل',true],
  ['BASMA','Basma',true],['mazza  12-5','Mazza 12-5',true],['50%','خصم 50%',true],['a.b','x a.b',true],
  ['قاسمي','هبة قاسم',false],['قاسم هبة','هبة قاسم',false],['a.b','aXb',false],...['.*','[ا-ي]','^','$','\\w','(?i)ه','***=ه'].map(typed=>[typed,'هبة قاسم',false])],
 // [typed, a stored phone, whether it is found]
 PHONES:[...['0933000005','+963 933 000 005','00963933000005','963933000005','٠٩٣٣٠٠٠٠٠٥','0933-000-005','933000005','0933','0933-000','000005'].map(typed=>[typed,'0933000005',true]),
  ['0933000125','+963933000125',true],['+963 933 000 125','+963933000125',true],['963933','+963933000125',true],['+963 9330','0933000005',true],['0933000199','0933000005',false],['#0933','0933000005',false],['#5','0933000005',false]],
};
