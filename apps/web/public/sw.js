const CACHE="dafak-static-v5";
const MAX_CACHE_ENTRIES=80;
const MAX_CACHE_BYTES=24*1024*1024;
const MAX_CACHE_ENTRY_BYTES=4*1024*1024;
const SHELL=["/","/login/","/signup/","/icon.svg"];

async function responseBytes(response){
 return (await response.clone().arrayBuffer()).byteLength;
}
async function cacheBounded(request,response){
 const size=await responseBytes(response);
 if(size>MAX_CACHE_ENTRY_BYTES)return;
 const cache=await caches.open(CACHE);
 await cache.put(request,response);
 const keys=await cache.keys();
 const protectedUrls=new Set(SHELL.map(path=>new URL(path,self.location.origin).href));
 const entries=[];
 let totalBytes=0;
 for(const key of keys){
  const cached=await cache.match(key);
  if(!cached)continue;
  const bytes=await responseBytes(cached);
  entries.push({key,bytes,protected:protectedUrls.has(key.url)});
  totalBytes+=bytes;
 }
 let count=entries.length;
 for(const entry of entries){
  if(count<=MAX_CACHE_ENTRIES&&totalBytes<=MAX_CACHE_BYTES)break;
  if(entry.protected)continue;
  await cache.delete(entry.key);
  count--;
  totalBytes-=entry.bytes;
 }
}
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
