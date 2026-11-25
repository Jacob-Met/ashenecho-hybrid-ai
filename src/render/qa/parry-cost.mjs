import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,rename} from 'node:fs/promises';
import {relative,resolve} from 'node:path';
import {chromium} from 'playwright';

process.chdir(resolve(import.meta.dir,'../../..'));
const ref='b99ecafd617630d2d2fb4f5e4cd9954d9b54bff6';
const cfg={width:704,height:396,clock:.1,warmup:6,samples:18,blockTimeoutMs:90_000};
const ordinaryControl=process.argv.includes('--ordinary-control');
const forward=['both','sparks','shake','neither'];
const order=ordinaryControl?['ordinary','both','both','ordinary']:[...forward,...forward.toReversed()];
const out=resolve('src/render/.qa/parry-cost',new Date().toISOString().replaceAll(':','-')+'-'+process.pid);
await mkdir(out,{recursive:true});
const sha=data=>createHash('sha256').update(data).digest('hex');
const inputs=[];
const built=await Bun.build({entrypoints:['src/render/qa/emissive-fixture.mjs'],target:'browser',format:'iife',plugins:[{
  name:'pinned-game-and-renderer',setup(b){
    b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
      const file=relative(process.cwd(),path),contents=await Bun.$`git show ${ref+':'+file}`.text();inputs.push({file,sha256:sha(contents)});
      return {contents,loader:'ts'};
    });
  },
}]});
assert.ok(built.success,built.logs.map(String).join('\n'));
const bundle=await built.outputs[0].text(),w={};new Function('window',bundle)(w);
const actual=w.emissiveAB.fixture('parry');
assert.equal(actual.trace.parries,1);assert.equal(actual.flash,1);assert.ok(actual.shake>0);
const report={ref,shaderBlob:(await Bun.$`git rev-parse ${ref+':src/render/shaders.ts'}`.text()).trim(),bundleSHA256:sha(bundle),inputs:inputs.sort((a,b)=>a.file.localeCompare(b.file)),config:cfg,order,
  mode:ordinaryControl?'matched ordinary/parry control':'parry flash/shake factors',scope:'Frozen scenes; the optional ordinary control uses the 24th ordinary combat tick. For the fixed successful-parry snapshot, flash controls 38 spark instances and the bright accent on the committed blade trail. Shake changes camera X; the render clock stays at 100ms. CPU submission is elapsed time inside render(). RAF intervals and GPU drain waits are separate.',
  actual:{sha256:sha(JSON.stringify(actual)),gameTime:actual.time,traceParries:actual.trace.parries,action:actual.boss.action,flash:actual.flash,shake:actual.shake},variants:{},blocks:[],errors:[],status:'prepared'};
assert.equal(report.shaderBlob,'e3c70732ac1954cadc42753533f49ba4ce8b590d');
assert.equal(inputs.find(f=>f.file==='src/render/scene.ts').sha256,'d270cc94520d22751d1fb2fbdf11094336f7031acf53e1f6c608b4146ad769d9');
const states={};
for(const name of forward){
  const copy=structuredClone(actual);
  if(name==='shake'||name==='neither')copy.flash=0;
  if(name==='sparks'||name==='neither')copy.shake=0;
  assert.deepEqual({...copy,flash:actual.flash,shake:actual.shake},actual);
  states[name]=copy;
  report.variants[name]={flash:copy.flash,shake:copy.shake,cameraOffsetX:copy.shake*.043*Math.sin(cfg.clock*103),stateSHA256:sha(JSON.stringify(copy))};
}
if(ordinaryControl){
  const ordinary=w.emissiveAB.fixture('ordinary');
  assert.equal(ordinary.trace.parries,0);assert.equal(ordinary.flash,0);assert.equal(ordinary.shake,0);
  states.ordinary=ordinary;
  report.variants.ordinary={gameTime:ordinary.time,flash:ordinary.flash,shake:ordinary.shake,cameraOffsetX:0,stateSHA256:sha(JSON.stringify(ordinary))};
}
// Record production drawElementsInstanced calls on a CPU sink; topology only.
globalThis.devicePixelRatio=1;
let depth=false,main=0,shadow=0;const constants=new Map(),noop=()=>{},yes=()=>true;
const context=new Proxy({}, {get(_,key){
  if(key==='getExtension')return ()=>null;if(key==='getParameter')return ()=>'SwiftShader recorder';
  if(key==='NO_ERROR')return 0;if(key==='getError')return ()=>0;if(key==='checkFramebufferStatus')return ()=>context.FRAMEBUFFER_COMPLETE;
  if(key==='viewport')return (_x,_y,w,h)=>{depth=w===384&&h===384;};
  if(key==='drawElementsInstanced')return (_m,n,_t,_offset,count)=>{if(depth)shadow+=n*count/3;else main+=n*count/3;};
  if(key.startsWith('create'))return ()=>({});if(key.startsWith('get'))return yes;
  if(key.toUpperCase()===key){if(!constants.has(key))constants.set(key,constants.size+1);return constants.get(key);}
  return noop;
}});
const dry=w.emissiveAB.createRenderer({clientWidth:cfg.width,clientHeight:cfg.height,getContext:()=>context});
for(const name of Object.keys(states)){
  main=shadow=0;dry.render(states[name],name==='both'?cfg.clock:0,true);
  Object.assign(report.variants[name],{main,shadow,fullscreen:3,refreshDraws:dry.stats.drawCalls});
}
assert.equal(report.variants.both.main-report.variants.shake.main,456);
assert.equal(report.variants.neither.main,report.variants.shake.main);
assert.equal(report.variants.both.main,report.variants.sparks.main);
assert.equal(new Set(forward.map(n=>report.variants[n].shadow)).size,1);
dry.dispose();
async function save(){await Bun.write(out+'/report.tmp',JSON.stringify(report,null,2));await rename(out+'/report.tmp',out+'/report.json');}
await save();console.log('Preflight',report.ref,report.actual,report.variants,'Receipt',out+'/report.json');
if(!process.argv.includes('--run'))process.exit(0);

function summary(values){const sorted=[...values].sort((a,b)=>a-b);return {n:sorted.length,min:sorted[0],p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1),mean:values.reduce((a,b)=>a+b,0)/values.length};}
const flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576','--disable-gpu-shader-disk-cache'];
let browser;
try{
  report.status='running';report.flags=flags;await save();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/workspace/ashenecho/tmp/chromium',headless:true,args:flags,timeout:30000});report.browser=browser.version();
  const page=await browser.newPage({viewport:{width:cfg.width,height:cfg.height},deviceScaleFactor:1});page.setDefaultTimeout(30000);
  page.on('crash',()=>report.errors.push('Page crashed'));page.on('pageerror',e=>report.errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(m.text()))report.errors.push(m.text());});
  await page.setContent('<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>');await page.addScriptTag({content:bundle});
  await page.evaluate(({states,cfg})=>{
    const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'}),r=window.emissiveAB.createRenderer(canvas);
    if(canvas.width!==cfg.width||canvas.height!==cfg.height||!/swiftshader/i.test(r.stats.renderer))throw Error('Incorrect framebuffer or renderer tier');
    if(JSON.stringify(states.both)!==JSON.stringify(window.emissiveAB.fixture('parry')))throw Error('Pinned browser game state differs');
    // Rotate through the same instance slots/cadence for all blocks. Each
    // following block submits exactly 24 scene frames at dt=0.
    r.render(states[Object.hasOwn(states,'ordinary')?'ordinary':'both'],cfg.clock);window.rig={r,gl,canvas,states};
  },{states,cfg});
  for(const [index,name] of order.entries()){
    let timer;
    const block=await Promise.race([page.evaluate(async({name,cfg})=>{
      const {r,gl,canvas,states}=window.rig,state=states[name];
      const one=new Uint8Array(4);
      const drain=()=>{const t=performance.now();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,one);return performance.now()-t;};
      // Each new renderer submission may return before the software backend
      // catches up. Drain the warmup before the first measured RAF, then
      // measure the remaining queue after the final interval.
      for(let i=0;i<cfg.warmup;i++){await new Promise(requestAnimationFrame);r.render(state,0);}
      const beforeDrainMs=drain(),submit=[],intervals=[],draws=[],triangles=[];
      await new Promise((resolve,reject)=>{
        let n=0,previous=0;
        function tick(ts){
          try{
            if(n)intervals.push(ts-previous);
            if(n===cfg.samples){resolve();return;}
            const start=performance.now();r.render(state,0);submit.push(performance.now()-start);
            draws.push(r.stats.drawCalls);triangles.push(r.stats.triangles);n++;previous=ts;requestAnimationFrame(tick);
          }catch(error){reject(error);}
        }
        requestAnimationFrame(tick);
      });
      // The default framebuffer may be discarded by the time the final RAF
      // callback runs. A fence after the last submission also covers previous
      // GPU work, independently of default-framebuffer retention.
      const begin=performance.now(),fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence)throw Error('Could not create GPU fence');gl.flush();
      for(;;){const status=gl.clientWaitSync(fence,0,0);if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)break;
        if(status===gl.WAIT_FAILED||performance.now()-begin>60000)throw Error('GPU drain failed');await new Promise(ok=>setTimeout(ok,5));}
      gl.deleteSync(fence);
      return {submit,intervals,draws,triangles,beforeDrainMs,afterFenceWaitMs:performance.now()-begin,stats:{...r.stats},glError:gl.getError(),lost:gl.isContextLost()};
    },{name,cfg}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Block timeout '+index+' '+name)),cfg.blockTimeoutMs);})]).finally(()=>clearTimeout(timer));
    const expected=report.variants[name];assert.equal(block.submit.length,cfg.samples);assert.equal(block.intervals.length,cfg.samples);
    assert.ok(block.triangles.every(t=>t===expected.main+3||t===expected.main+expected.shadow+3));assert.equal(block.draws.filter(n=>n===24).length,3);
    const item={index,name,...block,submitSummary:summary(block.submit),intervalSummary:summary(block.intervals)};
    report.blocks.push(item);await save();console.log('Block',index,name,item.submitSummary,item.intervalSummary,'post-fence',item.afterFenceWaitMs);
    assert.ok(!block.lost&&!block.glError&&!block.stats.errorCount);assert.deepEqual(report.errors,[]);
  }
  await page.evaluate(()=>window.rig.r.dispose());report.status='complete';
}catch(error){report.status='incomplete';report.errors.push(String(error));process.exitCode=1;}
finally{await save();await browser?.close();console.log(report.status,out+'/report.json');}
