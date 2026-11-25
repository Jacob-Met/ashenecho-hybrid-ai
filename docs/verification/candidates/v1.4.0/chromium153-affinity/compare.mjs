import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {chromium} from 'playwright';
const mode=process.argv[2];assert.ok(['inherited','0-2'].includes(mode));
const base=import.meta.dir,dist='/workspace/ashenecho/tmp/v1.4-candidate1/dist',out=join(base,mode),wrapper=join(base,'launch-browser.sh');
mkdirSync(out,{recursive:true});
const path=join(out,'receipt.json'),pidFile=join(out,'browser.pid');assert.ok(!existsSync(path),'Preserve prior receipt');
const hash=p=>new Bun.CryptoHasher('sha256').update(readFileSync(p)).digest('hex');
const source=JSON.parse(readFileSync(join(dist,'build.json'),'utf8'));
assert.deepEqual(source,{version:'1.4.0',sourceCommit:'431e38e1de8e24a505ff40c6d8103270c704b745',sourceTree:'707ac2d09b9aa3a1ed78d23763c5594e53ad313c',sourceDirty:false});
const r={kind:'diagnostic-affinity-comparison',releaseEligible:false,status:'inProgress',mode,startedAt:new Date().toISOString(),stage:'launch',source,servedBuild:null,
  harnessSha256:hash(import.meta.path),wrapperSha256:hash(wrapper),executable:'/workspace/toolchains/playwright/alternate-153/extracted/chromium',
  viewport:{width:640,height:360},requestedIntervals:8,budgetsMs:{overall:45_000,sample:20_000,launch:12_000,ready:18_000,close:5000},
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'],
  version:null,pids:[],gpuThreadMasks:[],heartbeats:[],result:null,errors:[]};
function proc(pid){
  try{const s=readFileSync('/proc/'+pid+'/status','utf8'),v=k=>s.match(new RegExp('^'+k+':\\s*(.+)$','m'))?.[1]?.trim()??null;
    return {pid,affinity:v('Cpus_allowed_list'),threads:parseInt(v('Threads')),rssKiB:parseInt(v('VmRSS')),ppid:parseInt(v('PPid'))};
  }catch{return {pid,unavailable:true};}
}
const started=performance.now();let last=started;
function beat(reason){const now=performance.now(),pids=r.pids.length?r.pids:existsSync(pidFile)?[{type:'browser',id:Number(readFileSync(pidFile))}]:[];
  r.heartbeats.push({at:new Date().toISOString(),reason,stage:r.stage,elapsedMs:Math.round(now-started),gapMs:Math.round(now-last),supervisor:proc(process.pid),children:pids.map(p=>({type:p.type,...proc(p.id)}))});
  last=now;writeFileSync(path+'.tmp',JSON.stringify(r,null,2)+'\n');renameSync(path+'.tmp',path);
}
function timeout(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' exceeded '+ms+' ms')),ms);})]).finally(()=>clearTimeout(timer));}
let browser,server,closing=false;const fault=Promise.withResolvers();
async function run(){
  server=Bun.serve({port:0,hostname:'127.0.0.1',async fetch(req){
    const p=decodeURIComponent(new URL(req.url).pathname),f=resolve(dist,'.'+(p==='/'?'/index.html':p));
    if(!f.startsWith(dist+sep))return new Response(null,{status:403});const file=Bun.file(f);return await file.exists()?new Response(file):new Response(null,{status:404});
  }});
  browser=await chromium.launch({executablePath:wrapper,headless:true,args:r.args,timeout:r.budgetsMs.launch,env:{...process.env,ASHEN_BROWSER_AFFINITY:mode,ASHEN_BROWSER_PID_FILE:pidFile}});
  if(closing){await browser.close();return;}
  r.version=browser.version();assert.equal(r.version,'153.0.8010.0');browser.on('disconnected',()=>{if(!closing)fault.reject(Error('Browser disconnected'));});
  const page=await browser.newPage({viewport:r.viewport,deviceScaleFactor:1});
  page.on('pageerror',e=>fault.reject(e));page.on('crash',()=>fault.reject(Error('Page crashed')));
  page.on('console',m=>{if(m.type()==='error')r.errors.push(m.text());});
  await page.addInitScript(()=>{let n=0;for(const k of ['drawArrays','drawElements','drawRangeElements','drawArraysInstanced','drawElementsInstanced']){
    const native=WebGL2RenderingContext.prototype[k];WebGL2RenderingContext.prototype[k]=function(...args){if(this.canvas.id==='arena')n++;return native.apply(this,args);};
  }window.__ASHEN_DIAG_DRAWS__=()=>n;});
  r.stage='load title';beat('launch complete');await page.goto(server.url.href,{timeout:15000});
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready,null,{timeout:r.budgetsMs.ready,polling:100});
  r.servedBuild=await page.evaluate(()=>fetch('/build.json').then(x=>x.json()));assert.deepEqual(r.servedBuild,source);
  try{const cdp=await browser.newBrowserCDPSession();
    const {processInfo}=await timeout(cdp.send('SystemInfo.getProcessInfo'),1500,'process inventory');
    r.pids=processInfo.filter(p=>Number.isSafeInteger(p.id)&&p.id>0).map(({type,id})=>({type,id}));
    for(const p of r.pids.filter(p=>p.type.toLowerCase()==='gpu')){
      const histogram={};try{for(const t of readdirSync('/proc/'+p.id+'/task')){const mask=proc(t).affinity||'unavailable';histogram[mask]=(histogram[mask]||0)+1;}}catch{histogram.unavailable=true;}
      r.gpuThreadMasks.push({pid:p.id,histogram});
    }
  }catch(e){r.inventoryNote=String(e.message||e);}
  r.stage='active title callbacks';beat('title ready');console.log(mode,r.stage,r.heartbeats.at(-1).children);
  r.result=await timeout(page.evaluate(count=>new Promise((resolve,reject)=>{
    const a=window.__ASHENECHO__,d=window.__ASHEN_DIAG_DRAWS__,ms=[],draws=[];let lastTime,lastDraw;
    function frame(now){if(a.cue.phase!=='title'||a.paused||document.hidden){reject(Error('Title interrupted'));return;}
      const n=d();if(lastTime!==undefined){ms.push(now-lastTime);draws.push(n-lastDraw);}lastTime=now;lastDraw=n;
      if(ms.length<count){requestAnimationFrame(frame);return;}
      const p=a.performance();resolve({intervalsMs:ms,drawsPerInterval:draws,renderer:p.renderer,width:p.width,height:p.height,glErrors:p.errors});}
    requestAnimationFrame(frame);
  }),r.requestedIntervals),r.budgetsMs.sample,'render sample');
  assert.ok(r.result.drawsPerInterval.every(n=>n>0));assert.equal(r.result.glErrors,0);assert.deepEqual(r.errors,[]);
}
beat('start');const ticker=setInterval(()=>beat('host timer'),2000);
try{await timeout(Promise.race([fault.promise,run()]),r.budgetsMs.overall,'whole probe');r.status='passed';}
catch(e){r.status='failed';r.failure=String(e.message||e);process.exitCode=1;}
finally{closing=true;beat('before close');try{await timeout(Promise.resolve(browser?.close()),r.budgetsMs.close,'browser close');}catch(e){r.teardown=String(e.message||e);r.status='failed';process.exitCode=1;}
  clearInterval(ticker);server?.stop(true);r.finishedAt=new Date().toISOString();beat('finished');console.log(r.status,r.failure||r.teardown||'',r.result);}
