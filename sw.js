const CACHE='hikki-1.0.68';const FILES=['./','./index.html','./style.css','./app.js','./zip.js','./manifest.json','./sports-config.json','./icon-192.png','./icon-512.png'];self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(url=>new Request(url,{cache:'reload'}))))));self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('hikki-1.0.')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||fetch(e.request)))});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const id=event.notification.data?.noteReminder;
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=clients.find(window=>window.url.startsWith(self.registration.scope));
    if(client){
      if(id)client.postMessage({type:'OPEN_NOTE_REMINDER',id});
      return client.focus();
    }
    return self.clients.openWindow(id?'./#noteReminder='+encodeURIComponent(id):'./');
  })());
});

self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')e.waitUntil(self.skipWaiting())});
