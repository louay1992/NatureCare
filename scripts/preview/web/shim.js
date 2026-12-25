/* Runs first in each app's frame: every request the app sends to its server goes to the database in the page around it,
 * each app keeps a storage of its own, and the made-up account signs in by itself. Nothing leaves the browser. */
(()=>{
 const APP=self.PREVIEW_APP,SERVER='http://127.0.0.1:54321';
 self.PREVIEW_BASE=new URL('.',location.href).href.replace(/\/$/,'');
 const line=new MessageChannel(),waiting=new Map();let last=0;
 line.port1.onmessage=({data})=>{const w=waiting.get(data.id);if(!w)return;waiting.delete(data.id);w(data);};
 parent.postMessage({preview:'line',app:APP},'*',[line.port2]);
 const real=self.fetch.bind(self);
 self.fetch=async(input,init)=>{
  const request=input instanceof Request?input:null,url=request?request.url:String(input);
  if(!url.startsWith(SERVER)){
   if(/^https?:/.test(url)&&new URL(url).origin!==location.origin)throw new TypeError('The preview reaches no outside server');
   return real(input,init);
  }
  const r=new Request(input,init),body=/GET|HEAD/.test(r.method)?'':await r.text(),id=++last,signal=init?.signal||request?.signal;
  const answer=await new Promise((resolve,reject)=>{
   const stop=()=>{waiting.delete(id);reject(new DOMException('Aborted','AbortError'));};
   if(signal?.aborted)return stop();signal?.addEventListener('abort',stop,{once:true});
   waiting.set(id,resolve);line.port1.postMessage({id,method:r.method,url,headers:Object.fromEntries(r.headers),body});
  });
  return new Response(answer.status===204?null:answer.body,{status:answer.status,headers:answer.headers});
 };
 // The app's pictures and sounds come in one pack; its scripts start once the pack is open.
 (async()=>{
  const pack=await new Response((await real('assets.bin')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),size=new DataView(pack).getUint32(0,true);
  const index=JSON.parse(new TextDecoder().decode(new Uint8Array(pack,4,size))),urls={};
  self.PREVIEW_FILE=name=>{
   if(index.scripts[name])return self.PREVIEW_BASE+'/'+index.scripts[name];
   const f=index.files[name];if(!f)return '/'+name;
   return urls[name]||=URL.createObjectURL(new Blob([new Uint8Array(pack,4+size+f[0],f[1])],{type:f[2]}));
  };
  for(const name of self.PREVIEW_START){const script=document.createElement('script');script.async=false;script.src=self.PREVIEW_FILE(name);document.body.append(script);}
 })();
 // Live channels stay closed: the apps go on without them, as they do on a poor network.
 self.WebSocket=class extends EventTarget{constructor(url){super();this.url=url;this.readyState=0;setTimeout(()=>{this.readyState=3;const e=new Event('close');this.onclose?.(e);this.dispatchEvent(e);},50);}send(){}close(){this.readyState=3;}};
 // One origin holds the three apps: each reads and writes under its own name.
 const own='preview:'+APP+':',S=Storage.prototype,{getItem,setItem,removeItem}=S;
 S.getItem=function(k){return getItem.call(this,own+k);};S.setItem=function(k,v){setItem.call(this,own+k,v);};S.removeItem=function(k){removeItem.call(this,own+k);};
 const open=IDBFactory.prototype.open;IDBFactory.prototype.open=function(name,...v){return open.call(this,own+name,...v);};
 // The store's address carries its code, as the link she shares; the files keep coming from this folder.
 document.head.append(Object.assign(document.createElement('base'),{href:self.PREVIEW_BASE+'/'}));
 const start=self.PREVIEW_PATH||'/';try{history.replaceState(null,'',start);}catch{/* the app opens on its first screen */}

 if(!self.PREVIEW_LOGIN)return;
 const type=(field,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value);field.dispatchEvent(new Event('input',{bubbles:true}));};
 const timer=setInterval(()=>{
  const phone=document.querySelector('input[aria-label="رقم الموبايل"]'),secret=document.querySelector('input[aria-label="كلمة المرور"]');
  if(!phone||!secret)return;clearInterval(timer);type(phone,self.PREVIEW_LOGIN);type(secret,self.PREVIEW_PASSWORD);
  setTimeout(()=>secret.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true})),250);
 },200);
 setTimeout(()=>clearInterval(timer),60000);
})();
