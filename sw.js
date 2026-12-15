// Offline shell: saved copy first (instant open), refreshed in the background. GitHub and other outside calls are never cached.
const C='lifehub-v18',FILES=['./','index.html','health.html','app.css','config.js','core.js','ui.js','forms.js','docs.js','qr.js','app.js','health.js','worker.js','lh-engine.js','backend.js','share-filter.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('lifehub-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
// Android Share menu: files shared to Life Hub wait in their own cache until the page picks them up (#shared).
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='POST'||u.origin!==location.origin||!u.pathname.endsWith('/share'))return;
 e.respondWith((async()=>{const back=new URL('./#shared',self.registration.scope).href;
  try{const fd=await e.request.formData(),c=await caches.open('lh-share');for(const k of await c.keys())await c.delete(k);let i=0;
   for(const f of fd.getAll('files'))if(f&&f.size&&i<6)await c.put(new Request('./share-file/'+(i++)+'/'+encodeURIComponent(f.name||'file')),new Response(f,{headers:{'Content-Type':f.type||'application/octet-stream'}}))}catch(err){}
  return Response.redirect(back,303)})())});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true}).then(hit=>{
  const net=fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r}).catch(()=>hit);
  return hit||net})))});
