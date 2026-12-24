// Escribe dist/sw.js con la lista de archivos y una versión calculada de su contenido.
// Uso: npm run build. Hay que ejecutarlo después de cambiar cualquier archivo de dist/.
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const dist=new URL('../dist/',import.meta.url);
export function build(){
 const files=readdirSync(dist,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>f!=='sw.js'&&statSync(new URL(f,dist)).isFile()).sort();
 const hash=createHash('sha256');for(const f of files){const b=readFileSync(new URL(f,dist));hash.update(f).update(/\.(png|wasm)$/.test(f)?b:b.toString('utf8').replaceAll('\r\n','\n'))}
 return `// Generado por tools/build.mjs. No editar a mano.
const CACHE='rugal-pdf-${hash.digest('hex').slice(0,12)}';
const FILES=${JSON.stringify(['./',...files],null,1)};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==CACHE&&/^(rugal-pdf|pci-pdf)-/.test(k))await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('message',e=>{if(e.data==='actualizar')self.skipWaiting()});
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(caches.open(CACHE).then(async c=>await c.match(e.request,{ignoreSearch:true})??fetch(e.request).catch(async x=>{if(e.request.mode==='navigate')return c.match('./');throw x})));
});
`;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){writeFileSync(new URL('sw.js',dist),build());console.log('dist/sw.js actualizado')}
