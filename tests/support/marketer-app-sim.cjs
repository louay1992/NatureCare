/* The marketer app without its screens, on a virtual clock, for the catalogue sync tests.

   What runs is the app's own code: the sync driver and merge (catalogueSync/sync.ts, merge.ts), the workspace requests
   and the wait retries' chain (workspaceLoad.ts), the reads, the resume gate, the boundary timer and the kept copy's
   rules (workspaceSync.ts), the connection events (connectionState.ts) and the shared cycle (syncScheduler.ts) are
   imported; the wiring between them is React code that cannot be imported here, so its own text is taken from App.tsx
   (loadWorkspace, reload, the boundary and wait effects, the return to the app) and Shell.tsx (syncWorkspace to
   syncLight, check, the cycle with the connection events) and run with the state, the phone and the server given to it.
   A renamed or moved piece fails here by name rather than being tested in an old copy.

   The phone: `clock` is virtual (nothing sleeps for real); timers stop while the app is in the background and fire on
   the return, as Android does; a request takes LATENCY each way, reaches the server or not, and fails when the
   connection drops while it is out (its answer is lost, although the server gave it), when the app was away longer than
   SOCKET_LIFE, or after the app's 15 s; `net.travel(way, value)` may give another time ('out': the request; 'in': the
   answer `value`), a weak network's or a late answer's; `vault` is the phone's storage and survives `kill()`, and
   `storage` may take its place (the paged copy); `signIn(user)` is Auth's event for another account. The server's own
   clock is PostgreSQL's and does not jump with the phone's. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {stripTypeScriptTypes}=require('node:module');
const {referenceScope}=require('../../apps/marketer/src/live/referenceReads.ts');
const merge=require('../../apps/marketer/src/live/catalogueSync/merge.ts');
const drv=require('../../apps/marketer/src/live/catalogueSync/sync.ts');
const load=require('../../apps/marketer/src/live/workspaceLoad.ts');
const sync=require('../../apps/marketer/src/live/workspaceSync.ts');
const {createConnectionWatch,readingOnline}=require('../../apps/marketer/src/live/connectionState.ts');
const {keepsSnapshot}=require('../../apps/marketer/src/live/authStatus.ts');
const {supervisorWorkspace}=require('../../apps/marketer/src/live/web/salesAccess.ts');
const {activeSupervisor,sellerWorkspace}=require('../../apps/marketer/src/live/supervisor/storefront.ts');
const {createSyncScheduler}=require('../../packages/naturecare-ui/src/syncScheduler.ts');
const {createAppTiming}=require('../../packages/naturecare-ui/src/app-timing.js');

const LATENCY=200;
const SOCKET_LIFE=30_000;
const RPC_TIMEOUT=15_000;

const source=file=>fs.readFileSync(path.join(__dirname,'../../apps/marketer/src/live',file),'utf8');
const APP=source('App.tsx'),SHELL=source('Shell.tsx');
/** The text from `start` to the first `end` after it (both included), the only one of its kind in the file. */
function piece(text,start,end,file){
 const at=text.indexOf(start);
 if(at<0||text.indexOf(start,at+1)>=0)throw Error(`${file}: «${start}» is no longer there once: update tests/support/marketer-app-sim.cjs`);
 const stop=text.indexOf(end,at);
 if(stop<0)throw Error(`${file}: the end of «${start}» was not found`);
 return text.slice(at,stop+end.length);
}
/** The effect that holds `mark`: from its `useEffect(` line to the end of its dependency list. */
function effect(text,mark,file){
 const at=text.indexOf(mark);
 if(at<0)throw Error(`${file}: no effect with «${mark}»: update tests/support/marketer-app-sim.cjs`);
 const from=text.lastIndexOf('\n  useEffect(() => {',at)+3;
 const end=/\n {2}\}, \[[^\]]*\]\);/.exec(text.slice(from));
 return text.slice(from,from+end.index+end[0].length);
}
const appText=stripTypeScriptTypes(`
const cacheKey = (owner: string) => "workspace." + owner;
${piece(APP,'const same = <T,>(','\nconst empty','App.tsx').replace('<T,>','<T>').replace(/\nconst empty$/,'')}
${piece(APP,'const catalogueMeta = (','});','App.tsx')}
${piece(APP,'function partProblem(','\n}','App.tsx')}
${piece(APP,'const loadWorkspace = useCallback(','\n  }, []);','App.tsx')}
${piece(APP,'const reload = useCallback(','[loadWorkspace, workspaceRequests]);','App.tsx')}
const boundaryEffect = (nextChangeAt: string | null, changeTick: number) => ${effect(APP,'nextChangeTimer(nextChangeAt','App.tsx')}
const waitEffect = () => ${effect(APP,'createWaitRetries({','App.tsx')}
const authEffect = () => { let active = true; ${piece(APP,'const { data } = client.auth.onAuthStateChange((_event, next) => {','\n    });','App.tsx')} };
const returnEffect = () => { ${piece(APP,'const sub = AppState.addEventListener("change", (st) => {','\n    });','App.tsx')} };`)
 +'\nreturn { reload, boundaryEffect, waitEffect, authEffect, returnEffect };';
const shellText=stripTypeScriptTypes(`
${piece(SHELL,'const syncWorkspace = useCallback(','\n  }, [reload]);','Shell.tsx')}
${piece(SHELL,'const refresh = useCallback((request','[syncWorkspace]);','Shell.tsx')}
${piece(SHELL,'const syncLight = useCallback(','[refresh]);','Shell.tsx')}
const syncRef = { current: syncLight };
${piece(SHELL,'const check = useCallback(async','\n  }, []);','Shell.tsx')}
const cycleEffect = () => ${effect(SHELL,'createSyncScheduler({ ...SYNC_INTERVAL','Shell.tsx')}`)
 +'\nreturn { syncLight, cycleEffect };';
/** The text run with its free names read from `scope`; a name neither there nor global is a change of the app's code. */
function run(text,scope){
 const names=new Proxy(scope,{
  has:(t,k)=>typeof k==='string'&&(k in t||!(k in globalThis)),
  get:(t,k)=>{
   if(k===Symbol.unscopables)return undefined;
   if(!(k in t)){const e=Error(`the app now uses «${String(k)}»: give it to tests/support/marketer-app-sim.cjs`);scope.unknown.push(e);throw e;}
   return t[k];
  },
 });
 return new Function('scope',`with(scope){${text}}`)(names);
}

class ServerError extends Error{
 constructor(message,definitive,connection=false,status,code){super(message);this.definitive=definitive;this.connection=connection;this.status=status;this.code=code;}
}
const abortError=()=>Object.assign(Error('Request cancelled'),{name:'AbortError'});

/** The virtual clock. `advance` fires what is due in order and lets the work each timer started (the database's too) end
 *  before the next; `until` stops at the first moment its condition holds. */
function createClock(){
 let at=Date.now(),n=0;
 const timers=new Map();
 const busy=new Set();
 const settle=async()=>{do{for(let i=0;i<4;i++)await new Promise(setImmediate);if(busy.size)await Promise.allSettled(busy);}while(busy.size);};
 const clock={
  now:()=>at,
  set(fn,ms){const id=++n;timers.set(id,{at:at+Math.max(0,ms),fn,id});return id;},
  clear(id){timers.delete(id);},
  /** Real work the clock waits for. */
  work(promise){const p=promise.catch(()=>{}).finally(()=>busy.delete(p));busy.add(p);return promise;},
  settle,
  async until(done,ms){
   const end=at+ms;
   await settle();
   while(!done()){
    const next=[...timers.values()].sort((a,b)=>a.at-b.at||a.id-b.id)[0];
    if(!next||next.at>end){at=end;return done();}
    timers.delete(next.id);at=Math.max(at,next.at);
    next.fn();await settle();
   }
   return true;
  },
  advance:ms=>clock.until(()=>false,ms),
 };
 return clock;
}

/** The phone's network and NetInfo. `lose()` drops every request out and tells the app; `drop()` drops them alone (a
 *  loss too short, or too partial, for the system to report). */
function createNetwork(clock){
 const out=new Set(),listeners=new Set();
 const net={up:true,out,travel:()=>LATENCY,
  listen(fn){listeners.add(fn);fn({isConnected:net.up,isInternetReachable:net.up});return ()=>listeners.delete(fn);},
  drop(){for(const r of [...out])r.fail();},
  lose(){net.up=false;net.drop();for(const f of [...listeners])f({isConnected:false,isInternetReachable:false});},
  back(){net.up=true;for(const f of [...listeners])f({isConnected:true,isInternetReachable:true});},
 };
 return net;
}

/** One launch of the app for `user`. `server(name,args)` runs an RPC (rejects with PostgreSQL's error); `vault` is the
 *  phone's storage; `watch` hears each catalogue drawn (`shown`), each catalogue sync ended (`ran`) and each sync RPC the
 *  server answered, before the answer travels back (`answered`). */
function launch({user,supervisor=false,clock,net,vault,storage,server,random,watch}){
 const app={alive:true,active:true,leftAt:0,longAway:-1,due:[],log:[]};
 // ---- The phone ----
 const setTimer=(fn,ms)=>{
  const own={id:0,fn};
  own.id=clock.set(()=>{if(!app.alive)return;if(app.active)fn();else app.due.push(own);},ms);
  return own;
 };
 const clearTimer=own=>{if(!own)return;clock.clear(own.id);app.due=app.due.filter(x=>x!==own);};
 const request=(name,args,signal)=>new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(abortError());return;}
  const started=clock.now();
  let over=false;
  const own={fail:()=>end(()=>reject(new ServerError('تعذّر الاتصال بالنظام.',false,true,0)))};
  const end=then=>{if(over)return;over=true;clearTimer(timeout);net.out.delete(own);signal?.removeEventListener('abort',stop);if(app.alive)then();};
  const stop=()=>end(()=>reject(abortError()));
  const timeout=setTimer(()=>own.fail(),RPC_TIMEOUT);
  signal?.addEventListener('abort',stop,{once:true});
  net.out.add(own);
  if(!net.up){clock.set(own.fail,50);return;}
  clock.set(()=>{
   if(over)return;
   void clock.work(server(name,args).then(value=>({value}),error=>({error}))).then(answer=>{
    if(over)return;
    setTimer(()=>{
     if(app.longAway>=0&&started<app.longAway){own.fail();return;}
     if(answer.error){
      const code=answer.error.code,definitive=!['55P03','57014','42501'].includes(code);
      end(()=>reject(new ServerError(answer.error.message,definitive,['55P03','57014'].includes(code),definitive?400:500,code)));
     }else end(()=>resolve(answer.value));
    },net.travel('in',answer.value));
    watch.answered?.(app,name,args,answer.value);
   });
  },net.travel('out'));
 });
 // ---- React's part: state applied at once, effects run again when what they depend on moved ----
 const state={snapshot:null,cachedAt:undefined,unconfirmedAt:undefined,stale:false,nextChangeAt:null,changeTick:0,parts:load.idleParts,error:''};
 const ref=current=>({current});
 const snapshotRef=ref(null);
 let scheduled=false,effects={};
 const commit=()=>{
  if(scheduled)return;
  scheduled=true;
  queueMicrotask(()=>{
   scheduled=false;
   if(!app.alive)return;
   snapshotRef.current=state.snapshot;
   const key=state.nextChangeAt+'|'+state.changeTick;
   if(effects.boundaryKey!==key){effects.boundary?.();effects.boundaryKey=key;effects.boundary=glue.boundaryEffect(state.nextChangeAt,state.changeTick);}
   if(state.snapshot&&!shell.stop){shell.stop=shell.cycleEffect();}
  });
 };
 const setter=(key,then)=>value=>{const next=typeof value==='function'?value(state[key]):value;const moved=next!==state[key];state[key]=next;if(moved)then?.(next);commit();};
 const listeners=[];
 const AppState={currentState:'active',addEventListener:(_,fn)=>{listeners.push(fn);return {remove:()=>{const i=listeners.indexOf(fn);if(i>=0)listeners.splice(i,1);}};}};
 class PhoneDate extends Date{constructor(...a){if(a.length)super(...a);else super(clock.now());}static now(){return clock.now();}}
 const phoneMath=Object.create(Math,{random:{value:random}});
 const io={
  call:(name,args,signal)=>request(name,args,signal),
  fallback:async()=>{app.fallbacks=(app.fallbacks||0)+1;throw new ServerError('the old full read was asked',false);},
  sleep:(ms,signal)=>new Promise((resolve,reject)=>{
   const timer=setTimer(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
   const stop=()=>{clearTimer(timer);reject(abortError());};
   signal?.addEventListener('abort',stop,{once:true});
  }),
  random,now:clock.now,
  digest:async text=>crypto.createHash('sha256').update(text,'utf8').digest('hex'),
 };
 const driver=drv.createCatalogueSync(io);
 const catalogueSync=ref(null),waitPlan=ref(null),copyFollowUp=ref(load.createCopyFollowUp());
 const workspaceRequests=load.createWorkspaceRequests();
 const nothing=()=>{},no=async()=>undefined;
 const unknown=[];
 const store=storage?{get:k=>storage.get(k),set:async(k,v)=>{if(app.alive)await storage.set(k,v,()=>app.alive);},remove:async k=>{if(app.alive)await storage.remove(k);}}:{get:async k=>(vault.has(k)?JSON.parse(vault.get(k)):null),set:async(k,v)=>{if(app.alive)vault.set(k,JSON.stringify(v));},remove:async k=>{if(app.alive)vault.delete(k);}};
 const shown={catalog:null};
 // Each simulated phone owns the same two independent scopes the mounted application creates.
 const photoScope=referenceScope(),rewardScope=referenceScope();
 const scope={
  server:{url:'https://simulated.invalid'},photoScope,rewardScope,
  resetSalesReferences(){photoScope.update();rewardScope.update();},
  unknown,AppState,Date:PhoneDate,Math:phoneMath,setTimeout:setTimer,clearTimeout:clearTimer,
  // Run the actual timing wrapper. This virtual phone has no Supabase client to bind, so no real timers or uploads.
  appTiming:createAppTiming('sales','android'),
  useCallback:f=>f,useEffect:f=>f(),ServerError,
  ...load,...sync,supervisorWorkspace,activeSupervisor,sellerWorkspace,keepsSnapshot,
  nextChangeTimer:(at,now,fired)=>sync.nextChangeTimer(at,now,fired,random),
  stateFromCatalog:merge.stateFromCatalog,nextWaitPlan:drv.nextWaitPlan,CATCH_UP:drv.CATCH_UP,failedWaitPlan:drv.failedWaitPlan,
  createWaitRetries:deps=>load.createWaitRetries({...deps,timers:{set:setTimer,clear:clearTimer}}),
  supervisorApp:supervisor,sharedSalesWeb:false,
  owner:ref(user),currentSessionId:ref('session-'+user),sessionRef:ref({expires_at:4e9}),downloadRef:ref(false),
  claimTicket:ref(null),existingProof:ref(false),lockRef:ref({app:false}),trustKey:id=>'trust.'+id,otp:{claim:no,trust:no},
  shown:ref({owner:user,catalog:false,orders:false}),confirmed:ref({owner:user}),snapshotRef,catalogueSync,waitPlan,copyFollowUp,
  waitRetries:ref(null),clockOffset:ref(0),changeFired:ref(null),lastSyncAt:ref(undefined),savedWorkspace:ref(undefined),
  syncCursors:sync.createSyncCursors(store),vault:store,workspaceRequests,resumeGate:sync.createResumeGate(clock.now),
  empty:{categories:[],products:[],provinces:[],areas:[]},
  setSnapshot:setter('snapshot',next=>{
   if(!next?.catalog?.products?.length||next.catalog===shown.catalog)return;
   shown.catalog=next.catalog;watch.shown?.(app,next.catalog,catalogueSync.current?.state.labels??null);
  }),
  setParts:setter('parts'),setCachedAt:setter('cachedAt'),setUnconfirmedAt:setter('unconfirmedAt'),setNextChangeAt:setter('nextChangeAt'),setChangeTick:setter('changeTick'),
  fail:setter('error'),setLoadedAt:nothing,setConfirmedRole:nothing,setOtpGate:nothing,setDownloadProof:nothing,
  setDownloadRequested:nothing,setResumedAt:nothing,setLocked:nothing,finishDownload:nothing,destination:()=>null,
  acceptSyncedLabels:nothing,confirmSyncedLabels:nothing,reportInstallationOnce:no,syncCampaigns:no,tracking:{clear:nothing},
  adsMetaHandoff:{suspend:nothing,clear:nothing},push:{forget:no},forgetAvailabilityCatalogue:no,
  client:{auth:{startAutoRefresh:nothing,stopAutoRefresh:nothing,onAuthStateChange:fn=>{app.auth=fn;return {data:null};}}},
  passwordLogin:ref(false),biometricOwner:ref(undefined),signupLink:ref(null),noLocks:{app:false},defaultAppearance:null,setGoogleSignupUser:nothing,
  setCheckedAt:nothing,setFailedAt:nothing,setLocks:nothing,setGateAppearance:nothing,setNotice:nothing,setSession:nothing,setAuthReady:nothing,
  sessionCheck:signal=>request('marketer_session_check',{},signal),
  rpc:(name,args,signal)=>request(name,args,signal),
  service:{
   profile:signal=>request('staff_my_profile',{},signal),
   orders:signal=>request('orders',{},signal),orderPage:signal=>request('orders',{},signal).then(rows=>({rows,complete:true})),
   catalogueSync:async(from,options)=>{
    const entry={app,started:clock.now(),from};
    app.log.push(entry);
    try{const out=await driver.run(from,options);Object.assign(entry,{mode:out.mode,out});return out;}
    catch(problem){entry.error=problem;throw problem;}
    finally{entry.ended=clock.now();if(app.alive)queueMicrotask(()=>queueMicrotask(()=>watch.ran?.(entry)));}
   },
  },
 };
 const glue=run(appText,scope);
 const offlineNow={get current(){return !!state.cachedAt||state.stale;}};
 const shell={stop:null,...run(shellText,{
  unknown,AppState,Date:PhoneDate,Math:phoneMath,useCallback:f=>f,useEffect:f=>f(),
  reload:options=>glue.reload(options),mounted:ref(true),offlineNow,appHidden:()=>AppState.currentState!=='active',
  setStale:setter('stale'),setNetDown:nothing,setChecking:nothing,setSyncedNow:nothing,setLanes:nothing,
  lanesAfterSync:sync.lanesAfterSync,syncLaneMove:sync.syncLaneMove,SYNC_INTERVAL:sync.SYNC_INTERVAL,
  createSyncScheduler:options=>createSyncScheduler({...options,random,timers:{setTimeout:setTimer,clearTimeout:clearTimer}}),
  watchConnection:handlers=>{
   const feed=createConnectionWatch(change=>(change==='lost'?handlers.lost():change==='doubt'?handlers.doubt?.():handlers.regained()));
   return net.listen(reading=>{if(app.alive)feed(readingOnline(reading,'android'));});
  },
 })};
 effects.wait=glue.waitEffect();
 glue.authEffect();
 glue.returnEffect();
 commit();
 void glue.reload({background:true}).catch(()=>{});
 const say=next=>{AppState.currentState=next;for(const f of [...listeners])f(next);};
 Object.assign(app,{state,unknown,
  catalogue:()=>state.snapshot?.catalog??null,
  held:()=>catalogueSync.current?.state??null,
  /** A wide event's wait is being retried. */
  waiting:()=>waitPlan.current!==null,
  offline:()=>offlineNow.current,
  /** A notification, or anything else that syncs lightly now. */
  notify:()=>void shell.syncLight({}).catch(()=>{}),
  /** Another account signs in on the same launch: Auth's event, then App's load for the new session. */
  signIn(next){
   const claim=Buffer.from(JSON.stringify({session_id:'session-'+next})).toString('base64');
   app.auth('SIGNED_IN',{user:{id:next},access_token:`x.${claim}.x`,expires_at:4e9});
   void glue.reload({background:true}).catch(()=>{});
  },
  leave(){app.active=false;app.leftAt=clock.now();say('background');},
  back(){
   if(clock.now()-app.leftAt>SOCKET_LIFE)app.longAway=app.leftAt;
   app.active=true;
   const due=app.due;app.due=[];
   for(const own of due)own.id=clock.set(()=>{if(app.alive){if(app.active)own.fn();else app.due.push(own);}},0);
   say('active');
  },
  kill(){app.alive=false;workspaceRequests.cancel();shell.stop?.();effects.wait?.();effects.boundary?.();},
 });
 return app;
}

module.exports={createClock,createNetwork,launch,LATENCY,SOCKET_LIFE};
