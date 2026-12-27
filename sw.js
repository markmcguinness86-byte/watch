// Network first, saved copy when offline. The app asks for "?fresh" after it has already shown the saved copy.
const C='watch-1';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','icon.png']).catch(()=>{})))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.search==='?fresh')return;
 e.respondWith((async()=>{const c=await caches.open(C),key=u.origin+u.pathname,old=await c.match(key);
  const net=fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(key,r.clone());return r});
  if(!old)return net;
  net.catch(()=>{});
  return Promise.race([net.then(r=>r.ok?r:old).catch(()=>old),new Promise(r=>setTimeout(()=>r(old),3500))])})())});
