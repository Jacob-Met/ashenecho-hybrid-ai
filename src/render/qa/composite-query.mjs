import assert from 'node:assert/strict';
import {mkdir,rename} from 'node:fs/promises';
import {relative,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

process.chdir(resolve(import.meta.dir,'../../..'));
const ref='09a86fd97667c5b6c027f68f3c695b6814f80cad';
const hash=v=>createHash('sha256').update(v).digest('hex');
const out=resolve('src/render/.qa/composite-query',new Date().toISOString().replaceAll(':','-')+'-'+process.pid);
await mkdir(out,{recursive:true});
const built=await Bun.build({entrypoints:['src/render/qa/emissive-fixture.mjs'],format:'iife',target:'browser',plugins:[{name:'pin',setup(b){b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
 const file=relative(process.cwd(),path);let contents=await Bun.$`git show ${ref+':'+file}`.text();
 if(file==='src/render/index.ts'){
  const target='gpu.drawArrays(gpu.TRIANGLES,0,3);stats.drawCalls+=2;';
  assert.equal(contents.split(target).length,2);
  contents=contents.replace(target,`if(globalThis.qaQuery)gpu.beginQuery(gpu.ANY_SAMPLES_PASSED_CONSERVATIVE,globalThis.qaQuery);
    gpu.drawArrays(gpu.TRIANGLES,0,3);
    if(globalThis.qaQuery)gpu.endQuery(gpu.ANY_SAMPLES_PASSED_CONSERVATIVE);
    stats.drawCalls+=2;`);
 }
 return {contents,loader:'ts'};
});}}]});assert.ok(built.success);
const code=await built.outputs[0].text(),report={ref,bundleSHA256:hash(code),status:'prepared',errors:[],blocks:[],order:['burst','query2','query2','burst'],config:{submissions:20,pool:2,width:704,height:396,blockDeadlineMs:48000},scope:'Original scene, shader and frozen clock. QA brackets only final composite draw. Query admission uses two setup-time query handles, FIFO indices and scalar state. Independent post-render fences instrument both arms outside admission. Fence intervals are wall-clock observations.'};
const save=async()=>{await Bun.write(out+'/report.tmp',JSON.stringify(report,null,2));await rename(out+'/report.tmp',out+'/report.json');};
await save();console.log('Receipt',out+'/report.json');
if(!process.argv.includes('--run'))process.exit(0);
async function limited(p,ms,label){let t;try{return await Promise.race([p,new Promise((_,reject)=>t=setTimeout(()=>reject(Error(label)),ms))]);}finally{clearTimeout(t);}}
let browser;
try{
 report.executable='/workspace/ashenecho/tmp/chromium';report.flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
 browser=await chromium.launch({executablePath:report.executable,args:report.flags,headless:true,timeout:15000});report.browser=browser.version();report.status='running';await save();
 const page=await browser.newPage({viewport:{width:704,height:396},deviceScaleFactor:1});page.setDefaultTimeout(15000);
 page.on('crash',()=>report.errors.push('Page crashed'));page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 await page.setContent('<style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>');await page.addScriptTag({content:code});
 const init=await limited(page.evaluate(async()=>{
  const cv=document.querySelector('canvas'),api=window.emissiveAB,gl=cv.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'}),r=api.createRenderer(cv),s=api.fixture('ordinary');
  const pool=[gl.createQuery(),gl.createQuery()];if(pool.some(q=>!q))throw Error('Query pool unavailable');
  const q={r,gl,s,pool,head:0,count:0,slotFrame:new Int32Array(2),frame:0};
  // This is the prototype admission path. It creates no per-frame handles, arrays,
  // closures or promises. The external observer records timing/fences separately.
  q.available=()=>q.count>0&&gl.getQueryParameter(pool[q.head],gl.QUERY_RESULT_AVAILABLE);
  q.retire=()=>{q.head=(q.head+1)%2;q.count--;};
  q.admit=id=>{if(q.count===2)return false;const slot=(q.head+q.count)%2;q.slotFrame[slot]=id;globalThis.qaQuery=pool[slot];q.count++;return true;};
  q.render=dt=>{r.render(s,dt);q.frame++;globalThis.qaQuery=null;};
  q.pixels=()=>{const a=new Uint8Array(cv.width*cv.height*4);gl.readPixels(0,0,cv.width,cv.height,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;};
  q.render(.1);const baseline=q.pixels();q.admit(0);q.render(0);const candidate=q.pixels();let changed=0,max=0,lo=255,hi=0;
  for(let i=0;i<baseline.length;i+=4){const d=Math.max(Math.abs(baseline[i]-candidate[i]),Math.abs(baseline[i+1]-candidate[i+1]),Math.abs(baseline[i+2]-candidate[i+2]));if(d)changed++;max=Math.max(max,d);lo=Math.min(lo,baseline[i]);hi=Math.max(hi,baseline[i]);}
  while(!q.available())await new Promise(ok=>setTimeout(ok,4));
  if(!gl.getQueryParameter(pool[q.head],gl.QUERY_RESULT))throw Error('No samples in fullscreen query');q.retire();
  window.probe=q;return {changed,max,range:hi-lo,stats:{...r.stats},glError:gl.getError(),stateTime:s.time};
 }),25000,'Pixel preflight deadline');
 report.pixel=init;await save();assert.equal(init.changed,0);assert.ok(init.range>30&&!init.glError);assert.match(init.stats.renderer,/SwiftShader/i);assert.equal(init.stats.width,704);assert.equal(init.stats.height,396);
 for(const [block,arm] of report.order.entries()){
  const item=await limited(page.evaluate(async({block,arm})=>{
   const q=window.probe,{gl,r}=q;const capped=arm==='query2',n=20;
   if(q.count!==0)throw Error('Previous block left queries');
   // Match the shadow-refresh and three-stream phase on each first submission.
   while(q.frame%6!==1)q.render(0);
   const warmStart=performance.now();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));const preDrain=performance.now()-warmStart;
   const syncs=new Array(n),start=new Float64Array(n),sent=new Float64Array(n),signal=new Float64Array(n),queryObserved=new Float64Array(n),draws=new Uint8Array(n);
   let submitted=0,callbacks=0,skipped=0,peakFence=0,peakQueries=0,polls=0,pollMs=0,admitAheadOfFence=0,first20=null,finalSubmit=0,first=0;
   let readyPendingFence=0,fenceReadyQueryPending=0,retirements=0,capViolationSubmits=0;
   function signaled(i){
    if(signal[i])return true;
    const status=gl.clientWaitSync(syncs[i],0,0);
    if(status===gl.WAIT_FAILED)throw Error('Independent fence failed');
    if(status===gl.CONDITION_SATISFIED||status===gl.ALREADY_SIGNALED){signal[i]=performance.now();return true;}
    return false;
   }
   function observe(){
    let pending=0;for(let i=0;i<submitted;i++)if(!signaled(i))pending++;
    if(capped){
     while(q.count){
      const id=q.slotFrame[q.head],t=performance.now(),available=q.available();pollMs+=performance.now()-t;polls++;
      if(!available){if(signaled(id))fenceReadyQueryPending++;break;}
      queryObserved[id]=performance.now();retirements++;
      if(!signaled(id))readyPendingFence++;
      if(!gl.getQueryParameter(q.pool[q.head],gl.QUERY_RESULT))throw Error('Unexpected false sample result');
      q.retire();
     }
    }
    return pending;
   }
   await new Promise((resolve,reject)=>{
    function tick(){
     try{
      callbacks++;const previous=observe();
      if(!capped||q.admit(submitted)){
       if(capped&&previous>=2){admitAheadOfFence++;capViolationSubmits++;}
       const i=submitted;start[i]=performance.now();if(!i)first=start[i];q.render(0);sent[i]=performance.now();draws[i]=r.stats.drawCalls;
       syncs[i]=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!syncs[i])throw Error('Missing observation fence');
       gl.flush();submitted++;peakFence=Math.max(peakFence,previous+1);peakQueries=Math.max(peakQueries,q.count);finalSubmit=sent[i];
      }else skipped++;
      if(callbacks===20)first20={submitted,skipped,pendingQueries:q.count};
      if(submitted===n){resolve();return;}
      requestAnimationFrame(tick);
     }catch(e){reject(e);}
    }
    requestAnimationFrame(tick);
   });
   while(observe()||q.count)await new Promise(ok=>setTimeout(ok,3));
   const end=performance.now();for(const f of syncs)gl.deleteSync(f);
   return {block,arm,callbacks,skipped,first20,actualSubmissions:submitted,peakFence,peakQueries,capViolationSubmits,readyPendingFence,fenceReadyQueryPending,retirements,polls,pollMs,preDrain,
    workMs:signal[n-1]-first,lastSubmitToFenceMs:signal[n-1]-finalSubmit,allObserversDoneMs:end-first,
    submitMs:Array.from(sent,(v,i)=>v-start[i]),fenceCompletionUpperMs:Array.from(signal,(v,i)=>v-start[i]),queryObservedAfterSubmitMs:capped?Array.from(queryObserved,(v,i)=>v-sent[i]):null,
    draws:Array.from(draws),glError:gl.getError(),contextLost:gl.isContextLost(),rendererErrors:r.stats.errorCount};
  },{block,arm}),report.config.blockDeadlineMs,'Block deadline '+block+' '+arm);
  report.blocks.push(item);await save();console.log('Block',block,arm,item.workMs,item.lastSubmitToFenceMs,item.peakFence,item.readyPendingFence,item.first20);
  assert.equal(item.actualSubmissions,20);assert.equal(item.draws.filter(d=>d===24).length,3);assert.ok(!item.contextLost&&!item.glError&&!item.rendererErrors);assert.deepEqual(report.errors,[]);
 }
 await page.evaluate(()=>{const q=window.probe;for(const obj of q.pool)q.gl.deleteQuery(obj);q.r.dispose();});report.status='complete';
}catch(e){report.errors.push(String(e));report.status='incomplete';process.exitCode=1;}
finally{await save();try{if(browser)await limited(browser.close(),8000,'Teardown deadline');}catch(e){report.status='incomplete';report.errors.push(String(e));process.exitCode=1;}await save();console.log(report.status,out+'/report.json');}
