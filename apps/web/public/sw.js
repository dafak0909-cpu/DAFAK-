const CACHE="dafak-static-v4";
const MAX_CACHE_ENTRIES=80;
async function cacheBounded(request,response){
 const cache=await caches.open(CACHE);
 await cache.put(request,response);
 const keys=await cache.keys();
 if(keys.length>MAX_CACHE_ENTRIES){
  const protectedUrls=new Set(SHELL.map(path=>new URL(path,self.location.origin).href));
  const removable=keys.filter(key=>!protectedUrls.has(key.url));
  for(const key of removable.slice(0,Math.max(0,keys.length-MAX_CACHE_ENTRIES)))await cache.delete(key);
 }
}
const SHELL=["/","/login/","/signup/","/icon.svg"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)));self.skipWaiting();});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",event=>{
 const req=event.request;if(req.method!=="GET")return;
 const url=new URL(req.url);if(url.origin!==self.location.origin)return;
 const path=url.pathname;
 const staticAsset=path.startsWith("/_next/static/")||path==="/icon.svg";
 if(staticAsset){
  event.respondWith(caches.match(req).then(cached=>cached||fetch(req).then(res=>{if(res.ok){const copy=res.clone();return cacheBounded(req,copy).catch(()=>{}).then(()=>res);}return res;})));
  return;
 }
 if(req.mode==="navigate"){
  event.respondWith(fetch(req).then(async res=>{
   if(res.ok){const copy=res.clone();await cacheBounded(req,copy).catch(()=>{});}
   return res;
  }).catch(async()=>{
   const cached=await caches.match(req);
   if(cached)return cached;
   return caches.match("/");
  }));
 }
});
