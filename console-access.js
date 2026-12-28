// What the console does while the server cannot be asked about the account. Nothing on the screen is touched, and nothing is
// sent on grants that may be gone: every other request waits for a fresh check. The check is asked again by itself, on the
// connection's return and when someone acts. A refusal is not handled here: console-app.js closes the console at once.
import {unsent} from './console-errors.js';
const PAUSES=[3000,6000,12000,24000,48000,60000];
// The check itself and the session. The advertising workspace is part of it for its own staff, and decides by itself whom it answers.
const ITS_OWN=/\/auth\/v1\/|\/rest\/v1\/rpc\/(subscription_access|my_access|ads_partner_access|telecom_access|ads_admin_workspace)(\?|$)/;

/**
 * recheck() → true when the account was checked and may go on. It reports what it found with heard() (the server answered) or
 * lost() (no answer). changed(known, back) follows each change of state; `back` when the server answered again.
 */
export function createAccessWatch({recheck,changed=()=>{},timers={set:(run,ms)=>setTimeout(run,ms),clear:id=>clearTimeout(id)}}){
 let known=true,tries=0,next=null,asking=null;
 const stop=()=>{if(next!==null)timers.clear(next);next=null;};
 function heard(back=true){stop();tries=0;if(known)return;known=true;changed(true,back);}
 function lost(){
  if(next===null)next=timers.set(()=>{next=null;void again();},PAUSES[Math.min(tries++,PAUSES.length-1)]);
  if(!known)return;known=false;changed(false);
 }
 /** One check at a time: whoever asks while it runs gets its answer. */
 function again(){return asking??=Promise.resolve().then(recheck).catch(()=>false).finally(()=>{asking=null;});}
 return {
  heard:()=>heard(),lost,again,
  /** The connection is back: ask now, and once more if a check that began before it is only now failing. */
  async back(){tries=0;const before=asking;if(!await again()&&before&&!known)await again();},
  /** Signed out or closed: nothing waits any more. */
  reset(){heard(false);},
  /** Around the console's fetch, outside its translation of failures. */
  gate:send=>async(input,init)=>{
   const url=String(input?.url??input);
   if(ITS_OWN.test(url))return send(input,init);
   // An optional sample cannot trigger another access check. Drop it while access is unknown.
   if(/\/rest\/v1\/rpc\/record_app_timings(\?|$)/.test(url)){
    if(!known)throw unsent(input,init);
    return send(input,init);
   }
   if(!known&&!await again())throw unsent(input,init);
   try{return await send(input,init);}
   catch(error){if(error?.name!=='AbortError')void again();throw error;}
  },
 };
}
