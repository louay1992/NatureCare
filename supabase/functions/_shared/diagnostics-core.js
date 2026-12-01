// Shared by the web and every role in the native apps. Only technical, allowlisted fields leave the process.
export const DIAGNOSTICS_SCHEMA = 1;
const validId = value => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value || '');
export const safeToken = (v, fallback = 'unknown') => typeof v === 'string' && /^[a-zA-Z_$][a-zA-Z0-9_.$:/-]{0,119}$/.test(v) && !/\d{7}|@|bearer|password|token=/i.test(v) ? v : fallback;
export function technicalStack(value) {
  // Deliberately omit exception messages, quoted values, URL parameters, directories and source context.
  return String(value || '').split('\n').slice(0,100).flatMap(line => {
    const m = /(?:at\s+)?([A-Za-z_$][\w.$<>-]*)?(?:\s*\()?((?:https?:\/\/[^\s()]+\/)?[\w./-]+\.(?:[cm]?js|tsx?|bundle|kt|java)):(\d{1,8}):(\d{1,8})\)?/.exec(line);
    if (!m) return [];
    const file = m[2].split('/').pop();
    return [`${safeToken(m[1], 'anonymous')} (${safeToken(file)}:${m[3]}:${m[4]})`];
  }).slice(0,40).join('\n');
}
export function normalizeDiagnostic(raw) {
  const category = ['js_unhandled','ui_render','api_failure','timeout','native_crash','native_handled','hang','server_failure'].includes(raw.category) ? raw.category : 'js_unhandled';
  const date = Date.parse(raw.occurred_at);
  return {
    schema: 1, event_id: validId(raw.event_id) ? raw.event_id : null,
    installation: validId(raw.installation) ? raw.installation : null,
    app: safeToken(raw.app), platform: safeToken(raw.platform), environment: ['production','preview','acceptance'].includes(raw.environment) ? raw.environment : 'production',
    version: /^\d+\.\d+\.\d+$/.test(raw.version || '') ? raw.version : '0.0.0', build: Number.isSafeInteger(raw.build) && raw.build >= 0 ? raw.build : 0,
    commit: /^[a-f0-9]{40}$/.test(raw.commit || '') ? raw.commit : null,
    occurred_at: Number.isFinite(date) ? new Date(date).toISOString() : new Date().toISOString(),
    category, severity: category === 'native_crash' || raw.severity === 'fatal' ? 'fatal' : 'error',
    error_type: safeToken(raw.error_type, 'Error'), error_code: /^[0-9A-Z]{5}$/.test(raw.error_code || '') ? raw.error_code : safeToken(raw.error_code, 'UNEXPECTED'),
    operation: safeToken(raw.operation), route: safeToken(raw.route),
    stack: technicalStack(raw.stack), os: safeToken(raw.os), device: safeToken(raw.device),
    correlation_id: validId(raw.correlation_id) ? raw.correlation_id : null,
    breadcrumbs: (Array.isArray(raw.breadcrumbs) ? raw.breadcrumbs : []).slice(-12).map(v => ({operation:safeToken(v.operation),route:safeToken(v.route)})),
  };
}
const uuid = () => globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {const r=Math.floor(Math.random()*16);return (c==='x'?r:(r&3)|8).toString(16);});
export function createReporter(options) {
  const storage=options.storage, key='naturecare-diagnostics-v1';
  let queue=[], installation=uuid(), actor=null, context={route:'startup',operation:'startup'}, crumbs=[], loaded=false, flight=null, stopped=false, writing=Promise.resolve(), retry, failures=0, dropped=0;
  const save=()=> { const snapshot=JSON.stringify({installation,queue,dropped}); writing=writing.catch(()=>{}).then(()=>storage.setItem(key,snapshot)).catch(()=>{});return writing; };
  const ready=(async()=>{try{const v=JSON.parse(await storage.getItem(key)||'null');if(v){installation=/^[a-f0-9-]{36}$/i.test(v.installation||'')?v.installation:installation;queue=(v.queue||[]).slice(-40).filter(x=>Date.now()-Date.parse(x.event?.occurred_at)<7*864e5).map(x=>({actor:x.actor||null,event:normalizeDiagnostic(x.event)})).filter(x=>x.event.event_id);}}catch{} loaded=true;await save();})();
  async function flush() {
    if(stopped)return;if(flight)return flight;
    flight=(async()=>{await ready;await writing;clearTimeout(retry);
      while(queue.length&&!stopped){const entry=queue[0];try{
        const result=await options.send(entry.event,entry.actor === actor ? actor : null);
        if(result===false)throw Error('delivery');
        queue=queue.filter(x=>x.event.event_id!==entry.event.event_id);failures=0;await save();
      }catch{failures++;retry=setTimeout(()=>void flush(),Math.min(60000,1000*2**Math.min(failures,6))+Math.floor(Math.random()*500));retry.unref?.();break;}}
    })().catch(()=>{}).finally(()=>{flight=null;});return flight;
  }
  function capture(error, details={}) {
    // Capture never throws back into an application's business operation.
    try{const entry={actor,event:normalizeDiagnostic({...options.info,...context,...details,event_id:uuid(),installation,error_type:error?.name||error?.error_type,error_code:error?.code||error?.error_code,stack:error?.stack||'',occurred_at:new Date().toISOString(),breadcrumbs:crumbs})};
      options.persist?.(entry.event);
      void ready.then(()=>{entry.event.installation=installation;queue.push(entry);if(queue.length>40){queue.shift();dropped++;}return save();}).then(()=>flush()).catch(()=>{});
      return entry.event.event_id;
    }catch{return null;}
  }
  const online=()=>void flush();
  options.events?.addEventListener?.('online',online);
  void ready.then(()=>flush());
  return {capture,flush,ready,
    identify(value){actor=value||null;},
    context(value){context={route:safeToken(value.route,context.route),operation:safeToken(value.operation,context.operation)};crumbs=[...crumbs,context].slice(-12);},
    stop(){stopped=true;clearTimeout(retry);options.events?.removeEventListener?.('online',online);},
    status:()=>({pending:queue.length,dropped,loaded})};
}
export function observeGlobals(reporter, target=globalThis) {
  const onError=e=>reporter.capture(e.error||{name:'ResourceError'}, {category:'js_unhandled',severity:'fatal'});
  const onRejected=e=>reporter.capture(e.reason,{category:'js_unhandled'});
  target.addEventListener?.('error',onError);target.addEventListener?.('unhandledrejection',onRejected);
  // Hermes exposes the rejection tracker used by React Native's own Promise initialization.
  target.HermesInternal?.enablePromiseRejectionTracker?.({allRejections:true,onUnhandled:(_id,error)=>reporter.capture(error,{category:'js_unhandled'}),onHandled:()=>{}});
  const utils=target.ErrorUtils, previous=utils?.getGlobalHandler?.();
  if(previous)utils.setGlobalHandler((error,fatal)=>{reporter.capture(error,{severity:fatal?'fatal':'error'});previous(error,fatal);});
  return ()=>{target.removeEventListener?.('error',onError);target.removeEventListener?.('unhandledrejection',onRejected);if(previous)utils.setGlobalHandler(previous);};
}
