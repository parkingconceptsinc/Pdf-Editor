// Rugal PDF Studio para Windows: abre la aplicación, que va dentro del programa, en su propia ventana.
// No usa internet y no da a la página ningún acceso al equipo distinto del que tendría en un navegador.
const {app,BrowserWindow,Menu,dialog,protocol,session,shell}=require('electron');
const {readFile}=require('node:fs/promises'),path=require('node:path');
const ROOT=path.join(__dirname,'dist'),HOME='app://rugal/',SOURCE='https://github.com/parkingconceptsinc/Pdf-Editor';
const TYPES={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.ttf':'font/ttf'};
let win=null;

protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true,codeCache:true}}]);
async function serve(q){
 try{
  const u=new URL(q.url);let p=decodeURIComponent(u.pathname);if(p.endsWith('/'))p+='index.html';
  const file=path.join(ROOT,p),type=TYPES[path.extname(file)];if(u.host!=='rugal'||!file.startsWith(ROOT+path.sep)||!type)throw 0;
  return new Response(await readFile(file),{headers:{'content-type':type,'cache-control':'no-cache'}});
 }catch{return new Response('No encontrado',{status:404})}
}
function open(){
 win=new BrowserWindow({width:1360,height:860,minWidth:360,minHeight:480,show:false,title:'Rugal PDF Studio',backgroundColor:'#cfd1d6',
  webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:false,plugins:true}});
 win.once('ready-to-show',()=>{win.maximize();win.show()});
 const page=win.webContents;
 // La página nunca abre otras ventanas ni sale de la aplicación. El código fuente se ve en el navegador.
 page.setWindowOpenHandler(({url})=>{if(url===SOURCE||url.startsWith(SOURCE+'/'))shell.openExternal(url);return {action:'deny'}});
 page.on('will-navigate',e=>{if(!e.url.startsWith(HOME))e.preventDefault()});
 page.on('context-menu',(e,p)=>{
  const can=p.editFlags,list=p.isEditable?[{label:'Cortar',role:'cut',enabled:can.canCut},{label:'Copiar',role:'copy',enabled:can.canCopy},{label:'Pegar',role:'paste',enabled:can.canPaste},{type:'separator'},{label:'Seleccionar todo',role:'selectAll'}]:p.selectionText.trim()?[{label:'Copiar',role:'copy'}]:[];
  if(list.length)Menu.buildFromTemplate(list).popup({window:win});
 });
 // El único PDF que la aplicación carga en un marco es la copia que se va a imprimir. El cuadro de impresión de Windows 11
 // no enseña vista previa: la copia se abre en su propia ventana, y no en el marco, para que no se imprima dos veces.
 page.on('will-frame-navigate',e=>{if(!e.isMainFrame&&e.url.startsWith('blob:'+HOME)){e.preventDefault();print(e.url)}});
 // Solo ocurre si algún documento no se pudo guardar.
 page.on('will-prevent-unload',e=>{if(dialog.showMessageBoxSync(win,{type:'warning',title:'Rugal PDF Studio',message:'Hay cambios que no se han podido guardar.',detail:'Si cierras ahora, se pierden.',buttons:['Volver','Cerrar sin guardar'],defaultId:0,cancelId:0,noLink:true})===1)e.preventDefault()});
 win.on('closed',()=>{win=null});win.loadURL(HOME);
}
// Muestra la copia con el cuadro de impresión de Windows encima. Hasta terminar o cancelar, el programa no se puede cerrar.
function print(url){
 const view=new BrowserWindow({parent:win,modal:true,width:900,height:800,show:false,title:'Imprimir',autoHideMenuBar:true,backgroundColor:'#cfd1d6',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:false,plugins:true}}),w=view.webContents,close=()=>{if(!view.isDestroyed())view.close()};
 const failed=()=>{close();if(win)dialog.showMessageBox(win,{type:'error',title:'Rugal PDF Studio',message:'No se pudo imprimir.',detail:'Comprueba que haya una impresora instalada, o descarga la copia e imprímela desde otro programa.',noLink:true})};
 w.setWindowOpenHandler(()=>({action:'deny'}));w.on('will-navigate',e=>e.preventDefault());view.on('page-title-updated',e=>e.preventDefault());view.once('ready-to-show',()=>view.show());
 // Aviso interno de Electron, sin documentar: al cambiar de versión hay que pasar probar.mjs.
 w.once('-pdf-ready-to-print',()=>{view.show();w.print({silent:false},(done,why)=>{if(done||/cancel/i.test(why))close();else failed()})});w.loadURL(url).catch(failed);
}
// Una sola ventana: dos a la vez se quitarían los documentos.
if(!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
 app.on('window-all-closed',()=>app.quit());
 app.whenReady().then(()=>{
  const s=session.defaultSession,ours=u=>(u??'').startsWith(HOME.slice(0,-1)),ALLOWED=new Set(['persistent-storage','clipboard-sanitized-write']);
  Menu.setApplicationMenu(null);protocol.handle('app',serve);
  s.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(d,done)=>done({cancel:true}));
  s.setPermissionRequestHandler((w,what,done)=>done(ours(w?.getURL())&&ALLOWED.has(what)));s.setPermissionCheckHandler((w,what,origin)=>ours(origin)&&ALLOWED.has(what));
  s.on('will-download',(e,item)=>{const ext=path.extname(item.getFilename()).slice(1);item.setSaveDialogOptions({title:'Guardar',defaultPath:path.join(app.getPath('downloads'),item.getFilename()),filters:[...(ext?[{name:ext.toUpperCase(),extensions:[ext]}]:[]),{name:'Todos los archivos',extensions:['*']}]})});
  open();
 });
}
