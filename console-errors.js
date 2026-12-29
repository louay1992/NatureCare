// Every failure of the console in Arabic, with the original kept for diagnostics. It imports nothing, because the small pages
// (the training accounts) use it too without the console; console-feedback.js hands on all of it.
export const ARABIC=/[\u0600-\u06FF]/;
const PAGE=/^\s*<(?:!doctype|html|head|title|\?xml)/i;
// Each failure as what happened and what to do: [for a read, for a write]. A write that got no answer may have been saved,
// so it never says that it failed.
const UNKNOWN=['لم يصل جواب الخادم','لا يُعرف إن نُفّذ الإجراء. يلزم تحديث القسم والتحقق منه قبل إعادة المحاولة.'];
const WORDS={
 offline:[['لا يوجد اتصال بالإنترنت','يمكن إعادة المحاولة بعد رجوعه.'],['لا يوجد اتصال بالإنترنت','لم يُرسل الإجراء. يمكن إعادة المحاولة بعد رجوع الاتصال.']],
 lost:[['تعذّر الاتصال بالخادم','يلزم التحقق من الشبكة ثم إعادة المحاولة.'],UNKNOWN],
 late:[['تأخر جواب الخادم','يمكن إعادة المحاولة بعد قليل.'],UNKNOWN],
 unavailable:[['الخادم لا يستجيب الآن','يمكن إعادة المحاولة بعد قليل.'],UNKNOWN],
 slow:[['استغرقت القراءة وقتًا أطول من المسموح','يمكن إعادة المحاولة بعد قليل.'],['لم يُنفَّذ الإجراء','استغرق وقتًا أطول من المسموح. يمكن إعادة المحاولة بعد قليل.']],
 session:[['انتهت جلسة الدخول','يلزم تحديث الصفحة وتسجيل الدخول من جديد.']],
 permission:[['لا يملك حسابك صلاحية هذه العملية','يمكن طلبها من مالك النظام.']],
 many:[['طلبات كثيرة في وقت قصير','يلزم انتظار دقيقة ثم إعادة المحاولة.']],
 taken:[['هذه القيمة مسجّلة من قبل','يلزم تغيير الاسم أو الرمز ثم الحفظ من جديد.']],
};
const words=(kind,write)=>WORDS[kind][write?1:0]||WORDS[kind][0];
const sentence=(kind,write)=>words(kind,write).join(': ');

/** The text the server or the browser really gave, for a check that reads it (and for diagnostics), never for the screen. */
export function rawText(error){
 const original=error?.original;
 return String(original?.message??original??error?.message??(typeof error==='string'?error:'')??'');
}
/** The database has no such function yet (an older server): the caller falls back, or says so in its own words. */
export const missingFunction=error=>['PGRST202','42883'].includes(String(error?.code||''))||/could not find|schema cache/i.test(rawText(error));

function kindOf(error){
 const code=String(error?.code||''),text=rawText(error),status=Number(error?.status||error?.context?.status||0);
 if(code==='57014'||/statement timeout/i.test(text))return 'slow';
 if(code==='42501'||/permission denied|row-level security/i.test(text))return 'permission';
 if(code==='23505')return 'taken';
 if(/^PGRST30[0-3]$/.test(code)||status===401||/\bjwt\b|invalid api key|refresh token/i.test(text))return 'session';
 if(status===429||/rate limit|too many requests/i.test(text))return 'many';
 if(/^PGRST00[0-3]$/.test(code)||PAGE.test(text)||status===408||[502,503,504].includes(status)||status>=520)return 'unavailable';
 if(code==='ABORT_ERR'||/network request failed|request was aborted|timed out/i.test(text))return 'late';
 if(/failed to fetch|fetch failed|networkerror|load failed|failed to send a request/i.test(text)||error?.name==='AuthRetryableFetchError')return 'lost';
 return '';
}
// Nobody answered: the connection, the gateway, or a database that could not work at that moment.
const SILENT=['offline','lost','late','unavailable','slow','many'],SILENT_TITLES=[UNKNOWN,...SILENT.flatMap(k=>WORDS[k])].map(w=>w[0]);
/**
 * True when the server gave no answer to the question, so that nothing can be concluded from the failure. Any other failure,
 * an unknown one included, is an answer: for the account check that is a refusal.
 */
export function noAnswer(error){
 const said=String(error?.message??'');
 return SILENT.includes(kindOf(error))||/^(08|25|40|5[3-8]|XX)[0-9A-Z]{3}$/.test(String(error?.code||''))||SILENT_TITLES.some(title=>said.startsWith(title+': '));
}
/** True when a write was sent and its answer never came: it may have been done, so whoever asked reads the record again. */
export const unknownOutcome=error=>String(error?.message??'').startsWith(UNKNOWN[0]+': ');
/**
 * One sentence in Arabic for any failure. The server's own Arabic passes as it is; a known failure (connection, time
 * limit, gateway, session, permission, too many requests) is named; anything else gives the caller's `fallback`.
 * `write:true` when the failed call may have changed something.
 */
export function arabicError(error,fallback='تعذّر تنفيذ العملية. يمكن إعادة المحاولة.',{write=false}={}){
 const said=String(error?.message??(typeof error==='string'?error:'')??'').trim();
 if(ARABIC.test(said))return said;
 const kind=kindOf(error);
 return kind?sentence(kind,write):fallback;
}
/** The same as an Error to throw: `code`, `details` and `status` are kept, and `original` holds the first text given. */
export function arabicFailure(error,fallback,options){
 const out=new Error(arabicError(error,fallback,options));
 for(const key of ['code','details','hint','status'])if(error?.[key]!==undefined)out[key]=error[key];
 out.original=rawText(error);
 return out;
}

/**
 * The same for an Edge Function (`functions.invoke`): its own Arabic, a refusal that can be named (session, permission, too
 * many requests), or the caller's `fallback`. The fallback also covers «no answer»: only the section knows what to check.
 */
export async function serviceError(error,fallback){
 const body=await error?.context?.json?.().catch(()=>null),said=[body?.error,body?.message].filter(x=>typeof x==='string');
 const kind=kindOf({message:said.join(' '),status:error?.context?.status});
 return said.find(x=>ARABIC.test(x))||(['session','permission','many'].includes(kind)?sentence(kind):fallback);
}

// A database call only reads unless its name carries a verb of change. The few functions that do both say which in their
// action, or read when their settings are null or when they are asked only for a review (p_preview).
// tests/console-feedback.test.cjs compares this with the migrations. READS are lists whose name carries such a verb.
const VERB=/(?:^|_)(?:ack|action|activate|adjust|answer|approve|archive|assign|attribution|bulk|cancel|change|close|confirm|control|create|cutout|decide|decision|delete|deliver|duplicate|edit|expense|expiry|fix|import|invite|issue|link|manage|pause|pay|prepare|progress|queue|reassign|receive|reorder|restore|resume|revoke|rotate|run|save|send|set|settle|setup|share|start|stop|submit|subscribe|update)(?:_|$)|^return_/;
const CHANGES=new Set(['admin_notifications_read','admin_custody_audit_request','admin_followup_result','admin_plus_draw','admin_incentive_review','admin_offer_customer_app','admin_orders_postpone','admin_orders_status','admin_orders_undo','admin_offer_everywhere','earnings_admin_withdrawal','express_staff','invest_admin_cash_deposit',
 'invest_admin_settings','owner_request_backup','remove_push_subscription','peer_transfer_settings','peer_transfer_captain_policy']);
const READS=new Set(['admin_exchange_queue','admin_push_settings']);
const LOOKS=/_(?:page|details?|context|preview)$/,LOOKING=/^(?:list|read|view|get|context|details?|products|overview|summary|history|report|status|preview|page|open|load|search|orders|options|rows|export)$/;
export function writes(url,init={}){
 const method=String(init?.method||'GET').toUpperCase(),{pathname}=new URL(String(url?.url??url),'http://console.local');
 if(['GET','HEAD','OPTIONS'].includes(method))return false;
 if(pathname.includes('/storage/v1/'))return !/\/object\/(?:sign|list|info)\//.test(pathname);
 const name=pathname.split('/rpc/')[1];if(!name)return true;
 let body=null;try{body=JSON.parse(init.body);}catch{}
 if(typeof body?.p_action==='string'&&LOOKING.test(body.p_action)||body?.p_settings===null||body?.p_policy===null||body?.p_preview===true)return false;
 return typeof body?.p_action==='string'||CHANGES.has(name)||VERB.test(name)&&!LOOKS.test(name)&&!READS.has(name);
}

/** The failure of a request that was not sent at all, in the shape the database client reads. */
export function unsent(input,init){
 const url=String(input?.url??input),[title,advice]=words('offline',writes(url,init)),rows=url.includes('/rest/v1/'),out=new TypeError(rows?advice:title+': '+advice);
 if(rows)out.name=title;
 return out;
}
/**
 * The fetch given to the Supabase client. It changes only the words of a failed request to the database or the files; the
 * client decides as before, because the code, the status, the headers and the errors it retries on or stops at are kept.
 * Sign-in and Edge Functions pass untouched: their clients tell their failures apart by the error itself.
 */
export function arabicFetch(send,{online=()=>globalThis.navigator?.onLine!==false}={}){
 return async(input,init)=>{
  const url=String(input?.url??input),rows=url.includes('/rest/v1/'),files=url.includes('/storage/v1/');
  if(!rows&&!files)return send(input,init);
  const write=writes(url,init),away=!online();
  const failed=(error,kind=away?'offline':error?.code==='ABORT_ERR'?'late':'lost')=>{
   if(error?.name==='AbortError')return error;
   const [title,advice]=words(kind,write),out=new TypeError(rows?advice:title+': '+advice);
   // The client writes «name: message», so the name is the first half of the sentence.
   if(rows)out.name=title;
   if(error?.code)out.code=error.code;
   if(error?.stack)out.stack=error.stack;
   out.original=error;
   return out;
  };
  let answer;
  try{answer=await send(input,init);}catch(error){throw failed(error);}
  if(answer.ok){
   if(!rows||!answer.text)return answer;
   // The body can stop on its way, and a hotel's or a proxy's page can answer 200 in the server's place.
   const read=answer.text.bind(answer);
   answer.text=async()=>{let body;try{body=await read();}catch(error){throw failed(error);}if(PAGE.test(body))throw failed(new TypeError('HTML answer'),'unavailable');return body;};
   return answer;
  }
  let body;try{body=await answer.text();}catch(error){throw failed(error);}
  let said=null;try{said=JSON.parse(body);}catch{}
  const given=said&&typeof said==='object'&&!Array.isArray(said)?said:null;
  const same=()=>new Response(body||null,{status:answer.status,statusText:answer.statusText,headers:answer.headers});
  if(given?ARABIC.test(given.message||''):Array.isArray(said)||!body&&answer.status===404)return same();
  // A single word is a code of the console's own functions (TELECOM_SCOPE, intro_conflict): its section reads it.
  if(given&&/^[\w:.-]+$/.test(given.message||''))return same();
  const kind=kindOf({code:given?.code,status:answer.status,message:given?given.message:body||''})||(given?'':'unavailable');
  if(!kind)return same();
  const text=JSON.stringify({...given,message:sentence(kind,write),original:String(given?.message??body).slice(0,500),...(files&&!given?{statusCode:String(answer.status),error:'unavailable'}:{})});
  const headers=new Headers(answer.headers);headers.set('content-type','application/json');headers.delete('content-length');
  return new Response(text,{status:answer.status,statusText:answer.statusText,headers});
 };
}
