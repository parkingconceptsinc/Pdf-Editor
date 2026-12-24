// Servidor local. Uso: npm start [puerto]
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
const TYPES={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
export function serve(port=0,root=fileURLToPath(new URL('../',import.meta.url))){
 const s=createServer(async(q,r)=>{
  let path=normalize(decodeURIComponent(new URL(q.url,'http://x').pathname));if(/[\\/]$/.test(path))path+='index.html';
  const file=join(root,path);
  try{if(!file.startsWith(normalize(root))||/[\\/](\.git|node_modules)[\\/]/.test(file))throw 0;const body=await readFile(file);r.writeHead(200,{'content-type':TYPES[extname(file)]??'application/octet-stream','cache-control':'no-store'});r.end(body)}
  catch{r.writeHead(404);r.end('No encontrado')}
 });
 return new Promise(ok=>s.listen(port,'127.0.0.1',()=>ok({url:`http://127.0.0.1:${s.address().port}/dist/`,close:()=>s.close()})));
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log('Rugal PDF Studio:',(await serve(+process.argv[2]||4173)).url);
