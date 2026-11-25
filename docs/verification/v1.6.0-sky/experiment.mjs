import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {mkdir,rename} from 'node:fs/promises';
import {relative,resolve} from 'node:path';

const A='82627daf21dfccc15b1a41b4117ce2ff8a9befec',B='e71dde26e874b27fd5a3a9fe685ef88efdcb3fba';
const dir=resolve(import.meta.dir,new Date().toISOString().replaceAll(':','-')),sha=data=>createHash('sha256').update(data).digest('hex');
await mkdir(dir);console.log('OUT',dir);
const report={A,B,source:{},status:'prepare',pixels:[],blocks:[],errors:[],predeclared:'Six raw exact comparisons with equal draw/triangle counts and zero errors before timing. Four blocks of 12 actual submissions in ABBA order, each preceded by two drained warmups. Accept only if candidate lowers completed block time by at least 5% in both opposite-order pairs. Fences are QA-only; deadlines 75s/block. One browser and one reused WebGL2 context.'};
const save=async()=>{await Bun.write(dir+'/report.tmp',JSON.stringify(report,null,2));await rename(dir+'/report.tmp',dir+'/report.json');};
function bounded(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms)})]).finally(()=>clearTimeout(timer));}
const sources={};
for(const [arm,ref] of Object.entries({A,B})){
 const build=await Bun.build({entrypoints:['src/render/.qa/cache-entry.ts'],format:'iife',target:'browser',plugins:[{name:'pin',setup(b){b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
  if(path.includes('/.qa/'))return;
  return {contents:await Bun.$`git show ${ref+':'+relative(process.cwd(),path)}`.text(),loader:'ts'};
 });}}]});assert.ok(build.success);sources[arm]=await build.outputs[0].text();report.source[arm]={tree:(await Bun.$`git rev-parse ${ref+'^{tree}'}`.text()).trim(),bundle:sha(sources[arm])};
}
await save();let browser;
try{
 report.executable='/workspace/ashenecho/tmp/chromium';report.flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
 browser=await chromium.launch({executablePath:report.executable,args:report.flags,headless:true,timeout:15000});report.version=browser.version();
 const page=await browser.newPage({viewport:{width:704,height:704},deviceScaleFactor:1});
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())});page.on('crash',()=>report.errors.push('page crashed'));
 await page.setContent('<style>*{margin:0}canvas{display:block;width:704px;height:396px}</style><canvas></canvas>');
 for(const arm of ['A','B'])await page.addScriptTag({content:sources[arm]+';window.'+arm+'={game:makeGame,renderer:makeRenderer};'});
 await page.evaluate(()=>{
   const cv=document.querySelector('canvas'),gl=cv.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
   window.fixture={cv,gl,make(arm,w,h,scene){
     cv.style.width=w+'px';cv.style.height=h+'px';
     const r=window[arm].renderer(cv),g=window[arm].game(),s=g.state,input={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
     if(scene!=='title')g.start();r.clearTransientFeedback(s);
     if(scene==='duel')for(let i=0;i<24;i++)g.step(1/60,input);
     return {r,g,s,input};
   },async admit(r,s,dt=0){
     for(let i=0;i<2000;i++){await new Promise(requestAnimationFrame);if(r.render(s,dt))return;}
     throw Error('Admission deadline');
   }};
 });
 for(const [w,h] of [[704,396],[326,704]])for(const scene of ['title','duel','retained-parry']){
  const versions=[];
  for(const arm of ['A','B']){
   const res=await bounded(page.evaluate(async({arm,w,h,scene})=>{
    const {cv,gl,make,admit}=window.fixture,{r,g,s,input}=make(arm,w,h,scene);
    let event=null;
    try{
      if(scene==='retained-parry'){
       let steps=0;while(steps<240&&!(s.boss.action==='windup'&&s.boss.windup<=.11)){g.step(1/60,input);steps++;}
       if(!r.render(s,1/60)||!r.render(s,1/60))throw Error('Failed to saturate query pool');
       let after=0;
       while(after<24&&steps<300){input.parry=!s.trace.parries&&s.boss.action==='windup'&&s.boss.windup<.09;g.step(1/60,input);steps++;
         if(r.render(s,1/60))throw Error('Expected real query deferral');
         if(s.trace.parries&&!event)event={steps,flash:s.flash,time:s.time};else if(event)after++;
       }
       if(!event||s.flash||after!==24)throw Error('No retained expired parry');await admit(r,s);
      }else if(!r.render(s,.1))throw Error('Failed scene presentation');
      const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      let changed=0,maxChannel=0,range=0,lo=255,hi=0;
      for(let i=0;i<pixels.length;i+=4){
       lo=Math.min(lo,pixels[i]);hi=Math.max(hi,pixels[i]);if(arm==='B'){
         let diff=0;for(let k=0;k<4;k++)diff=Math.max(diff,Math.abs(pixels[i+k]-window.baseline[i+k]));
         if(diff)changed++;maxChannel=Math.max(maxChannel,diff);
       }
      }
      range=hi-lo; if(arm==='A')window.baseline=pixels;
      return {rgba:pixels.toBase64(),png:arm==='A'||changed?cv.toDataURL().split(',')[1]:null,changed,maxChannel,range,stats:{...r.stats},error:gl.getError(),lost:gl.isContextLost(),event,flash:s.flash,time:s.time};
    }finally{r.dispose();}
   },{arm,w,h,scene}),30000,'Pixel deadline '+arm+' '+scene);
   const {rgba,png,...meta}=res;meta.rawSHA256=sha(Buffer.from(rgba,'base64'));if(png){meta.png=scene+'-'+w+'-'+arm+'.png';await Bun.write(dir+'/'+meta.png,Buffer.from(png,'base64'));}
   versions.push(meta);
  }
  const [a,b]=versions;report.pixels.push({w,h,scene,A:a,B:b});await save();console.log('PIX',w,h,scene,b.changed,b.maxChannel);
  assert.ok(!a.error&&!b.error&&!a.lost&&!b.lost&&!a.stats.errorCount&&!b.stats.errorCount);assert.deepEqual(report.errors,[]);assert.equal(a.rawSHA256,b.rawSHA256);assert.ok(a.range>20);assert.equal(a.stats.drawCalls,b.stats.drawCalls);assert.equal(a.stats.triangles,b.stats.triangles);
 }
 report.status='pixels-exact-awaiting-timing';await save();console.log('AWAIT_TIMING',dir);
 await bounded((async()=>{while(!existsSync(dir+'/time-now'))await Bun.sleep(400);})(),50000,'Timing handoff deadline');
 for(const [block,arm] of ['A','B','B','A'].entries()){
  const row=await bounded(page.evaluate(async({block,arm})=>{
   const {make,admit,gl}=window.fixture,{r,s}=make(arm,704,396,'duel'),rows=[],syncs=[];let attempts=0,allCPU=0,rafCount=0,lastRAF=null;
   function marker(){const f=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!f)throw Error('No fence');gl.flush();return f;}
   function signaled(f){const status=gl.clientWaitSync(f,0,0);if(status===gl.WAIT_FAILED)throw Error('Fence wait failure');return status!==gl.TIMEOUT_EXPIRED;}
   function observe(){for(let i=0;i<rows.length;i++){const q=rows[i];if(q.observed===null){const done=signaled(syncs[i]),now=performance.now();if(done)q.observed=now;else q.lastPending=now;}}}
   try{
    if(!r.render(s,.1)||!r.render(s,0))throw Error('Warmup not admitted');const f=marker();
    while(!signaled(f))await new Promise(ok=>setTimeout(ok,3));gl.deleteSync(f);
    let first,accumulated=0;
    while(rows.length<12){
     const raf=await new Promise(requestAnimationFrame);rafCount++;observe();
     const a=performance.now();if(!attempts)first=a;const accepted=r.render(s,0),b=performance.now();attempts++;accumulated+=b-a;allCPU+=b-a;
     if(accepted){rows.push({i:rows.length,rafDelta:lastRAF===null?null:raf-lastRAF,submitted:b,start:a,submitCPU:b-a,allCallbackCPU:accumulated,observed:null,lastPending:null,draws:r.stats.drawCalls,triangles:r.stats.triangles});syncs.push(marker());accumulated=0;lastRAF=raf;}
    }
    while(rows.some(x=>x.observed===null)){observe();if(rows.some(x=>x.observed===null))await new Promise(ok=>setTimeout(ok,3));}
    for(const v of rows){v.completedUpper=v.observed-v.start;v.completedLower=(v.lastPending??v.start)-v.start;}
    const last=rows.at(-1);return {block,arm,rows,attempts,rafCount,allCPU,blockMs:last.observed-first,finalDrain:last.observed-last.submitted,stats:{...r.stats},error:gl.getError(),lost:gl.isContextLost()};
   }finally{for(const f of syncs)gl.deleteSync(f);r.dispose();}
  },{block,arm}),75000,'Block deadline '+block);
  report.blocks.push(row);await save();assert.equal(row.rows.length,12);assert.equal(row.rows.filter(x=>x.draws===24).length,2);assert.ok(!row.error&&!row.stats.errorCount&&!row.lost);assert.deepEqual(report.errors,[]);console.log('BLOCK',block,arm,row.blockMs,row.finalDrain);
 }
 const [a,b,c,d]=report.blocks.map(x=>x.blockMs);report.pairedGain=[1-b/a,1-c/d];report.status=report.pairedGain.every(x=>x>=.05)?'accept':'reject';
}catch(e){report.failure=String(e);report.status='failed';process.exitCode=1;}finally{await save();await bounded(browser?.close()??Promise.resolve(),10000,'teardown');await save();console.log('RESULT',report.status,report.failure??report.pairedGain,dir);}
