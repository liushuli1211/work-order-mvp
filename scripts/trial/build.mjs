import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join,relative,resolve} from 'node:path'
import {build as bundle} from 'esbuild'
import {build as buildWeb} from 'vite'
import {chromium} from '@playwright/test'
import JSZip from 'jszip'
import {exportWorkbook} from '../../apps/api/dist/mappings/workbook.js'
import trial from './experience.json' with {type:'json'}

// Build from an allowlist into a new folder. No profile, uploaded file or existing database is copied.
if(process.platform!=='win32'||process.arch!=='x64'||process.version!=='v24.14.0')throw Error('Use the project Windows x64 Node v24.14.0 runtime')
const output=resolve(process.argv[2]||'dist/WorkOrder-MVP-Windows-x64.zip')
if(!/\.zip$/i.test(output))throw Error('Expected a .zip output path')
const nodeLicense=readFileSync(process.argv[3]||'dist/node-v24.14.0-LICENSE.txt')
const digest=data=>createHash('sha256').update(data).digest('hex')
if(digest(nodeLicense)!=='4573185d56580da2b890ba34a85a409257640f1c5632eade4300137266194d18')throw Error('Node LICENSE mismatch')
mkdirSync('dist',{recursive:true})
const work=mkdtempSync(resolve('dist','trial-'))
const zip=new JSZip(),root=zip.folder('在途工单平台'),app=root.folder('app')
const pkgDirs=new Set()
function noticeFor(input){
  const path=relative(process.cwd(),input).replaceAll('\\','/')
  const m=path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)
  if(m&&existsSync(m[1]+'/package.json'))pkgDirs.add(m[1])
}
const server=await bundle({entryPoints:['scripts/trial/server.ts'],bundle:true,platform:'node',target:'node24',
  format:'cjs',metafile:true,write:false,external:['@aws-sdk/client-s3'],
  define:{'import.meta.url':'serviceURL'},banner:{js:"const serviceURL=require('node:url').pathToFileURL(__filename).href;"}})
for(const file of Object.keys(server.metafile.inputs)){
  if(/^scripts\/(local-orders|seed-)/.test(file))throw Error('Unexpected demo generator')
  noticeFor(file)
}
app.file('apps/api/dist/server.cjs',server.outputFiles[0].contents)
app.file('apps/api/templates/employee-id-template.xlsx',await exportWorkbook([]))
for(const name of readdirSync('db/migrations').filter(n=>/^\d{3}_.+\.sql$/.test(n))){
  app.file('db/migrations/'+name,readFileSync('db/migrations/'+name))
}
// Compile a separate login screen. The normal development build has no preset credentials.
const webdir=join(work,'web')
await buildWeb({root:resolve('apps/web'),mode:'trial',logLevel:'error',build:{outDir:webdir,emptyOutDir:false},
  define:{'import.meta.env.VITE_TRIAL_ACCOUNT':JSON.stringify(trial.account),'import.meta.env.VITE_TRIAL_PASSWORD':JSON.stringify(trial.password)},
  plugins:[{name:'experience-notices',generateBundle(){for(const id of this.getModuleIds())noticeFor(id)}}]})
for(const entry of readdirSync(webdir,{withFileTypes:true,recursive:true})){
  if(!entry.isFile())continue
  const file=join(entry.parentPath,entry.name)
  const rel=relative(webdir,file).replaceAll('\\','/')
  if(!/^(index\.html|order-mark\.svg|assets\/[\w.-]+\.(js|css))$/.test(rel))throw Error('Unexpected web asset '+rel)
  app.file('apps/web/dist/'+rel,readFileSync(file))
}
const notices=[]
for(const dir of [...pkgDirs].sort()){
  const pkg=JSON.parse(readFileSync(dir+'/package.json','utf8'))
  const files=readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&/^(licen[cs]e|copying|notice)(\.|$)/i.test(f.name))
  notices.push(pkg.name+' '+pkg.version+'  '+(pkg.license??''),...files.map(f=>readFileSync(join(dir,f.name),'utf8')))
}
app.file('licenses/Node.txt',nodeLicense)
app.file('licenses/ThirdParties.txt',notices.join('\r\n\r\n'))
app.file('node.exe',readFileSync(process.execPath))

// Reuse the web app's local icon in the Windows launcher.
const icon=join(work,'platform.ico')
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':'msedge')})
try{
  const page=await browser.newPage({viewport:{width:128,height:128}})
  await page.setContent('<style>body{margin:0}svg{width:128px;height:128px}</style>'+readFileSync(join(webdir,'order-mark.svg'),'utf8'))
  const png=await page.screenshot({omitBackground:true})
  const header=Buffer.from([0,0,1,0,1,0,128,128,0,0,1,0,32,0,0,0,0,0,22,0,0,0])
  header.writeUInt32LE(png.length,14)
  writeFileSync(icon,Buffer.concat([header,png]))
}finally{await browser.close()}
const exe=join(work,'WorkOrders.exe'),link=join(work,'启动工单平台.lnk')
execFileSync(join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),[
  '/nologo','/target:winexe','/optimize+','/codepage:65001','/win32icon:'+icon,'/out:'+exe,
  '/r:System.Windows.Forms.dll','/r:System.Drawing.dll',resolve('scripts/trial/Launcher.cs')
],{windowsHide:true,stdio:'inherit'})
// Shell stores the relative target next to the link. Never embed the build machine's home directory.
const script=[
  "$ErrorActionPreference='Stop'",
  "$base=Join-Path $env:ProgramFiles 'WorkOrderPlatform\\GitHub-0.2.13'",
  "$shell=New-Object -ComObject WScript.Shell",
  "$link=$shell.CreateShortcut($env:TRIAL_SHORTCUT)",
  "$link.TargetPath=Join-Path $base 'app\\WorkOrders.exe'",
  "$link.Description='Work Order Platform'",
  "$link.RelativePath=Join-Path $base 'WorkOrders.lnk'",
  "$link.Save()"
].join(';')
execFileSync(join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],
  {env:{...process.env,TRIAL_SHORTCUT:link},windowsHide:true})
const shortcut=readFileSync(link)
if(!shortcut.includes(Buffer.from('.\\app\\WorkOrders.exe','utf16le')))throw Error('Missing relative shortcut target')
app.file('WorkOrders.exe',readFileSync(exe))
root.file('启动工单平台.lnk',shortcut)
root.file('使用说明.txt','\ufeff'+readFileSync('scripts/trial/guide.txt','utf8').replace(/\r?\n/g,'\r\n'))
const data=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}})
mkdirSync(dirname(output),{recursive:true})
writeFileSync(output,data)
console.log(output,Math.round(data.length/1024/1024*10)/10+' MiB',digest(data))
