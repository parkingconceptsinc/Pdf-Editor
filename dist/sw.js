// Generado por tools/build.mjs. No editar a mano.
const CACHE='rugal-pdf-a26eade2c084';
const FILES=[
 "./",
 "css/app.css",
 "engine/compose.mjs",
 "engine/fonts.mjs",
 "engine/fractal.mjs",
 "engine/mupdf-engine.mjs",
 "engine/pdfium-engine.mjs",
 "engine/qr.mjs",
 "engine/redact.mjs",
 "engine/report.mjs",
 "engine/text-replace.mjs",
 "engine/warp.mjs",
 "engine/worker.mjs",
 "icon-192.png",
 "icon-512.png",
 "icon-maskable.png",
 "index.html",
 "js/app.mjs",
 "js/assets.mjs",
 "js/controls.mjs",
 "js/copies.mjs",
 "js/edits.mjs",
 "js/engines.mjs",
 "js/evidence.mjs",
 "js/geometry.mjs",
 "js/icons.mjs",
 "js/log.mjs",
 "js/marks.mjs",
 "js/objects.mjs",
 "js/pages.mjs",
 "js/panels.mjs",
 "js/properties.mjs",
 "js/reader.mjs",
 "js/seal.mjs",
 "js/statement.mjs",
 "js/store.mjs",
 "js/ui.mjs",
 "js/viewer.mjs",
 "js/water.mjs",
 "js/zip.mjs",
 "manifest.webmanifest",
 "reader/index.html",
 "vendor/jsqr/LICENSE.txt",
 "vendor/jsqr/jsqr.js",
 "vendor/mupdf/LICENSE.txt",
 "vendor/mupdf/mupdf-wasm.js",
 "vendor/mupdf/mupdf-wasm.wasm",
 "vendor/mupdf/mupdf.js",
 "vendor/pdfium/LICENSE.pdfium.txt",
 "vendor/pdfium/LICENSE.txt",
 "vendor/pdfium/pdfium.js",
 "vendor/pdfium/pdfium.wasm"
];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE&&/^(rugal-pdf|pci-pdf)-/.test(k))await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('message',e=>{if(e.data==='actualizar')self.skipWaiting()});
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(caches.open(CACHE).then(async c=>await c.match(e.request,{ignoreSearch:true})??fetch(e.request).catch(async x=>{if(e.request.mode==='navigate')return c.match('./');throw x})));
});
