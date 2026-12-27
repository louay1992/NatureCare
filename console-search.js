// One rule for every list the browser searches itself, equal to the server's (search_* in
// supabase/migrations/20261231030000_console_search.sql): letters that people write in more than one way are one letter, digits
// may be Arabic, «#5» is the number 5 alone, and a phone is found however it is typed or stored.
// tests/support/search-cases.cjs asks both the same questions.

// Tatweel, diacritics and the marks that only set the direction.
const MARKS=/[\u0001\u0640\u064b-\u065f\u0670\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]+/g;
const LETTERS={أ:'ا',إ:'ا',آ:'ا',ٱ:'ا',ة:'ه',ى:'ي',ئ:'ي',ی:'ي',ؤ:'و',ک:'ك'};
const latin=v=>v.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
/** One form for a text: «هِبَة» and «هبه» are the same. */
export const fold=v=>latin(String(v??'').toLowerCase().replace(MARKS,'')).replace(/[أإآٱةىئیؤک]/g,c=>LETTERS[c]).replace(/\s+/g,' ').trim();
/** One form for a number: «#٥» is 5, «+963 933 000 005» is 0933000005; null when the text is not a number («12-5» is an address). */
export function searchNumber(v){
 const t=fold(v).replace(/[\u2010-\u2014\u2212]/g,'-');
 if(/^#? ?\d+$/.test(t)&&t.startsWith('#'))return t.replace(/\D/g,'');
 if(!/^[(+]*\d[\d +()./-]*$/.test(t))return null;
 const d=t.replace(/\D/g,'');
 if(/\D/.test(t)&&d.length<7)return null;
 if(/^(00)?9630*[1-9]\d{3,}$/.test(d)&&(t.includes('+')||d.startsWith('00')||/^9630?9\d{8}$/.test(d)))return '0'+d.replace(/^(00)?9630*/,'');
 return /^9\d{8}$/.test(d)?'0'+d:d;
}
const digits=v=>v.replace(/\D/g,'');
// The number a record goes by: 1250, #1250, EX-1250.
const recordNumber=v=>/^(?:[a-z]+-)*#? ?0*(\d+)$/.exec(v)?.[1];
/** A row to search in, put in its one form once: `searchable(o.order_no,o.customer_name,o.customer_phone)`. Give a number or a
    phone a place of its own, not inside a longer text. */
export const searchable=(...values)=>values.map(fold).filter(Boolean);
/** What was typed, read once, as a question for each such row; an empty search takes every row (and `all` says so). */
export function searcher(typed){
 const q=fold(typed),n=searchNumber(typed);
 if(!q)return Object.assign(()=>true,{all:true});
 if(n!==null&&q.startsWith('#')){
  const wanted=recordNumber(n);
  return row=>row.some(v=>recordNumber(v)?recordNumber(v)===wanted:v.includes(q));
 }
 if(n===null)return row=>row.join(' ').includes(q);
 // The same phone may be stored with the country code, and the start of one may be typed with it.
 const all=digits(q),parts=[n,all,...(/^9630*[1-9]\d{3,}$/.test(all)?['0'+all.replace(/^9630*/,'')]:[])];
 return row=>row.join(' ').includes(q)||row.some(v=>{const stored=searchNumber(v);return stored!==null&&parts.some(p=>stored.includes(p)||digits(v).includes(p));});
}
let last='',ask=searcher('');
/** Whether these values answer what was typed; the whole of it, in its order. */
export function matches(typed,...values){
 if(typed!==last){last=typed;ask=searcher(typed);}
 return !!ask.all||ask(searchable(...values));
}
// The one form a server knew before 20261231030000_console_search.sql: Latin digits, a phone without its signs and country code.
export const plainTyped=v=>{const t=latin(String(v??'')).trim();return searchNumber(t)??(/^[+\d() -]+$/.test(t)?t.replace(/[() -]/g,''):t);};
/** Asks the server with the text as it was typed. `ask(text)` reads, `found(answer)` says whether it brought anything: when it
    did not, a server without that migration is asked once more in the form it knows. */
export async function askAsTyped(typed,ask,found=r=>r?.total>0||r?.rows?.length>0){
 const plain=plainTyped(typed),answer=await ask(typed);
 return found(answer)||plain===String(typed??'').trim()?answer:ask(plain);
}
/** The same in a list of people: nobody goes by a number, so «#5» is not asked again as the 5 that many phones hold. */
export const askPeople=(typed,ask)=>fold(typed).startsWith('#')?ask(typed):askAsTyped(typed,ask);
