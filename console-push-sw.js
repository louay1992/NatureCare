// The console's own worker for the notices of a phone (docs/handoff: the notice that opens its work). It shows the generic line
// the server sent, and a press opens what the line is about. It keeps nothing and answers no request of the page: there is no
// `fetch` here on purpose. Scope «/console» (console-push.js); the alerts of the telecom centre have a worker of their own.
const GENERAL={body:'إشعار جديد في اللوحة',tag:'console:notice',url:'/console?open=notifications'};
// An address of the console with something to open, and nothing else: a payload never leads out of it.
const safe=url=>typeof url==='string'&&/^\/console\?[\w=&.%~-]+$/.test(url)?url:GENERAL.url;

self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('push',event=>{
 let said=null;try{said=event.data?.json();}catch{}
 const text=key=>typeof said?.[key]==='string'&&said[key]?said[key]:GENERAL[key];
 // One line for each kind: the new one takes the place of the old, and rings again.
 event.waitUntil(self.registration.showNotification('NatureCare',{body:text('body'),tag:text('tag'),renotify:true,icon:'/icons/admin-192.png',
  lang:'ar',dir:'rtl',data:{url:safe(said?.url)}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const url=safe(event.notification.data?.url);
 event.waitUntil((async()=>{
  const open=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter(w=>/^\/console(\.html)?$/.test(new URL(w.url).pathname));
  const best=open.find(w=>w.focused)||open.find(w=>w.visibilityState==='visible')||open[0];
  if(!best)return self.clients.openWindow(url);
  // The open console decides what becomes of the work in it, so it is told and never sent to another address. A window that
  // may not be brought forward is told all the same.
  best.postMessage({type:'naturecare-console-open',url});
  return best.focus().catch(()=>null);
 })());
});
