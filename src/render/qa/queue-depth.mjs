import assert from 'node:assert/strict';
import {mkdir,rename} from 'node:fs/promises';
import {relative,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

process.chdir(resolve(import.meta.dir,'../../..'));
const ref='09a86fd97667c5b6c027f68f3c695b6814f80cad';
const out=resolve('src/render/.qa/queue-depth',new Date().toISOString().replaceAll(':','-')+'-'+process.pid);
await mkdir(out,{recursive:true});
const sha=v=>createHash('sha256').update(v).digest('hex');
const built=await Bun.build({entrypoints:['src/render/qa/emissive-fixture.mjs'],format:'iife',target:'browser',plugins:[{name:'pinned',setup(b){b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
 const file=relative(process.cwd(),path);return {contents:await Bun.$`git show ${ref+':'+file}`.text(),loader:'ts'};
});}}]});assert.ok(built.success);
const code=await built.outputs[0].text();
const report={ref,bundleSHA256:sha(code),order:['depth1','burst6','burst6','depth1'],executable:'/workspace/ashenecho/tmp/chromium',status:'running',errors:[],blocks:[],events:[],
 scope:'Frozen ordinary combat at 0.4 simulation seconds. First seed frame sets render clock to 0.1s and drains. Each of four six-frame blocks then has one natural shadow refresh at its end. Per-frame completion times are bounds from polling a fence; main-thread wall times include context and host scheduling.'};
const save=async()=>{await Bun.write(out+'/report.tmp',JSON.stringify(report,null,2));await rename(out+'/report.tmp',out+'/report.json');};
await save();console.log('Receipt',out+'/report.json');
const flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
let browser;
async function limited(promise,ms,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms);})]);}finally{clearTimeout(timer);}}
try{
 browser=await chromium.launch({executablePath:report.executable,headless:true,args:flags,timeout:30000});report.browser=browser.version();report.flags=flags;
 const page=await browser.newPage({viewport:{width:704,height:396},deviceScaleFactor:1});page.setDefaultTimeout(30000);
 page.on('pageerror',e=>report.errors.push(String(e)));page.on('crash',()=>report.errors.push('Page crashed'));
 page.on('console',m=>{if(m.text().startsWith('QUEUE ')){const e=JSON.parse(m.text().slice(6));report.events.push(e);console.log('QUEUE',JSON.stringify(e));}else if(m.type()==='error')report.errors.push(m.text());});
 await page.setContent('<style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>');await page.addScriptTag({content:code});
 report.seed=await limited(page.evaluate(async()=>{
  const cv=document.querySelector('canvas'),api=window.emissiveAB,r=api.createRenderer(cv),gl=cv.getContext('webgl2'),state=api.fixture('ordinary');
  r.render(state,.1);const start=performance.now(),f=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!f)throw Error('Missing seed fence');gl.flush();
  for(;;){const s=gl.clientWaitSync(f,0,0);if(s===gl.ALREADY_SIGNALED||s===gl.CONDITION_SATISFIED)break;if(s===gl.WAIT_FAILED)throw Error('Seed wait failed');await new Promise(done=>setTimeout(done,3));}
  gl.deleteSync(f);window.q={r,gl,state};return {stats:{...r.stats},gameTime:state.time,seedDrainMs:performance.now()-start,glError:gl.getError()};
 }),60000,'Seed deadline');
 assert.equal(report.seed.stats.width,704);assert.equal(report.seed.stats.height,396);assert.match(report.seed.stats.renderer,/SwiftShader/i);assert.equal(report.seed.glError,0);await save();
 for(const [block,arm] of report.order.entries()){
  const item=await limited(page.evaluate(async({arm,block})=>{
   const {r,gl,state}=window.q;const frames=[],fences=[];let lastRAF=null;
   function poll(){
    for(let i=0;i<fences.length;i++){
     const row=frames[i];if(row.observed!==null)continue;
     const s=gl.clientWaitSync(fences[i],0,0),now=performance.now();
     if(s===gl.ALREADY_SIGNALED||s===gl.CONDITION_SATISFIED)row.observed=now;
     else if(s===gl.TIMEOUT_EXPIRED)row.lastPending=now;
     else throw Error('Fence wait failed');
    }
   }
   const pending=()=>frames.filter(f=>f.observed===null).length;
   async function drain(){while(pending()){poll();if(pending())await new Promise(ok=>setTimeout(ok,3));}}
   try{
    for(let i=0;i<6;i++){
     const raf=await new Promise(requestAnimationFrame);poll();const pendingAtEntry=pending(),reusePending=i>=3?frames[i-3].observed===null:null;
     const start=performance.now();r.render(state,0);const submitted=performance.now();
     const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!fence)throw Error('Missing frame fence');fences.push(fence);gl.flush();
     const flushed=performance.now();const row={i,slot:(2+block*6+i)%3,rafDelta:lastRAF===null?null:raf-lastRAF,pendingAtEntry,reusePending,
      start,submitted,flushed,observed:null,lastPending:null,submitMs:submitted-start,fenceFlushMs:flushed-submitted,draws:r.stats.drawCalls,triangles:r.stats.triangles};
     frames.push(row);poll();if(arm==='depth1')await drain();lastRAF=raf;
     console.log('QUEUE '+JSON.stringify({block,arm,i,pendingAtEntry,reusePending,submitMs:row.submitMs}));
    }
    await drain();
    for(const f of frames){f.completionUpperMs=f.observed-f.start;f.completionLowerMs=(f.lastPending??f.start)-f.start;}
    const first=frames[0],last=frames[5];return {arm,block,frames,blockMs:last.observed-first.start,lastSubmitToSignalMs:last.observed-last.submitted,
     postFlushWaitMs:last.observed-last.flushed,glError:gl.getError(),contextLost:gl.isContextLost(),rendererErrors:r.stats.errorCount};
   }finally{for(const f of fences)gl.deleteSync(f);}
  },{arm,block}),90000,'90s block deadline '+block+' '+arm);
  report.blocks.push(item);await save();
  assert.deepEqual(item.frames.map(f=>f.draws),[15,15,15,15,15,24]);assert.deepEqual(report.errors,[]);
  assert.ok(!item.glError&&!item.contextLost&&!item.rendererErrors);console.log('Finished',block,arm,item.blockMs,item.postFlushWaitMs);
 }
 await page.evaluate(()=>window.q.r.dispose());
 report.status='complete';
}catch(e){report.errors.push(String(e));report.status='incomplete';process.exitCode=1;}
finally{
 await save();
 try{if(browser)await limited(browser.close(),15000,'Browser teardown deadline');}catch(e){report.errors.push(String(e));report.status='incomplete';process.exitCode=1;}
 await save();console.log(report.status,out+'/report.json');
}
