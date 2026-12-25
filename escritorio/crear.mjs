// Crea el instalador de Windows a partir de un commit, no de lo que haya a medias en la carpeta.
// Uso: node crear.mjs [commit o rama] [--sin-instalador]
import {execFileSync} from 'node:child_process';
import {cpSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build,Platform} from 'electron-builder';
const here=fileURLToPath(new URL('.',import.meta.url)),repo=join(here,'..'),stage=join(here,'obra'),args=process.argv.slice(2),ref=args.find(a=>!a.startsWith('--'))??'HEAD',git=(...a)=>execFileSync('git',['-C',repo,...a],{maxBuffer:1<<28});
const commit=git('rev-parse',ref+'^{commit}').toString().trim(),{version}=JSON.parse(git('show',commit+':package.json'));
rmSync(stage,{recursive:true,force:true});mkdirSync(stage,{recursive:true});
writeFileSync(join(stage,'app.tar'),git('archive','--format=tar',commit,'dist','LICENSE','THIRD_PARTY_NOTICES.md'));execFileSync(process.env.SystemRoot+'\\System32\\tar.exe',['-xf','app.tar'],{cwd:stage});rmSync(join(stage,'app.tar'));
cpSync(join(here,'main.cjs'),join(stage,'main.cjs'));
writeFileSync(join(stage,'package.json'),JSON.stringify({name:'rugal-pdf-studio',productName:'Rugal PDF Studio',version,description:'Rugal PDF Studio',author:'Rugal Enterprises',license:'AGPL-3.0-or-later',main:'main.cjs',commit},null,1));
if(!args.includes('--solo-obra'))await build({projectDir:here,publish:'never',targets:Platform.WINDOWS.createTarget(args.includes('--sin-instalador')?'dir':'nsis'),config:{
 appId:'com.rugalenterprises.pdfstudio',productName:'Rugal PDF Studio',copyright:'Rugal Enterprises',electronVersion:JSON.parse(readFileSync(join(here,'package.json'))).devDependencies.electron,
 directories:{app:'obra',output:'salida'},files:['**/*'],electronLanguages:['es','es-419','en-US'],npmRebuild:false,
 extraFiles:[{from:'obra/LICENSE',to:'LICENSE-Rugal-PDF-Studio.txt'},{from:'obra/THIRD_PARTY_NOTICES.md',to:'AVISOS-DE-TERCEROS.md'}],
 electronFuses:{runAsNode:false,enableNodeOptionsEnvironmentVariable:false,enableNodeCliInspectArguments:false,onlyLoadAppFromAsar:true},
 win:{icon:'obra/dist/icon-512.png'},
 // Se instala solo para quien lo abre, sin pedir permisos de administrador. Al desinstalar se conservan los documentos.
 nsis:{oneClick:true,perMachine:false,artifactName:'Rugal-PDF-Studio-${version}-Instalador.${ext}',shortcutName:'Rugal PDF Studio',installerLanguages:['es_ES'],language:'3082',deleteAppDataOnUninstall:false},
}});
console.log('Versión',version,'del commit',commit.slice(0,7));
