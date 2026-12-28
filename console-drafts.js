// What someone left half written on this device, and when it goes. The forms themselves come with their section
// (console-parts.js); this comes with the first visit, because a session that ends must erase it whether or not one was opened.

// ---- A new order: the empty one, and the one kept until it is created ----
export const newLine=()=>({product:'',qty:'1',profit:'0'});
export const newOrderDraft=(request=globalThis.crypto?.randomUUID?.()||'')=>({
  mode:'direct',member:'',province:'',area:'',name:'',phone:'',address:'',note:'',
  lines:[newLine()],gift:'',quote:null,quoted:'',request,error:'',
  // What is known of the number (admin_customer_by_phone), and what it filled: {phone, field: value}.
  known:null,filled:{}
});
// One draft, and only for the account that wrote it, because it holds a customer's name, phone and address. It goes when
// the order is created or left on purpose, at sign-out, when another account signs in, and by itself after half a day.
const DRAFT_KEY='naturecare-new-order',DRAFT_LIFE=12*60*60*1000;
const KEPT=['mode','member','province','area','name','phone','address','note','gift','lines','request','filled'];
const written=d=>['member','province','name','phone','address','note'].some(k=>String(d[k]??'').trim())||d.lines.length>1||Boolean(d.lines[0]?.product);
export function orderDrafts({store=()=>localStorage,now=Date.now}={}){
  const forget=()=>{try{store().removeItem(DRAFT_KEY);}catch{/* nothing is kept here */}};
  // What is on the device, or null: a damaged draft or one past its age is erased on the way.
  const read=()=>{
    try{
      const raw=store().getItem(DRAFT_KEY);if(!raw)return null;
      const x=JSON.parse(raw),age=now()-Number(x?.at);
      if(x?.user&&age>=0&&age<DRAFT_LIFE&&Array.isArray(x.draft?.lines)&&x.draft.lines.length)return x;
    }catch{/* erased below */}
    forget();return null;
  };
  return {
    keep(user,draft){
      if(!user)return;
      if(!written(draft))return forget();
      try{store().setItem(DRAFT_KEY,JSON.stringify({user,at:now(),draft:{...Object.fromEntries(KEPT.map(k=>[k,draft[k]])),sent:draft.sent===true}}));}catch{/* kept in memory only */}
    },
    /** What this account left, ready for the form. Its price is asked again; one that was sent without a reply keeps its request id, so the server never makes it twice. */
    of(user){
      const x=read();if(!x)return null;
      if(x.user!==user){forget();return null;}
      // A line without a product is not drawn (lineRow): kept, it would move the numbers of those that are.
      const fresh=newOrderDraft(),lines=x.draft.lines.filter(l=>l?.product);
      return {...fresh,...x.draft,lines:lines.length?lines:fresh.lines,request:x.draft.sent?x.draft.request:fresh.request,kept:x.at};
    },
    sweep(){read();},
    forget
  };
}

// ---- Returns ----
/**
 * The words of half-written returns (console-order-returns.js, console-personal-returns.js) leave the tab with the session of whoever wrote
 * them (`actor` keeps his own). A packet that was sent stays: its request id is what a lost reply is checked with.
 */
export function forgetTypedReturns(actor=''){
 try{for(const key of Object.keys(sessionStorage)){const own=/^naturecare-(?:order|personal)-return:([^:]*):.*:typed$/.exec(key);if(own&&own[1]!==actor)sessionStorage.removeItem(key);}}
 catch{/* nothing is stored here */}
}
