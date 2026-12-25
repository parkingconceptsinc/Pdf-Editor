// Prueba la aplicación en Edge o Chrome. Uso: npm run test:browser [filtro] [carpeta de capturas]
// Un solo navegador a la vez: con varios abiertos, Edge y Chrome no entregan las descargas.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {serve} from '../tools/serve.mjs';
import * as P from './pdfs.mjs';
import {encode} from '../dist/engine/compose.mjs';
const [filter='',shots]=process.argv.slice(2),server=await serve(),browser=await chromium.launch({channel:'msedge'}).catch(()=>chromium.launch({channel:'chrome'}));
const file=(name,b)=>({name,mimeType:'application/pdf',buffer:Buffer.from(b)});
const reopen=b=>P.mupdf.PDFDocument.openDocument(new Uint8Array(b),'application/pdf');
const text=(b,i=0)=>{const d=reopen(b);d.bake();return d.loadPage(i).toStructuredText().asText()};
const PHONE={viewport:{width:360,height:740},isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'};
const DESK={viewport:{width:1440,height:860}};
const started=p=>p.waitForSelector('body.started');
async function open(p,...files){await p.setInputFiles('#file',files);await p.waitForSelector('.page.ready')}
const saved=p=>p.waitForFunction(()=>document.querySelector('#saved').textContent==='Guardado');
const ready=async p=>{await p.waitForSelector('.page.ready');await saved(p)};
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const mode=(p,name)=>p.getByRole('tab',{name,exact:true}).click();
const marks=p=>p.locator('#panel .list .row').count();
const shot=(p,n)=>shots&&p.screenshot({path:`${shots}/${n}.png`});
const at=async(p,x,y,i=0)=>{const b=await p.locator('.page').nth(i).boundingBox(),s=await p.evaluate(()=>+getComputedStyle(document.querySelector('#pages')).getPropertyValue('--s'));return [b.x+x*s,b.y+y*s]};
async function drag(p,a,b){await p.mouse.move(...a);await p.mouse.down();await p.mouse.move((a[0]+b[0])/2,(a[1]+b[1])/2,{steps:4});await p.mouse.move(...b,{steps:4});await p.mouse.up()}
async function note(p,x,y,t){await btn(p,'Nota').click();await p.mouse.click(...await at(p,x,y));await p.getByLabel('Texto de la nota').fill(t);await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'})}
async function exported(p){await btn(p,'Exportar').click();const go=btn(p,'Descargar');await go.waitFor();const title=await p.locator('dialog h2').textContent(),body=await p.locator('dialog .body').textContent(),[d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),go.click()]);return {bytes:await readFile(await d.path()),name:d.suggestedFilename(),title,body}}

// Foto de prueba: mitad izquierda roja y mitad derecha azul.
const photo=(w=400,h=200,alpha=false)=>{const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++)d.set(i%w<w/2?[214,40,57,255]:[23,105,224,255],i*4);return {name:'foto.'+(alpha?'png':'jpg'),mimeType:alpha?'image/png':'image/jpeg',buffer:Buffer.from(encode({w,h,data:d},alpha))}};
async function choose(p,click,...files){const [c]=await Promise.all([p.waitForEvent('filechooser'),click()]);await c.setFiles(files)}
const zipped=b=>{const out={};let i=0;while(b.readUInt32LE(i)===0x04034b50){const n=b.readUInt32LE(i+18),l=b.readUInt16LE(i+26),x=b.readUInt16LE(i+28),at=i+30+l+x;out[b.subarray(i+30,i+30+l).toString('utf8')]=b.subarray(at,at+n);i=at+n}return out};
const got=async(p,click)=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),click()]);return {name:d.suggestedFilename(),bytes:await readFile(await d.path())}};
const pixel=(b,x,y,i=0)=>{const pg=reopen(b).loadPage(i),pix=pg.toPixmap([1,0,0,1,0,0],P.mupdf.ColorSpace.DeviceRGB,false);return [0,1,2].map(k=>pix.getPixels()[Math.floor(y)*pix.getStride()+Math.floor(x)*3+k])};
const near=(a,b,t=40)=>a.every((v,i)=>Math.abs(v-b[i])<t),RED=[214,40,57],BLUE=[23,105,224];
const layers=async p=>{await btn(p,'Capas').click();return p.locator('#panel .list .row').count()};
const quiet=p=>p.waitForTimeout(250);

const T={
 async 'notas, resaltado y lápiz: guardar, recuperar y exportar'(p){
  const src=P.build(['Primera pagina del informe','Segunda pagina','Tercera pagina']);await open(p,file('Informe.pdf',src),file('Otro.pdf',P.simple(1)));
  await p.getByRole('tab',{name:'Informe.pdf'}).click();await p.waitForSelector('.page.ready');
  await note(p,120,150,'Revisar con el cliente');await btn(p,'Resaltar').click();await drag(p,await at(p,74,68),await at(p,150,70));await p.waitForFunction(()=>document.querySelectorAll('#panel .list .row').length===2);
  await p.waitForFunction(()=>!document.querySelector('.layer .mult'),null,{timeout:1500});await btn(p,'Lápiz').click();await drag(p,await at(p,200,300),await at(p,320,340));await p.waitForFunction(()=>document.querySelectorAll('#panel .list .row').length===3);await shot(p,'escritorio');
  await btn(p,'Deshacer').click();assert.equal(await marks(p),2);await btn(p,'Rehacer').click();assert.equal(await marks(p),3);
  await btn(p,'Mover').click();await p.mouse.click(...await at(p,150,160));const f=p.locator('.frame');await f.waitFor();const a=await f.boundingBox();await drag(p,[a.x+20,a.y+10],[a.x+120,a.y+90]);
  await p.waitForFunction(x=>document.querySelector('.frame')?.getBoundingClientRect().x>x+80,a.x);const b=await f.boundingBox();assert.ok(Math.abs(b.x-a.x-100)<3&&Math.abs(b.y-a.y-80)<3,JSON.stringify([a,b]));assert.ok(Math.abs(a.width-180*await p.evaluate(()=>+getComputedStyle(document.querySelector('#pages')).getPropertyValue('--s')))<8);
  await saved(p);await p.reload();await ready(p);assert.equal(await p.getByRole('tab',{name:'.pdf'}).count(),2);assert.equal(await marks(p),3);assert.equal(await p.getByRole('tab',{name:'Informe.pdf'}).getAttribute('aria-selected'),'true');
  const x=await exported(p);assert.equal(x.name,'Informe-editado.pdf');assert.match(x.body,/Comprobada con un segundo motor: 3 páginas/);assert.match(text(x.bytes),/Revisar con el cliente/);assert.equal(reopen(x.bytes).loadPage(0).getAnnotations().length,3);
  const info=reopen(x.bytes).getTrailer().get('Info'),{createHash}=await import('node:crypto');assert.equal(info.get('RugalOriginalSHA256').asString(),createHash('sha256').update(src).digest('hex'));
  await p.locator('#panel .row').first().click();await p.keyboard.press('Delete');assert.equal(await marks(p),2);
  await btn(p,'Cerrar Informe.pdf').click();await btn(p,'Cancelar').click();assert.equal(await p.locator('.tab').count(),2);await btn(p,'Cerrar Informe.pdf').click();await btn(p,'Cerrar y borrar los cambios').click();await p.waitForFunction(()=>document.querySelectorAll('.tab').length===1);
  await p.reload();await ready(p);assert.equal(await p.locator('.tab').count(),1);
 },
 async 'páginas: girar, eliminar y proteger la última'(p){
  await open(p,file('Paginas.pdf',P.simple(4)));await mode(p,'Páginas');const t=p.locator('#grid .thumb');await t.nth(1).click();await btn(p,'Girar a la derecha').click();await t.nth(1).click();await t.nth(0).click();await t.nth(2).click();await shot(p,'paginas');await btn(p,'Eliminar').click();assert.equal(await t.count(),2);
  await btn(p,'Elegir todas').click();await btn(p,'Eliminar').click();assert.match(await p.locator('#toast').textContent(),/al menos una página/);assert.equal(await t.count(),2);
  await saved(p);await p.reload();await ready(p);const x=await exported(p),d=reopen(x.bytes);assert.equal(d.countPages(),2);assert.deepEqual(d.loadPage(0).getBounds(),[0,0,792,612]);assert.match(text(x.bytes,1),/Pagina 4/);
 },
 async 'nota en una página girada'(p){
  await open(p,file('Girada.pdf',P.simple(1)));await mode(p,'Páginas');await p.locator('#grid .thumb').click();await btn(p,'Girar a la derecha').click();await mode(p,'Revisar');await p.waitForSelector('.page.ready');
  await note(p,300,200,'Derecha');const f=await p.locator('.frame').boundingBox(),[x,y]=await at(p,300,200);assert.ok(Math.abs(f.x-x)<5&&Math.abs(f.y-y)<5,JSON.stringify([f,x,y]));
  const out=await exported(p),d=reopen(out.bytes);d.bake();const l=JSON.parse(d.loadPage(0).toStructuredText().asJSON()).blocks.flatMap(b=>b.lines).find(l=>l.text==='Derecha');assert.ok(l&&l.bbox.w>l.bbox.h&&Math.abs(l.bbox.x-306)<4,JSON.stringify(l));
 },
 async 'buscar y reemplazar'(p){
  await open(p,file('Texto.pdf',P.build(['El plazo es de diez semanas','Otro plazo distinto'])));await p.keyboard.press('Control+f');await p.locator('#find').fill('PLAZO');await p.waitForFunction(()=>document.querySelectorAll('.hits polygon').length>0);assert.equal(await p.locator('#panel .list .row').count(),2);await p.keyboard.press('Enter');assert.match(await p.locator('.search [role=status]').first().textContent(),/Resultado 2 de 2/);
  await mode(p,'Editar');await btn(p,'Buscar').first().click();await p.locator('#find').fill('semanas');await p.locator('#to').fill('meses');await p.getByText('Se cambiará 1 coincidencia').waitFor();assert.equal(await p.locator('#panel .list .row').count(),1);await p.locator('#find').fill('plazo');await p.locator('#to').fill('periodo');await p.waitForFunction(()=>/Se cambiarán 2 coincidencias/.test(document.querySelector('#panel').textContent));await shot(p,'texto');await btn(p,'Reemplazar todo').click();await p.getByText('«plazo» por «periodo»').waitFor();
  const x=await exported(p);assert.match(text(x.bytes),/El periodo es de diez/);assert.match(text(x.bytes,1),/Otro periodo/);
  await p.locator('#find').fill('no existe');await p.getByText('Sin resultados.').waitFor();
 },
 async 'conciliar: señala diferencias y no toca el PDF'(p){
  const src=P.statement({broken:true});await open(p,file('Banco.pdf',src));await mode(p,'Conciliar');await p.getByText('1 diferencia por revisar').waitFor();await shot(p,'conciliar');
  assert.equal(await p.locator('#panel tbody tr').count(),4);assert.equal(await p.locator('#panel tr.bad').count(),1);assert.equal(await p.locator('#panel tbody input').count(),4);
  await p.getByLabel('Nota de Venta en caja').fill('Recibo 18');await btn(p,'Deshacer').click();await p.waitForFunction(()=>document.querySelector('#panel tbody input')?.value==='');await btn(p,'Rehacer').click();await saved(p);await p.reload();await ready(p);await mode(p,'Conciliar');assert.equal(await p.getByLabel('Nota de Venta en caja').inputValue(),'Recibo 18');
  const [d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),btn(p,'CSV').click()]),csv=await readFile(await d.path(),'utf8');assert.match(csv,/"Recibo 18"/);assert.match(csv,/"1769.5","1669.5","100"/);
  const x=await exported(p);assert.equal(x.title,'Sin cambios');assert.deepEqual(new Uint8Array(x.bytes),src);
 },
 async 'contraseña: se pide al volver y las marcas siguen ahí'(p){
  await p.setInputFiles('#file',[file('Privado.pdf',P.protectedPdf('abc','xyz'))]);const f=p.getByLabel('Contraseña');await f.fill('mal');await btn(p,'Abrir').click();await p.getByText('La contraseña no es correcta.').waitFor();await f.fill('abc');await btn(p,'Abrir').click();await p.waitForSelector('.page.ready');
  await note(p,100,200,'Solo para mí');await saved(p);await p.reload();await started(p);assert.equal(await p.locator('.page').count(),0);
  assert.ok(!await p.evaluate(async()=>{const d=await new Promise(r=>{const q=indexedDB.open('rugal-pdf-studio');q.onsuccess=()=>r(q.result)});const all=await Promise.all(['files','work','meta'].map(s=>new Promise(r=>{const q=d.transaction(s).objectStore(s).getAll();q.onsuccess=()=>r(q.result)})));d.close();return JSON.stringify(all).includes('"abc"')}),'la contraseña no se guarda');
  await f.fill('abc');await btn(p,'Abrir').click();await ready(p);assert.equal(await marks(p),1);const x=await exported(p);assert.equal(reopen(x.bytes).needsPassword(),true);
 },
 async 'dos pestañas: la segunda recibe lo último y la primera deja de editar'(p,ctx){
  await open(p,file('Turno.pdf',P.simple(1)));await btn(p,'Nota').click();await p.mouse.click(...await at(p,100,200));await p.getByLabel('Texto de la nota').fill('A medio escribir');
  const q=await ctx.newPage();await q.goto(server.url);await q.getByText('está abierto en otra pestaña').waitFor();await btn(q,'Usar aquí').click();await ready(q);assert.match(await q.locator('#panel .row').textContent(),/A medio escribir/);assert.ok(await p.locator('#taken').isVisible());
  await btn(p,'Usar aquí').click();await ready(p);assert.ok(await q.locator('#taken').isVisible());
 },
 async 'almacenamiento lleno: lo dice y permite reintentar'(p){
  await open(p,file('Lleno.pdf',P.simple(1)));await saved(p);await p.evaluate(()=>{window.put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=()=>{throw new DOMException('lleno','QuotaExceededError')}});
  await note(p,100,200,'Importante');await p.getByText('No queda espacio en este dispositivo.').waitFor();assert.doesNotMatch(await p.locator('#saved').textContent(),/Guardado/);await shot(p,'sin-espacio');
  await p.evaluate(()=>{IDBObjectStore.prototype.put=window.put});await btn(p,'Reintentar').click();await saved(p);await p.reload();await ready(p);assert.equal(await marks(p),1);
 },
 async 'trae los documentos de la versión anterior sin borrarlos'(p){
  await p.evaluate(async b=>{const d=await new Promise(r=>{const q=indexedDB.open('pci-pdf-studio',1);q.onupgradeneeded=()=>q.result.createObjectStore('documents',{keyPath:'id'});q.onsuccess=()=>r(q.result)});await new Promise(r=>{const t=d.transaction('documents','readwrite');t.objectStore('documents').put({id:'viejo',name:'Antiguo.pdf',bytes:new Uint8Array(b),rows:[{date:'2026-01-02',description:'Papel',deposit:5,debit:0}],bank:true});t.oncomplete=r});d.close()},[...P.simple(2)]);
  await p.reload();await ready(p);assert.equal(await p.getByRole('tab',{name:'Antiguo.pdf'}).count(),1);await btn(p,'Cerrar Antiguo.pdf').click();await p.getByText('Abre un PDF o crea uno nuevo').waitFor();
  await p.reload();await started(p);assert.equal(await p.locator('.tab').count(),0);await btn(p,'Ayuda y licencias').click();const [d]=await Promise.all([p.waitForEvent('download',{timeout:20000}),btn(p,'Descargar movimientos anteriores').click()]);assert.match(await readFile(await d.path(),'utf8'),/"Papel"/);
  assert.equal(await p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('pci-pdf-studio');q.onsuccess=()=>{const g=q.result.transaction('documents').objectStore('documents').count();g.onsuccess=()=>{r(g.result);q.result.close()}}})),1);
 },
 async 'emojis: avisa y permite quitarlos'(p){
  await open(p,file('Emoji.pdf',P.simple(1)));await btn(p,'Nota').click();await p.mouse.click(...await at(p,100,200));await p.getByLabel('Texto de la nota').fill('Listo 😀 año');await btn(p,'Listo').click();await p.getByText('El PDF no puede mostrar este carácter: 😀').waitFor();await shot(p,'emoji');
  await p.reload();await ready(p);await btn(p,'Exportar').click();await p.getByText('Corrige esta nota antes de exportar.').waitFor();await btn(p,'Quitarlo').click();await p.waitForSelector('.note-edit',{state:'detached'});assert.match(text((await exported(p)).bytes),/Listo +año/);
 },
 async 'archivo que no es PDF, repetido y firmado'(p){
  await p.setInputFiles('#file',[file('foto.pdf',Buffer.from('hola'))]);await p.getByText('foto.pdf: no es un PDF que se pueda leer.').waitFor();assert.equal(await p.locator('.tab').count(),0);
  const s=P.signed();await open(p,file('Firmado.pdf',s));await p.getByText('tiene una firma digital').waitFor();await p.setInputFiles('#file',[file('Copia.pdf',s)]);await p.getByText('ya estaba abierto').waitFor();assert.equal(await p.locator('.tab').count(),1);
  await note(p,100,200,'x');assert.match((await exported(p)).body,/deja de ser válida/);
 },
 async 'motor de respaldo: solo lectura y avisado'(p,ctx){
  await ctx.route('**/engine/mupdf-engine.mjs',r=>r.fulfill({contentType:'text/javascript',body:"export class MupdfEngine{async open(){throw Object.assign(Error('no'),{code:'invalid'})}close(){}}"}));
  await p.reload();await started(p);await open(p,file('Raro.pdf',P.simple(2)));await p.getByText('Se muestra con el de respaldo').waitFor();assert.ok(await btn(p,'Nota').isDisabled());assert.ok(await p.getByRole('tab',{name:'Conciliar'}).isDisabled());
 },
 async 'documento de 600 páginas'(p){
  await open(p,file('Largo.pdf',P.simple(600)));await p.locator('#thumbs .thumb').nth(8).click();await p.waitForFunction(()=>document.querySelector('#place').textContent==='Página 9 de 600');await p.locator('#stage').focus();await p.keyboard.press('End');await p.waitForFunction(()=>document.querySelector('#place').textContent==='Página 600 de 600');await p.waitForFunction(()=>document.querySelector('.page[data-src="599"]').classList.contains('ready'));
  assert.ok(await p.evaluate(()=>[...document.querySelectorAll('.page canvas')].filter(c=>c.width).length)<12,'solo dibuja lo visible');
 },
 async 'teclado y tema oscuro'(p){
  await open(p,file('Teclado.pdf',P.simple(1)));await note(p,100,200,'Mover con flechas');await btn(p,'Mover').click();await p.locator('#panel .row').click();const f=p.locator('.frame');const a=await f.boundingBox();for(let i=0;i<9;i++)await p.keyboard.press('Shift+ArrowRight');const s=await p.evaluate(()=>+getComputedStyle(document.querySelector('#pages')).getPropertyValue('--s'));await p.waitForFunction(x=>Math.abs(document.querySelector('.frame')?.getBoundingClientRect().x-x)<3,a.x+90*s);
  await p.keyboard.press('Control+z');await p.waitForFunction(x=>Math.abs(document.querySelector('.frame')?.getBoundingClientRect().x-x)<2,a.x);await btn(p,'Cambiar entre tema claro y oscuro').click();await shot(p,'oscuro');await p.reload();await ready(p);assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),'dark');
 },
 async 'teléfono: tocar, escribir, dibujar y exportar'(p){
  await open(p,file('Telefono.pdf',P.build(['Pagina para el telefono','Segunda'])));assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
  const small=await p.evaluate(()=>[...document.querySelectorAll('button,select')].filter(b=>b.offsetParent).map(b=>[b.getAttribute('aria-label')||b.textContent,b.getBoundingClientRect()]).filter(([,r])=>r.height<47.5||r.width<47.5).map(([n,r])=>`${n} ${Math.round(r.width)}x${Math.round(r.height)}`));assert.deepEqual(small,[]);
  await btn(p,'Nota').tap();await p.touchscreen.tap(...await at(p,120,200));await p.getByLabel('Texto de la nota').fill('Desde el telefono');const px=await p.getByLabel('Texto de la nota').evaluate(e=>parseFloat(getComputedStyle(e).fontSize));assert.ok(px>=13.9,'letra legible al escribir: '+px);await shot(p,'telefono-nota');await btn(p,'Listo').tap();await p.waitForSelector('.note-edit',{state:'detached'});
  await btn(p,'Lápiz').tap();const c=await p.context().newCDPSession(p),[x,y]=await at(p,150,400),touch=(type,x,y)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]});await touch('touchStart',x,y);for(let i=1;i<9;i++)await touch('touchMove',x+i*14,y+i*6);await touch('touchEnd');
  await btn(p,'Buscar').tap();await p.locator('#find').waitFor();await btn(p,'Marcas').tap();await p.waitForFunction(()=>document.querySelectorAll('#panel .list .row').length===2);await shot(p,'telefono-marcas');await btn(p,'Cerrar panel').tap();await btn(p,'Mover').tap();await shot(p,'telefono');
  await mode(p,'Páginas');await shot(p,'telefono-paginas');await mode(p,'Revisar');const out=await exported(p);assert.equal(reopen(out.bytes).loadPage(0).getAnnotations().length,2);
 },
 async 'teléfono: conciliar'(p){await open(p,file('Banco.pdf',P.statement()));await mode(p,'Conciliar');await p.getByText('Los saldos cuadran.').waitFor();await shot(p,'telefono-conciliar');assert.equal(await p.evaluate(()=>document.querySelector('.content').scrollWidth<=document.querySelector('.content').clientWidth),true)},
};
T['cerrar un PDF recién abierto no lo deja guardado']=async p=>{
 // Guardado lento: se cierra antes de que termine.
 await p.evaluate(()=>Object.defineProperty(IDBTransaction.prototype,'oncomplete',{set(f){this.addEventListener('complete',()=>setTimeout(f,700))}}));
 await p.setInputFiles('#file',[file('Fugaz.pdf',P.simple(1))]);await btn(p,'Cerrar Fugaz.pdf').click();await p.getByText('Abre un PDF o crea uno nuevo').waitFor();await p.waitForTimeout(1500);await p.reload();await started(p);assert.equal(await p.locator('.tab').count(),0);
};
T['recargar nada más escribir no pierde la nota']=async p=>{
 await open(p,file('Prisa.pdf',P.simple(1)));await saved(p);
 for(let i=1;i<4;i++){await btn(p,'Nota').click();await p.mouse.click(...await at(p,80,120*i));await p.getByLabel('Texto de la nota').fill('Nota '+i);await p.reload();await ready(p);assert.equal(await marks(p),i)}
};
T['sin conexión: abre, edita y exporta']=async(p,ctx)=>{
 await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await started(p);assert.ok(await p.evaluate(()=>!!navigator.serviceWorker.controller));await ctx.setOffline(true);await p.reload();await started(p);
 await open(p,file('Avion.pdf',P.simple(2)));await note(p,100,200,'Sin red');assert.match(text((await exported(p)).bytes),/Sin red/);
};
Object.assign(T,{
 async 'editar: texto nuevo con estilo, mover, girar y duplicar'(p){
  await open(p,file('Carta.pdf',P.simple(1)));await mode(p,'Editar');await btn(p,'Texto').click();await p.mouse.click(...await at(p,100,300));await p.keyboard.type('Acta número 7');await btn(p,'Negrita').click();await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await p.locator('.frame.object').waitFor();
  const x=()=>p.getByLabel('Izquierda',{exact:true}).inputValue().then(Number),before=await x();await p.keyboard.press('Shift+ArrowRight');await p.waitForFunction(v=>+document.querySelector('input[aria-label=Izquierda]').value>v+3,before);
  const f=p.locator('.frame.object'),a=await f.boundingBox();await drag(p,[a.x+30,a.y+a.height/2],[a.x+130,a.y+a.height/2+90]);await quiet(p);const b=await f.boundingBox();assert.ok(Math.abs(b.x-a.x-100)<7&&Math.abs(b.y-a.y-90)<7,JSON.stringify([a,b]));
  await btn(p,'Deshacer').click();await quiet(p);assert.ok(Math.abs((await f.boundingBox()).x-a.x)<2,'todo el arrastre es un solo paso');await btn(p,'Rehacer').click();
  await p.getByLabel('Ángulo').fill('90');await p.keyboard.press('Enter');await quiet(p);const c=await f.boundingBox();assert.ok(c.height>c.width*2);await p.keyboard.press('Control+d');await quiet(p);assert.equal(await layers(p),2);await shot(p,'editar-texto');
  await saved(p);await p.reload();await ready(p);await mode(p,'Editar');assert.equal(await layers(p),2);const out=await exported(p);assert.equal((text(out.bytes).match(/Acta número 7/g)??[]).length,2);
 },
 async 'editar: cambia un texto que ya estaba en el PDF'(p){
  await open(p,file('Oficio.pdf',P.build(['Inspector asignado: Ana Ruiz','Otra'])));await mode(p,'Editar');await p.mouse.click(...await at(p,130,68));await p.getByText('Texto del PDF: «Inspector asignado: Ana Ruiz»').waitFor();await shot(p,'texto-del-pdf');await btn(p,'Editar texto').click();
  const t=p.getByLabel('Texto',{exact:true}).and(p.locator('.rich'));await t.waitFor();assert.equal(await t.innerText(),'Inspector asignado: Ana Ruiz');await t.fill('Inspector asignado: Luis Paz');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});
  const out=text((await exported(p)).bytes);assert.match(out,/Luis Paz/);assert.doesNotMatch(out,/Ana Ruiz/);await btn(p,'Deshacer').click();await btn(p,'Deshacer').click();assert.match(text((await exported(p)).bytes),/Ana Ruiz/);
 },
 async 'editar: PDF hecho con un navegador, línea y párrafo con su propia fuente'(p,ctx){
  const w=await ctx.newPage();await w.setContent('<style>body{font:15px Georgia}p{width:300px}</style><h1>Acta de reunión</h1><p>El comité revisó las cuentas del año y acordó volver a reunirse en otoño para decidir el presupuesto común.</p>');const src=await w.pdf({format:'Letter'});await w.close();
  await open(p,file('Navegador.pdf',src));await mode(p,'Editar');const d=reopen(src).loadPage(0),[q]=d.search('comité')[0],y=(q[1]+q[7])/2;await p.mouse.click(...await at(p,(q[0]+q[2])/2,y));await btn(p,'Editar todo el párrafo').click();const t=p.locator('.note-edit .rich');await t.waitFor();const all=await t.innerText();assert.match(all,/^El comité revisó .* presupuesto común\.$/);
  await t.fill(all.replace('otoño','enero'));await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await quiet(p);assert.equal(await p.getByText('La fuente original de este PDF').count(),0,'usa la fuente original');assert.match(await p.getByLabel('Fuente',{exact:true}).evaluate(e=>e.selectedOptions[0].textContent),/^Original: /);await shot(p,'parrafo');
  const out=text((await exported(p)).bytes).replace(/\s+/g,' ');assert.match(out,/reunirse en enero para decidir/);assert.match(out,/Acta de reunión/);assert.doesNotMatch(out,/otoño/);
 },
 async 'editar: un párrafo del PDF conserva la negrita y los colores de sus palabras'(p,ctx){
  const w=await ctx.newPage();await w.setContent('<style>body{font:15px Georgia}p{width:300px}b{color:#c02020}</style><p>El pago vence el <b>lunes 14</b> y se hace en la oficina central antes de las cinco de la tarde.</p>');const src=await w.pdf({format:'Letter'});await w.close();
  await open(p,file('Negrita.pdf',src));await mode(p,'Editar');const [q]=reopen(src).loadPage(0).search('oficina')[0];await p.mouse.click(...await at(p,(q[0]+q[2])/2,(q[1]+q[7])/2));await btn(p,'Editar todo el párrafo').click();const t=p.locator('.note-edit .rich');await t.waitFor();
  await p.keyboard.press('Control+End');await p.keyboard.type(' Gracias.');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await quiet(p);await shot(p,'parrafo-negrita');
  const out=await exported(p),l=[];assert.match(text(out.bytes).replace(/\s+/g,' '),/El pago vence el lunes 14 y se hace .* tarde\. Gracias\./);reopen(out.bytes).loadPage(0).toStructuredText('preserve-spans').walk({onChar(c,o,f,s,quad,color){if(c.trim())l.push([c,f.isBold(),color])}});assert.equal(l.filter(x=>x[1]).map(x=>x[0]).join(''),'lunes14');assert.ok(l.filter(x=>x[1]).every(x=>x[2][0]>.6&&x[2][1]<.3),JSON.stringify(l.find(x=>x[1])));
 },
 async 'editar: imagen, doblar, recortar, reemplazar y volver a editarla'(p){
  await open(p,file('Foto.pdf',P.simple(1)));await mode(p,'Editar');await choose(p,()=>btn(p,'Imagen').click(),photo());const f=p.locator('.frame.object');await f.waitFor();await quiet(p);
  let out=await exported(p),box=await p.evaluate(()=>['Izquierda','Arriba','Ancho','Alto'].map(l=>+document.querySelector('input[aria-label="'+l+'"]').value*72/25.4));const [x,y,w,h]=box;assert.ok(near(pixel(out.bytes,x+w*.2,y+h/2),RED)&&near(pixel(out.bytes,x+w*.8,y+h/2),BLUE));
  await btn(p,'Doblez').click();await p.getByLabel('Cuánto se dobla').fill('70');await p.waitForTimeout(500);await shot(p,'doblar');out=await exported(p);assert.ok(near(pixel(out.bytes,x+w*.05,y+h/2),[255,255,255])&&near(pixel(out.bytes,x+w*.25,y+2),[255,255,255]),'la hoja doblada se estrecha y se aleja');assert.ok(!near(pixel(out.bytes,x+w*.3,y+h/2),[255,255,255]));
  await btn(p,'Plana').click();await btn(p,'Recortar').click();const g=await p.locator('.grip[data-h="c-1,0"]').boundingBox(),b=await f.boundingBox();await drag(p,[g.x+6,g.y+9],[b.x+b.width/2,g.y+9]);await quiet(p);await btn(p,'Recortar').click();
  out=await exported(p);assert.ok(near(pixel(out.bytes,x+w*.2,y+h/2),[255,255,255]),'lo recortado no está');assert.ok(near(pixel(out.bytes,x+w*.8,y+h/2),BLUE));
  await choose(p,()=>btn(p,'Reemplazar').click(),photo(200,200,true));await quiet(p);await saved(p);
  // La copia se abre otra vez y su imagen se puede sacar para editarla.
  await p.setInputFiles('#file',[file('Otra vez.pdf',out.bytes)]);await p.waitForSelector('.page.ready');await quiet(p);
 },
 async 'páginas: insertar, duplicar, mover, extraer y dividir'(p){
  await open(p,file('Libro.pdf',P.simple(3)));await mode(p,'Páginas');const t=p.locator('#grid .thumb');await t.nth(0).click();await btn(p,'Insertar páginas').click();await btn(p,'Insertar en blanco').click();await p.waitForFunction(()=>document.querySelectorAll('#grid .thumb').length===4);
  await choose(p,async()=>{await btn(p,'Insertar páginas').click();await btn(p,'Desde un PDF').click()},file('Anexo.pdf',P.build(['Anexo uno','Anexo dos'])));await p.waitForFunction(()=>document.querySelectorAll('#grid .thumb').length===6);await quiet(p);await shot(p,'paginas-insertar');
  await btn(p,'Mover antes').click();await quiet(p);const names=b=>{const d=reopen(b);return Array.from({length:d.countPages()},(_,i)=>d.loadPage(i).toStructuredText().asText().trim())};
  let out=await exported(p);assert.deepEqual(names(out.bytes),['Pagina 1 de prueba','Anexo uno','Anexo dos','','Pagina 2 de prueba','Pagina 3 de prueba']);
  await btn(p,'Duplicar').click();await p.waitForFunction(()=>document.querySelectorAll('#grid .thumb').length===8);await t.nth(0).dragTo(t.nth(3),{targetPosition:{x:100,y:90}});await quiet(p);out=await exported(p);assert.equal(names(out.bytes)[0],'Anexo uno');
  await btn(p,'Elegir todas').click();await btn(p,'Quitar selección').click();await t.nth(0).click();await t.nth(1).click();const x=await got(p,()=>btn(p,'Extraer a otro PDF').click());assert.equal(x.name,'Libro-paginas-1-2.pdf');assert.equal(names(x.bytes).length,2);
  await btn(p,'Dividir el documento').click();await p.getByLabel('Páginas por archivo').fill('3');const z=await got(p,()=>btn(p,'Dividir').click()),parts=zipped(z.bytes);assert.deepEqual(Object.keys(parts),['Libro-1.pdf','Libro-2.pdf','Libro-3.pdf']);assert.deepEqual(Object.values(parts).map(b=>reopen(b).countPages()),[3,3,2]);
  await saved(p);await p.reload();await ready(p);await mode(p,'Páginas');assert.equal(await t.count(),8);
 },
 async 'marca de agua: datos, plantilla, a todos y copias controladas'(p){
  await open(p,file('Plano.pdf',P.simple(2)),file('Segundo.pdf',P.build(['Otro documento'])));await p.getByRole('tab',{name:'Plano.pdf'}).click();await quiet(p);await mode(p,'Marca de agua');await btn(p,'Texto').click();await p.getByLabel('Texto de la marca').fill('RESERVADO {pagina}/{total}');await p.getByLabel('Repetir en toda la página').check();await quiet(p);await shot(p,'marca-de-agua');
  let out=await exported(p);assert.match(text(out.bytes,1),/RESERVADO 2\/2/);await btn(p,'Guardar como plantilla').click();await p.getByLabel('Nombre de la plantilla').fill('Reservado');await btn(p,'Guardar').click();await btn(p,'Aplicar a todos los abiertos').click();await p.getByText('1 documento actualizado').waitFor();
  await btn(p,'Código QR').click();await quiet(p);await btn(p,'Copias controladas').click();await p.getByText('todas las copias serían iguales').waitFor();await btn(p,'Entendido').click();await p.getByLabel('Contenido del QR').fill('{copia} {nombre}');await quiet(p);
  await btn(p,'Copias controladas').click();await p.getByLabel('Un nombre por línea').fill('Ana Ruiz\nLuis Paz');const z=zipped((await got(p,()=>btn(p,'Crear copias').click())).bytes);assert.deepEqual(Object.keys(z),['Plano - 001 Ana Ruiz.pdf','Plano - 002 Luis Paz.pdf','registro.csv']);assert.notDeepEqual(z['Plano - 001 Ana Ruiz.pdf'],z['Plano - 002 Luis Paz.pdf']);
  const {createHash}=await import('node:crypto');assert.ok(z['registro.csv'].toString().includes(createHash('sha256').update(z['Plano - 001 Ana Ruiz.pdf']).digest('hex')));
  await p.getByRole('tab',{name:'Segundo.pdf'}).click();await quiet(p);out=await exported(p);assert.match(text(out.bytes),/RESERVADO 1\/1/);await saved(p);await p.reload();await ready(p);await mode(p,'Marca de agua');await btn(p,'Reservado').click();await quiet(p);assert.equal(await p.locator('#panel .list .row',{hasText:/RESERVADO \{/}).count(),2);
 },
 async 'evidencia: censura, folios, historial e informe'(p){
  await open(p,file('Caso.pdf',P.build(['Testigo: Marta Gil, tel. 555-0101','Declara Marta Gil','Sin nombres'])));await mode(p,'Evidencia');await p.getByLabel('Texto que hay que censurar').fill('Marta Gil');await btn(p,'Censurar todo').click();await p.getByText('2 apariciones marcadas en 2 páginas.').waitFor();
  await btn(p,'Censurar zona').click();await drag(p,await at(p,240,55),await at(p,330,80));await p.waitForFunction(()=>document.querySelectorAll('#panel .few .row').length===3);await p.getByLabel('Numerar cada página').check();await p.getByLabel('Prefijo').fill('EXP-');await quiet(p);await shot(p,'evidencia');
  await btn(p,'Ver el original').click();await p.getByText('Estás viendo el original').waitFor();assert.ok(await btn(p,'Censurar zona').isDisabled());await btn(p,'Volver a la copia').first().click();
  await btn(p,'Exportar copia con informe').click();await p.getByText('Copia e informe listos').waitFor();const z=zipped((await got(p,()=>btn(p,'Descargar ZIP').click())).bytes);assert.deepEqual(Object.keys(z),['Caso-editado.pdf','informe.pdf','huellas-sha256.txt']);
  const copy=z['Caso-editado.pdf'],all=[0,1,2].map(i=>text(copy,i)).join('\n');assert.doesNotMatch(all,/Marta|Gil|0101/);assert.match(all,/Testigo/);assert.match(all,/EXP-0003/);assert.ok(!copy.toString('latin1').includes('Marta'));
  const {createHash}=await import('node:crypto'),d=reopen(z['informe.pdf']),info=Array.from({length:d.countPages()},(_,i)=>d.loadPage(i).toStructuredText().asText()).join('\n');assert.ok(info.replace(/\s/g,'').includes(createHash('sha256').update(copy).digest('hex')));assert.match(info,/3 censuras en las páginas 1 y 2/);assert.match(info,/la cadena cuadraba/);assert.doesNotMatch(info,/Marta/);
  if(shots){const {writeFile}=await import('node:fs/promises');await writeFile(shots+'/informe.png',d.loadPage(0).toPixmap([1.4,0,0,1.4,0,0],P.mupdf.ColorSpace.DeviceRGB,false).asPNG())}
 },
 async 'editar en una página girada: recto a la vista y en la copia'(p){
  await open(p,file('Girado.pdf',P.simple(1)));await mode(p,'Páginas');await p.locator('#grid .thumb').click();await btn(p,'Girar a la derecha').click();await mode(p,'Editar');await p.waitForSelector('.page.ready');await quiet(p);
  await btn(p,'Texto').click();await p.mouse.click(...await at(p,300,200));await p.keyboard.type('Texto derecho');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await quiet(p);let b=await p.locator('.frame.object').boundingBox();assert.ok(b.width>b.height*3,JSON.stringify(b));assert.equal(await p.getByLabel('Ángulo').inputValue(),'0');
  const s=await p.evaluate(()=>+getComputedStyle(document.querySelector('#pages')).getPropertyValue('--s'));assert.ok(Math.abs((await p.getByLabel('Izquierda',{exact:true}).inputValue())*72/25.4-300)<3);
  await choose(p,()=>btn(p,'Imagen').click(),photo());await quiet(p);b=await p.locator('.frame.object').boundingBox();assert.ok(Math.abs(b.width/b.height-2)<.05);const g=await p.locator('.grip[data-h="s1,1"]').boundingBox();await drag(p,[g.x+6,g.y+6],[g.x-94,g.y-44]);await quiet(p);const c=await p.locator('.frame.object').boundingBox();assert.ok(Math.abs(c.x-b.x)<2&&Math.abs(c.y-b.y)<2&&c.width<b.width-20&&Math.abs(c.width/c.height-2)<.05,JSON.stringify([b,c]));
  const o=await p.locator('.page').boundingBox(),out=await exported(p);assert.ok(near(pixel(out.bytes,(c.x-o.x+c.width*.2)/s,(c.y-o.y+c.height/2)/s),RED));assert.match(text(out.bytes),/Texto derecho/);await shot(p,'girada');
 },
 async 'editar: perspectiva, malla, pegar, capas y formas'(p){
  await open(p,file('Taller.pdf',P.simple(1)));await mode(p,'Editar');
  await p.evaluate(async b64=>{const t=new DataTransfer();t.items.add(new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'captura.png',{type:'image/png'}));document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:t,bubbles:true}))},photo(200,200,true).buffer.toString('base64'));const f=p.locator('.frame.object');await f.waitFor();await quiet(p);
  await btn(p,'Perspectiva').click();await quiet(p);const a=await f.boundingBox(),g=await p.locator('.grip[data-h=w1]').boundingBox();await drag(p,[g.x+7,g.y+7],[g.x+7-a.width*.3,g.y+7+a.height*.3]);await quiet(p);
  const o=await p.locator('.page').boundingBox(),s=await p.evaluate(()=>+getComputedStyle(document.querySelector('#pages')).getPropertyValue('--s')),px=(b,u,v)=>pixel(b,(a.x-o.x+a.width*u)/s,(a.y-o.y+a.height*v)/s);let out=await exported(p);assert.ok(near(px(out.bytes,.95,.1),[255,255,255]),'esquina movida');assert.ok(near(px(out.bytes,.1,.5),RED)&&near(px(out.bytes,.85,.9),BLUE),'el resto sigue en su sitio');await shot(p,'perspectiva');
  await btn(p,'Malla').click();await quiet(p);assert.equal(await p.locator('.dot-grip').count(),9);await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await btn(p,'Elipse').click();await drag(p,await at(p,60,250),await at(p,180,330));await quiet(p);await btn(p,'Relleno verde').click();await btn(p,'Flecha').click();await drag(p,await at(p,400,330),await at(p,520,280));await quiet(p);assert.equal(await layers(p),3);
  await p.locator('#panel .row',{hasText:'Elipse'}).click();await btn(p,'Propiedades').first().click();await btn(p,'Enviar al fondo').click();await quiet(p);await btn(p,'Capas').click();assert.equal(await p.locator('#panel .list .row').last().textContent(),'Elipse');await p.keyboard.press('Delete');await quiet(p);assert.equal(await p.locator('#panel .list .row').count(),2);await btn(p,'Deshacer').click();await quiet(p);
  out=await exported(p);assert.ok(near(pixel(out.bytes,120,290),[31,138,76]));await shot(p,'formas');
 },
 async 'conserva lo guardado con la versión 1.0'(p){
  await p.route('**/favicon.ico',r=>r.fulfill({status:204}));await p.goto(server.url+'manifest.webmanifest');await p.evaluate(async b=>{const end=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=no});await end(indexedDB.deleteDatabase('rugal-pdf-studio'));const o=indexedDB.open('rugal-pdf-studio',1);o.onupgradeneeded=()=>['files','work','meta'].forEach(n=>o.result.createObjectStore(n,{keyPath:'id'}));const d=await end(o),t=d.transaction(['files','work'],'readwrite');
   t.objectStore('files').put({id:'v1',name:'De antes.pdf',blob:new Blob([new Uint8Array(b)],{type:'application/pdf'}),sha256:'ab'.repeat(32),added:1});t.objectStore('work').put({id:'v1',edits:{pages:[{src:1,rot:0},{src:0,rot:90}],marks:[{id:'n1',type:'note',page:1,x:100,y:200,w:180,rot:0,text:'Nota antigua',color:'#fff2a9',size:12,at:1}],replacements:[],notes:{}}});await new Promise(r=>{t.oncomplete=r});d.close()},[...P.simple(2)]);
  await p.goto(server.url);await ready(p);assert.equal(await marks(p),1);await mode(p,'Editar');await btn(p,'Texto').click();await p.mouse.click(...await at(p,100,300));await p.keyboard.type('Encima');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await saved(p);await p.reload();await ready(p);const out=await exported(p);assert.match(text(out.bytes),/Nota antigua/);assert.match(text(out.bytes),/Encima/);
 },
 async 'fractal cifrado: variaciones, clave, exportar y leerlo de la copia'(p){
  await open(p,file('Contrato.pdf',P.simple(2)));await mode(p,'Marca de agua');await btn(p,'Fractal cifrado').click();await p.locator('.variant').nth(5).waitFor();const look=()=>p.locator('.variant canvas').nth(1).evaluate(c=>c.toDataURL());
  const one=await look();await btn(p,'Escarcha').click();await quiet(p);assert.notEqual(await look(),one);await btn(p,'Crear otras variaciones').click();await p.locator('.variant').nth(3).click();await p.waitForFunction(()=>document.querySelectorAll('.variant')[3].getAttribute('aria-pressed')==='true');
  await p.getByLabel('Mensaje cifrado',{exact:true}).fill('Entregado a Ana {pagina}');await p.getByText('es el mismo en todas las páginas').waitFor();await p.getByLabel('Mensaje cifrado',{exact:true}).fill('Entregado a Ana, ñ €, {archivo}');await quiet(p);await shot(p,'fractal');
  await btn(p,'Exportar').click();await p.getByLabel('Clave del fractal',{exact:true}).fill('corta');await p.getByLabel('Repite la clave').fill('corta');await btn(p,'Usar esta clave').click();await p.getByText('al menos 8 caracteres').waitFor();await btn(p,'Crear una clave segura').click();const key=await p.getByLabel('Clave del fractal',{exact:true}).inputValue();assert.match(key,/^([A-Z2-9]{4}-){5}/);await shot(p,'fractal-clave');await btn(p,'Usar esta clave').click();
  await p.getByText('El mensaje cifrado del fractal está dentro').waitFor();assert.equal(await p.getByText('no se lee bien en el dibujo').count(),0);const out=await got(p,()=>btn(p,'Descargar').click());assert.ok(!out.bytes.toString('latin1').includes('Entregado'));await saved(p);
  const kept=await p.evaluate(async k=>{const d=await new Promise(r=>{const o=indexedDB.open('rugal-pdf-studio');o.onsuccess=()=>r(o.result)}),all=[];for(const n of d.objectStoreNames)all.push(await new Promise(r=>{const q=d.transaction(n).objectStore(n).getAll();q.onsuccess=()=>r(q.result)}));d.close();return JSON.stringify(all).includes(k)||JSON.stringify({...localStorage}).includes(k)},key);assert.equal(kept,false,'la clave no se guarda');
  // Otra persona, sin la clave en memoria, abre la copia.
  await p.reload();await ready(p);await p.setInputFiles('#file',[file('Recibido.pdf',out.bytes)]);await p.getByRole('tab',{name:'Recibido.pdf'}).waitFor();await p.waitForSelector('.page.ready');await mode(p,'Marca de agua');await btn(p,'Leer fractal').click();await p.getByLabel('Clave',{exact:true}).fill('no es esta');await btn(p,'Leer').last().click();await p.getByText('La clave no es esa').waitFor();
  await p.getByLabel('Clave',{exact:true}).fill(key);await btn(p,'Leer').last().click();await p.getByText('Entregado a Ana, ñ €, Contrato',{exact:true}).waitFor();await p.getByText('Auténtico').waitFor();await shot(p,'fractal-leido');await btn(p,'Cerrar').last().click();
  await p.getByRole('tab',{name:'Contrato.pdf'}).click();await quiet(p);await mode(p,'Marca de agua');assert.equal(await p.getByLabel('Mensaje cifrado',{exact:true}).inputValue(),'Entregado a Ana, ñ €, {archivo}');await btn(p,'Leer fractal').click();await p.getByText('no lleva ningún mensaje cifrado').waitFor();
 },
 async 'fractal: copias controladas, plantilla y solo dibujo'(p){
  await open(p,file('Plan.pdf',P.simple(1)));await mode(p,'Marca de agua');await btn(p,'Fractal cifrado').click();await p.getByLabel('Mensaje cifrado',{exact:true}).fill('{copia} {nombre}');await btn(p,'Guardar como plantilla').click();await p.getByLabel('Nombre de la plantilla').fill('Mi fractal');await btn(p,'Guardar').click();
  await btn(p,'Copias controladas').click();await p.getByLabel('Un nombre por línea').fill('Ana Ruiz\nLuis Paz');await btn(p,'Crear copias').click();await p.getByLabel('Clave del fractal',{exact:true}).fill('clave-larga-1');await p.getByLabel('Repite la clave').fill('clave-larga-1');const z=zipped((await got(p,()=>btn(p,'Usar esta clave').click())).bytes),pdfs=Object.entries(z).filter(([n])=>n.endsWith('.pdf'));assert.equal(pdfs.length,2);
  const seal=b=>{const d=reopen(b);for(let i=1;i<d.countObjects();i++){const o=d.newIndirect(i);if(o.isStream()&&o.get('RugalSello').isString())return o.get('RugalSello').asString()}},{unlock,sealKey,saltOf}=await import('../dist/js/seal.mjs');
  for(const [i,who] of ['001 Ana Ruiz','002 Luis Paz'].entries()){const d=seal(pdfs[i][1]);assert.equal(await unlock(d,await sealKey('clave-larga-1',saltOf(d))),who)}
  await p.getByLabel('Mensaje cifrado',{exact:true}).fill('');await quiet(p);assert.equal(await p.getByLabel('Código en el centro, para leerlo en papel').count(),0);const out=await exported(p);assert.equal(seal(out.bytes),undefined);
  await saved(p);await p.reload();await ready(p);await mode(p,'Marca de agua');await btn(p,'Mi fractal').click();await quiet(p);assert.equal(await p.locator('#panel .list .row',{hasText:'Fractal cifrado'}).count(),1);
 },
 async 'teléfono: fractal cifrado'(p){
  await open(p,file('Movil.pdf',P.simple(1)));await mode(p,'Marca de agua');await btn(p,'Fractal cifrado').tap();await p.locator('.variant').nth(5).waitFor();await quiet(p);await shot(p,'telefono-fractal');assert.equal(await p.evaluate(()=>document.querySelector('.content').scrollWidth<=document.querySelector('.content').clientWidth),true);
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#panel button,#panel select,#options button')].filter(b=>b.offsetParent).map(b=>[b.getAttribute('aria-label')||b.textContent,b.getBoundingClientRect()]).filter(([,r])=>r.height<47.5||r.width<47.5).map(([n])=>n)),[]);
 },
 async 'editar: negrita en una palabra, párrafos, deshacer y elegir varios'(p){
  await open(p,file('Formato.pdf',P.simple(1)));await mode(p,'Editar');await btn(p,'Texto').click();await p.mouse.click(...await at(p,100,300));await p.keyboard.type('uno dos tres');for(let i=0;i<5;i++)await p.keyboard.press('ArrowLeft');for(let i=0;i<3;i++)await p.keyboard.press('Shift+ArrowLeft');await btn(p,'Negrita').click();
  const bold=()=>p.locator('.rich span').evaluateAll(l=>l.filter(s=>s.style.fontWeight==='700').map(s=>s.textContent).join('|'));assert.equal(await bold(),'dos');await p.keyboard.press('Control+z');assert.equal(await bold(),'');await p.keyboard.press('Control+y');assert.equal(await bold(),'dos');
  await p.keyboard.press('End');await p.keyboard.press('Enter');await p.keyboard.type('segundo');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await quiet(p);await shot(p,'formato');
  await btn(p,'Cuadro').click();await drag(p,await at(p,260,300),await at(p,330,340));await quiet(p);await p.locator('.frame.of-rect').waitFor();await drag(p,await at(p,60,270),await at(p,350,370));await p.getByText('2 objetos elegidos').waitFor();const y=async()=>(await p.locator('.frame.member').evaluateAll(l=>l.map(e=>Math.round(e.getBoundingClientRect().y)))),a=await y();await p.keyboard.press('Shift+ArrowDown');await quiet(p);assert.ok((await y()).every((v,i)=>v>a[i]+8));
  await saved(p);await p.reload();await ready(p);const out=await exported(p);assert.match(text(out.bytes),/uno dos tres\s+segundo/);const names=[];reopen(out.bytes).loadPage(0).toStructuredText('preserve-spans').walk({onChar(c,o,f){names.push([c,f.isBold()])}});assert.equal(names.filter(x=>x[1]).map(x=>x[0]).join(''),'dos');
 },
 async 'editar: tabla, estilos, capas y alinear'(p){
  await open(p,file('Tabla.pdf',P.simple(1)));await mode(p,'Editar');await btn(p,'Tabla').click();await p.mouse.click(...await at(p,72,200));await p.locator('.note-edit').waitFor();for(const t of ['Concepto','Cantidad','Importe','Diseño','2','450']){await p.keyboard.type(t);await p.keyboard.press('Tab')}
  await btn(p,'Añadir fila debajo').click();await p.locator('.note-edit').waitFor();await p.keyboard.type('Fila añadida');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await quiet(p);
  const title=async(t,y)=>{await btn(p,'Texto').click();await p.mouse.click(...await at(p,72,y));await p.locator('.note-edit').waitFor();await p.keyboard.type(t);await p.locator('#options').getByLabel('Estilo',{exact:true}).selectOption('h1');await quiet(p);await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await quiet(p)};await title('Primer título',100);await title('Segundo título',140);
  // Cambiar el estilo alcanza a los dos títulos, y se deshace de una vez.
  await p.getByLabel('Tamaño de letra').fill('30');await p.getByLabel('Tamaño de letra').press('Enter');await btn(p,'Actualizar el estilo').click();await p.getByText('Estilo actualizado').waitFor();await quiet(p);await btn(p,'Capas').click();await btn(p,'Subir una capa').waitFor();const row=n=>p.locator('#panel .layer-row .row').filter({hasText:n});await row('Primer título').click();assert.equal(await p.getByLabel('Tamaño de letra').inputValue(),'30');await btn(p,'Deshacer').click();await row('Primer título').click();assert.equal(await p.getByLabel('Tamaño de letra').inputValue(),'20');await btn(p,'Rehacer').click();
  await btn(p,'Ocultar: Segundo título').click();await btn(p,'Bloquear: Primer título').click();await quiet(p);await p.mouse.click(...await at(p,90,115));await quiet(p);await shot(p,'tabla-capas');await row('Primer título').click();await btn(p,'Desbloquear: Primer título').click();await p.locator('#panel').getByRole('button',{name:'Propiedades',exact:true}).click();await btn(p,'Al centro de la página, a lo ancho').click();await quiet(p);const f=await p.locator('.frame.object').boundingBox(),pg=await p.locator('.page').first().boundingBox();assert.ok(Math.abs(f.x+f.width/2-pg.x-pg.width/2)<3);
  await saved(p);await p.reload();await ready(p);await btn(p,'Exportar').click();await p.getByText('1 capa oculta no está en la copia').waitFor();const out=await got(p,()=>btn(p,'Descargar').click()),t=text(out.bytes);assert.match(t,/Primer título/);assert.doesNotMatch(t,/Segundo título/);assert.match(t,/Concepto\s+Cantidad\s+Importe\s+Diseño\s+2\s+450\s+Fila añadida/);
 },
 async 'redactar: escribir, dar formato, deshacer, tabla, salto e imagen'(p){
  await open(p,file('Base.pdf',P.simple(1)));await mode(p,'Redactar');await btn(p,'Empezar a escribir').click();const rich=p.locator('.sheet>.rich'),style=v=>p.locator('#options').getByLabel('Estilo',{exact:true}).selectOption(v),lines=()=>rich.locator(':scope>p').evaluateAll(l=>l.map(x=>x.textContent.replaceAll('\u200b','')));await rich.waitFor();
  await style('title');await p.keyboard.type('Acta de prueba');await p.keyboard.press('Enter');await p.keyboard.type('Hola mundo');await p.keyboard.press('Control+Shift+ArrowLeft');await p.keyboard.press('Control+b');assert.equal(await rich.locator('p').nth(1).locator('span').last().evaluate(e=>[e.textContent,e.style.fontWeight].join()),'mundo,700');
  await p.keyboard.press('End');await p.keyboard.press('Enter');await style('h1');await p.keyboard.type('Sección');await p.keyboard.press('Enter');await p.keyboard.type('Cuerpo');assert.deepEqual(await lines(),['Acta de prueba','Hola mundo','Sección','Cuerpo']);
  await p.waitForTimeout(1100);await p.keyboard.type(' y más');assert.equal((await lines())[3],'Cuerpo y más');await p.keyboard.press('Control+z');assert.equal((await lines())[3],'Cuerpo');await p.keyboard.type('!');assert.equal((await lines())[3],'Cuerpo!','el cursor sigue en su sitio al deshacer');
  await btn(p,'Insertar tabla').click();for(const t of ['A1','B1','C1','A2']){await p.keyboard.type(t);await p.keyboard.press('Tab')}await p.keyboard.press('Escape');await p.keyboard.type('Tras la tabla');await p.keyboard.press('Control+Enter');await p.keyboard.type('Hoja dos');await choose(p,()=>btn(p,'Insertar imagen').click(),photo());await p.locator('.figure img').waitFor();await p.waitForFunction(()=>document.querySelector('#place').textContent.endsWith('de 3'));await quiet(p);await shot(p,'redactar');
  await btn(p,'Documento').click();await p.getByLabel('Pie',{exact:true}).fill('Hoja');await btn(p,'Añadir página al pie').click();assert.equal(await p.getByLabel('Pie',{exact:true}).inputValue(),'Hoja {pagina}');await p.getByLabel('Buscar en el texto').fill('a2');await p.getByLabel('Reemplazar por').fill('Celda');await btn(p,'Reemplazar todo').click();await p.getByText('1 cambio hecho').waitFor();await p.getByRole('button',{name:/^Sección/}).waitFor();
  await mode(p,'Editar');await btn(p,'Cambiar el texto').click();await rich.waitFor();await btn(p,'Documento').click();await p.getByLabel('Tamaño',{exact:true}).selectOption('a4');await quiet(p);await saved(p);await p.reload();await ready(p);const out=await exported(p),d=reopen(out.bytes);assert.equal(d.countPages(),3);assert.ok(Math.abs(d.loadPage(1).getBounds()[2]-595.28)<1);assert.match(text(out.bytes,1),/Acta de prueba\s+Hola mundo\s+Sección\s+Cuerpo!\s+A1\s+B1\s+C1\s+Celda\s+Tras la tabla\s+Hoja 2/);assert.match(text(out.bytes,2),/^Hoja dos\s+Hoja 3/);assert.equal(d.loadOutline()[0].title,'Sección');let blue=0;for(let y=90;y<300;y+=10)if(near(pixel(out.bytes,380,y,2),BLUE))blue++;assert.ok(blue>5,'la imagen está en la copia');
  // Las páginas que llena el texto no se quitan una a una.
  await mode(p,'Páginas');await p.locator('#grid .thumb').nth(2).click();await btn(p,'Eliminar').click();await p.getByText('las llena el texto de Redactar').waitFor();await p.locator('#grid .thumb').nth(1).click();await btn(p,'Eliminar').click();await p.waitForFunction(()=>document.querySelectorAll('#grid .thumb').length===1);await btn(p,'Deshacer').first().click();await p.waitForFunction(()=>document.querySelectorAll('#grid .thumb').length===3);
 },
 async 'tableta: la barra cabe, y pulsar dos veces no duplica'(p){
  await open(p,file('Tableta.pdf',P.simple(2)));for(const w of [760,834,921,1024,1060,1191,1240]){await p.setViewportSize({width:w,height:800});for(const m of ['Editar','Evidencia','Marca de agua']){await mode(p,m);await quiet(p);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),w,m+' a '+w)}}
  await mode(p,'Editar');await btn(p,'Tabla').click();await p.mouse.dblclick(...await at(p,80,200));await p.locator('.note-edit').waitFor();await p.keyboard.press('Escape');assert.equal(await layers(p),1);
  await mode(p,'Redactar');await btn(p,'Empezar a escribir').dblclick();await p.locator('.sheet>.rich').waitFor();await quiet(p);assert.equal(await p.locator('#place').textContent(),'Página 3 de 3');assert.deepEqual(await p.getByLabel('Estilo',{exact:true}).evaluateAll(l=>l.map(e=>e.value)),['body','body']);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),1240);
 },
 async 'editar: fuente propia, reglas, guías y pegar celdas'(p){
  await open(p,file('Fuente.pdf',P.simple(1)));await mode(p,'Editar');await btn(p,'Reglas y guías').click();const t=await p.locator('.ruler.top').boundingBox(),a=await at(p,200,300);await drag(p,[a[0],t.y+8],a);await quiet(p);assert.equal(await p.locator('.set-guides line').count(),1);
  await p.evaluate(()=>{const d=new DataTransfer();d.setData('text/plain','Mes\tVentas\r\nEnero\t"1.200,50"\r\nFebrero\t980');document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))});await p.locator('.frame.object').waitFor();await quiet(p);
  await btn(p,'Texto').click();await p.mouse.click(...await at(p,80,90));await p.locator('.note-edit').waitFor();await p.keyboard.type('Fuente propia');const pickFont=p.locator('#options').getByLabel('Fuente',{exact:true});await pickFont.selectOption('+');
  const ttf=await readFile(new URL('../dist/vendor/fonts/lora-r.ttf',import.meta.url)),mine=Buffer.from(ttf.toString('latin1').replaceAll('L\0o\0r\0a','M\0i\0a\0a'),'latin1');await choose(p,()=>btn(p,'Elegir archivos').click(),{name:'mia.ttf',mimeType:'font/ttf',buffer:mine},{name:'nada.ttf',mimeType:'font/ttf',buffer:Buffer.from('esto no es una fuente')});await p.getByText('nada.ttf: no es una fuente').waitFor();assert.equal(await pickFont.evaluate(e=>e.selectedOptions[0].textContent),'Miaa');
  await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});await saved(p);await p.reload();await ready(p);const out=await exported(p);assert.match(text(out.bytes),/Mes\s+Ventas\s+Enero\s+1\.200,50\s+Febrero\s+980/);const names=new Set();reopen(out.bytes).loadPage(0).toStructuredText().walk({onChar(c,o,f){names.add(f.getName())}});assert.ok([...names].some(n=>/mia|lora/i.test(n)),[...names].join());const pg=reopen(out.bytes).loadPage(0).toPixmap([1,0,0,1,0,0],P.mupdf.ColorSpace.DeviceRGB,false);assert.ok(pg.getPixels().slice(300*pg.getStride()+3*20,300*pg.getStride()+3*60).every(v=>v===255),'la guía no sale en la copia');
 },
 async 'plantillas: datos por rellenar, color y marcas sobre el texto'(p){
  await btn(p,'Documento nuevo').last().click();await p.getByRole('radio',{name:'Propuesta'}).check();await btn(p,'Color azul').click();await p.getByLabel('Nombre',{exact:true}).fill('Oferta');await btn(p,'Crear').click();await p.waitForSelector('.page.ready');await p.waitForFunction(()=>document.querySelector('#place').textContent==='Página 1 de 2');await mode(p,'Redactar');const rich=p.locator('.sheet>.rich');await rich.getByText('[Describe el problema').click();assert.equal(await p.evaluate(()=>String(getSelection())),'[Describe el problema con las palabras del cliente.]');await p.keyboard.type('Falta espacio.');
  await btn(p,'Exportar').click();await p.getByText('Quedan datos sin rellenar').waitFor();await btn(p,'Volver al documento').click();await mode(p,'Revisar');await quiet(p);await btn(p,'Resaltar').click();const w=async(x,y)=>at(p,x,y,1);await p.locator('.page').nth(1).scrollIntoViewIfNeeded();await p.locator('.page.ready').nth(1).waitFor();await quiet(p);await drag(p,await w(74,113),await w(140,113));await p.waitForFunction(()=>document.querySelectorAll('#panel .list .row').length===1);
  await saved(p);await btn(p,'Exportar').click();await btn(p,'Exportar así').click();const out=await got(p,()=>btn(p,'Descargar').click());assert.equal(out.name,'Oferta.pdf');assert.ok(near(pixel(out.bytes,300,30),[31,63,119]));assert.match(text(out.bytes,1),/Falta espacio\./);assert.equal(reopen(out.bytes).loadPage(1).getAnnotations()[0].getType(),'Highlight');
 },
 async 'teléfono: redactar una carta con teclado predictivo'(p,ctx){
  await btn(p,'Documento nuevo').last().tap();await p.getByRole('radio',{name:'Carta'}).check();assert.ok(await p.evaluate(()=>{const d=document.querySelector('dialog');return d.scrollWidth<=d.clientWidth}));await shot(p,'telefono-nuevo');await btn(p,'Crear').tap();const rich=p.locator('.sheet>.rich');await rich.waitFor();await rich.getByText('[Tu empresa]').tap();await quiet(p);
  const c=await ctx.newCDPSession(p),write=async t=>{for(let i=1;i<=t.length;i++)await c.send('Input.imeSetComposition',{text:t.slice(0,i),selectionStart:i,selectionEnd:i});await c.send('Input.insertText',{text:t})};await write('Rugal');await p.keyboard.type(' ');await write('Enterprises');assert.equal(await rich.locator('p').first().textContent(),'Rugal Enterprises');assert.equal(await rich.locator('p').first().locator('span').first().evaluate(e=>e.style.fontWeight),'700','lo escrito conserva la negrita');
  const small=()=>p.evaluate(()=>[...document.querySelectorAll('button,select')].filter(b=>b.offsetParent).map(b=>[b.getAttribute('aria-label')||b.textContent,b.getBoundingClientRect()]).filter(([,r])=>r.height<47.5||r.width<47.5).map(([n,r])=>`${n} ${Math.round(r.width)}x${Math.round(r.height)}`));assert.deepEqual(await small(),[]);await shot(p,'telefono-redactar');
  await btn(p,'Listo').tap();await btn(p,'Formato y documento').tap();await quiet(p);await btn(p,'Documento').tap();await quiet(p);assert.deepEqual(await small(),[]);assert.ok(await p.evaluate(()=>{const c=document.querySelector('.content');return c.scrollWidth<=c.clientWidth&&document.documentElement.scrollWidth===360}));await btn(p,'Cerrar panel').tap();await saved(p);await p.reload();await started(p);await saved(p);await mode(p,'Redactar');assert.equal(await rich.locator('p').first().textContent(),'Rugal Enterprises');
 },
 async 'copia con contraseña'(p){
  await open(p,file('Nomina.pdf',P.simple(1)));await btn(p,'Exportar').click();await btn(p,'Poner contraseña').click();await p.getByLabel('Contraseña nueva').fill('clave-123');await p.getByLabel('Repite la contraseña').fill('otra');await btn(p,'Proteger').click();await p.getByText('no coinciden').waitFor();await p.getByLabel('Contraseña nueva').fill('clave-123');await p.getByLabel('Repite la contraseña').fill('clave-123');await btn(p,'Proteger').click();await p.getByText('Pide contraseña al abrirla').waitFor();
  const d=reopen((await got(p,()=>btn(p,'Descargar').click())).bytes);assert.ok(d.needsPassword());assert.ok(!d.authenticatePassword('otra'));assert.ok(d.authenticatePassword('clave-123'));
 },
 async 'documento en blanco y fotos a PDF'(p){
  await btn(p,'Documento nuevo').last().click();await p.getByRole('radio',{name:'En blanco'}).check();await p.getByLabel('Nombre',{exact:true}).fill('Acta');await p.getByLabel('Tamaño').selectOption('a4');await btn(p,'Crear').click();await p.waitForSelector('.page.ready');await btn(p,'Texto').click();await p.mouse.click(...await at(p,100,100));await p.keyboard.type('Desde cero');await btn(p,'Listo').click();await p.waitForSelector('.note-edit',{state:'detached'});
  let out=await exported(p);assert.equal(out.name,'Acta.pdf');assert.match(text(out.bytes),/Desde cero/);assert.ok(Math.abs(reopen(out.bytes).loadPage(0).getBounds()[2]-595.28)<1);
  await p.setInputFiles('#file',[photo(),photo(200,400,true)]);await p.getByRole('tab',{name:'foto.pdf'}).waitFor();await p.waitForFunction(()=>document.querySelector('#place').textContent==='Página 1 de 2');await quiet(p);out=await exported(p);assert.ok(near(pixel(out.bytes,100,200),RED)&&near(pixel(out.bytes,300,400,1),BLUE));await saved(p);await p.reload();await ready(p);
 },
 async 'teléfono: editar, doblar y marca de agua'(p){
  await open(p,file('Movil.pdf',P.simple(1)));await mode(p,'Editar');const small=()=>p.evaluate(()=>[...document.querySelectorAll('button,select')].filter(b=>b.offsetParent).map(b=>[b.getAttribute('aria-label')||b.textContent,b.getBoundingClientRect()]).filter(([,r])=>r.height<47.5||r.width<47.5).map(([n,r])=>`${n} ${Math.round(r.width)}x${Math.round(r.height)}`));assert.deepEqual(await small(),[]);
  await choose(p,()=>btn(p,'Imagen').tap(),photo());const f=p.locator('.frame.object');await f.waitFor();await quiet(p);await shot(p,'telefono-imagen');assert.deepEqual(await small(),[]);
  const c=await p.context().newCDPSession(p),touch=(type,x,y)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]}),a=await f.boundingBox(),x=a.x+a.width/2,y=a.y+a.height/2;await touch('touchStart',x,y);for(let i=1;i<=8;i++)await touch('touchMove',x,y+i*10);await touch('touchEnd');await quiet(p);const b=await f.boundingBox();assert.ok(Math.abs(b.y-a.y-80)<8,JSON.stringify([a,b]));
  await btn(p,'Doblar y ajustar').tap();await btn(p,'Doblez').tap();await quiet(p);assert.deepEqual(await small(),[]);assert.equal(await p.evaluate(()=>document.querySelector('.content').scrollWidth<=document.querySelector('.content').clientWidth),true);await shot(p,'telefono-doblar');await btn(p,'Cerrar panel').tap();
  await mode(p,'Marca de agua');await btn(p,'Texto').tap();await quiet(p);assert.deepEqual(await small(),[]);await shot(p,'telefono-marca');await btn(p,'Cerrar panel').tap();await mode(p,'Evidencia');await quiet(p);await shot(p,'telefono-evidencia');assert.deepEqual(await small(),[]);await mode(p,'Páginas');await quiet(p);await shot(p,'telefono-paginas-2');assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
 },
});
const jobs=Object.entries(T).filter(([n])=>n.includes(filter));let failed=0;
async function run([name,fn]){
 const ctx=await browser.newContext({...(name.startsWith('teléfono')?PHONE:name.startsWith('tableta')?{...DESK,hasTouch:true,isMobile:false}:DESK),locale:'es-US',acceptDownloads:true,serviceWorkers:name.startsWith('sin conexión')?'allow':'block'}),errors=[],p=await ctx.newPage(),t=Date.now();ctx.setDefaultTimeout(8000);
 ctx.on('request',r=>{if(/^(http|ws)s?:/.test(r.url())&&!r.url().startsWith(new URL(server.url).origin))errors.push('petición externa: '+r.url())});
 ctx.on('console',m=>{if(m.type()==='error'&&!/^(format error|warning): |ERR_BLOCKED|serviceWorker|service worker/i.test(m.text()))errors.push('consola: '+m.text())});ctx.on('weberror',e=>errors.push('error: '+(e.error().stack??e.error())));
 try{await p.goto(server.url);await started(p);await fn(p,ctx);assert.deepEqual(errors,[]);console.log(`ok     ${name} (${Date.now()-t} ms)`)}
 catch(e){failed++;console.log(`FALLO  ${name}\n       ${String(e.stack??e).split('\n').slice(0,14).join('\n       ')}\n       ${errors.join('\n       ')}`);if(shots)await p.screenshot({path:`${shots}/fallo-${failed}.png`}).catch(()=>{})}
 await ctx.close();
}
await Promise.all(Array.from({length:6},async()=>{while(jobs.length)await run(jobs.shift())}));
await browser.close();server.close();console.log(failed?`${failed} con fallos`:'Todo correcto');process.exitCode=failed?1:0;
