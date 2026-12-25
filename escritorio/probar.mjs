// Ejecuta dentro del programa de Windows los recorridos del mismo commit que lleva dentro. Uso: node probar.mjs [filtro]
// Antes hay que crear el programa: la aplicación sale de obra/. Las ventanas se abren fuera de la pantalla.
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url)),box=join(here,'obra-pruebas'),{commit}=JSON.parse(readFileSync(join(here,'obra','package.json')));
rmSync(box,{recursive:true,force:true,maxRetries:8,retryDelay:300});mkdirSync(join(box,'perfiles'),{recursive:true});
writeFileSync(join(box,'a.tar'),execFileSync('git',['-C',join(here,'..'),'archive','--format=tar',commit,'dist','tests','tools'],{maxBuffer:1<<28}));execFileSync(process.env.SystemRoot+'\\System32\\tar.exe',['-xf','a.tar'],{cwd:box});
writeFileSync(join(box,'main.cjs'),`const {app,BrowserWindow}=require('electron');app.setPath('userData',process.env.PERFIL);app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
BrowserWindow.prototype.maximize=function(){};BrowserWindow.prototype.show=function(){this.setBounds({x:-6000,y:0,width:1440,height:860});this.showInactive()};require(${JSON.stringify(join(here,'obra','main.cjs'))});`);
let s=readFileSync(join(box,'tests','browser.mjs'),'utf8');const cut=s.indexOf('const jobs=Object.entries(T)');
s=s.slice(0,cut).replace("import {chromium} from 'playwright-core';","import {_electron} from 'playwright-core';").replace("import {serve} from '../tools/serve.mjs';\n",'').replace(/server=await serve\(\),browser=[^\n]*;\n/,"server={url:'app://rugal/'};\n")+`
let turn=0;const exe=${JSON.stringify(join(here,'node_modules','electron','dist','electron.exe'))},main=${JSON.stringify(join(box,'main.cjs'))},perfil=()=>${JSON.stringify(join(box,'perfiles')+'\\')}+(++turn);
async function launch(dir){const a=await _electron.launch({executablePath:exe,args:[main,'--lang=es'],env:{...process.env,PERFIL:dir},acceptDownloads:true}),p=await a.firstWindow();a.context().setDefaultTimeout(8000);await p.setViewportSize(DESK.viewport);await started(p);return {a,p}}
const skip=n=>/^teléfono|pestañas|sin conexión|motor de respaldo|versión anterior|versión 1\\.0|hecho con un navegador/.test(n);
const W={
 async 'windows: lo escrito justo antes de cerrar sigue ahí'(){
  for(let i=0;i<5;i++){
  const dir=perfil();let {a,p}=await launch(dir);await open(p,file('Cierre.pdf',P.simple(1)));await saved(p);await btn(p,'Nota').click();await p.mouse.click(...await at(p,120,150));await p.keyboard.type('Escrito y cerrado');
  await Promise.all([a.waitForEvent('close'),a.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].close()})]);({a,p}=await launch(dir));await ready(p);const t=await p.locator('#panel .row').allTextContents();await a.close();assert.match(t.join(),/Escrito y cerrado/);}
 },
 async 'windows: sin internet, sin acceso al equipo y una sola ventana'(){
  const dir=perfil(),{a,p}=await launch(dir);assert.equal(await a.evaluate(({net})=>net.fetch('https://example.com').then(()=>'salió',e=>e.message)),'net::ERR_BLOCKED_BY_CLIENT');
  assert.deepEqual(await p.evaluate(async()=>[typeof require,typeof process,(await fetch('../main.cjs')).status,(await fetch('app://rugal/%2e%2e%5cpackage.json')).status,navigator.pdfViewerEnabled]),['undefined','undefined',404,404,true]);
  const second=await new Promise(async ok=>{const {spawn}=await import('node:child_process');spawn(exe,[main],{env:{...process.env,PERFIL:dir}}).on('exit',ok)});assert.equal(second,0);assert.equal(await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1);await a.close();
 },
 async 'windows: imprime la copia, no la pantalla, y una sola vez'(){
  const {a,p}=await launch(perfil());await open(p,file('Imprimir.pdf',P.build(['Texto del documento','Segunda hoja'])));await note(p,120,150,'Nota impresa');
  await a.evaluate(({app})=>{globalThis.asked=[];app.on('web-contents-created',(e,w)=>{w.print=(o,end)=>w.printToPDF({}).then(b=>{globalThis.asked.push([o,b.toString('base64')]);end(false,'Print job canceled')})})});
  for(let i=1;i<3;i++){await btn(p,'Exportar').click();await btn(p,'Imprimir').click();await p.waitForTimeout(3000);assert.equal(await a.evaluate(()=>globalThis.asked.length),i);assert.equal(await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().length),1)}
  const [o,b]=await a.evaluate(()=>globalThis.asked[1]),out=Buffer.from(b,'base64');let gone=false;a.process().on('exit',()=>{gone=true});a.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].close()}).catch(()=>{});for(let i=0;i<25&&!gone;i++)await p.waitForTimeout(200).catch(()=>new Promise(r=>setTimeout(r,200)));if(!gone)a.process().kill();assert.ok(gone,'no se cierra después de imprimir');assert.deepEqual(o,{silent:false});
  assert.equal(reopen(out).countPages(),2);assert.match(text(out),/Texto del documento/);assert.match(text(out,1),/Segunda hoja/);assert.doesNotMatch(text(out),/Exportar|Revisar/);
 },
 async 'windows: al descargar pregunta dónde, con el nombre puesto'(){
  const {a,p}=await launch(perfil());await open(p,file('Guardar.pdf',P.simple(1)));await note(p,120,150,'Hola');await a.evaluate(({session})=>{session.defaultSession.on('will-download',(e,i)=>{globalThis.seen=[i.getFilename(),i.getSaveDialogOptions(),i.getSavePath()];e.preventDefault()})});
  await btn(p,'Exportar').click();await btn(p,'Descargar').click();await p.waitForTimeout(600);const [name,o,path]=await a.evaluate(()=>globalThis.seen);await a.close();assert.equal(name,'Guardar-editado.pdf');assert.equal(path,'');assert.match(o.defaultPath,/Guardar-editado\\.pdf$/);assert.equal(o.filters[0].name,'PDF');
 },
};
const jobs=[...Object.entries(T).filter(([n])=>!skip(n)),...Object.entries(W)].filter(([n])=>n.includes(filter));let failed=0,done=0;
async function run([name,fn]){
 const t=Date.now(),errors=[];let w=null;
 try{
  if(name.startsWith('windows'))await fn();else{w=await launch(perfil());w.a.context().on('console',m=>{if(m.type()==='error'&&!/^(format error|warning): |ERR_BLOCKED|serviceWorker|service worker/i.test(m.text()))errors.push('consola: '+m.text())});w.p.on('pageerror',e=>errors.push('error: '+e.stack));await fn(w.p,w.a.context());assert.deepEqual(errors,[])}
  done++;console.log(\`ok     \${name} (\${Date.now()-t} ms)\`);
 }catch(e){failed++;console.log(\`FALLO  \${name}\\n       \${String(e.stack??e).split('\\n').slice(0,10).join('\\n       ')}\\n       \${errors.join('\\n       ')}\`)}
 await w?.a.close().catch(()=>{});
}
await Promise.all(Array.from({length:4},async()=>{while(jobs.length)await run(jobs.shift())}));console.log(done,'bien,',failed,'con fallos');process.exit(failed?1:0);
`;
writeFileSync(join(box,'tests','windows.mjs'),s);await import(pathToFileURL(join(box,'tests','windows.mjs')).href);
