import assert from 'node:assert/strict';
import {mkdir,rename} from 'node:fs/promises';
import {relative,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {addWindingSwitch,capProof} from './cap-candidate.mjs';

const root=resolve(import.meta.dir,'../../..');process.chdir(root);
const ref='431e38e1de8e24a505ff40c6d8103270c704b745';
const caps=process.argv.includes('--corrected-caps');
const out=resolve(caps?'src/render/.qa/cap-cull':'src/render/.qa/ball-cull',new Date().toISOString().replaceAll(':','-')+'-'+process.pid);
await mkdir(out,{recursive:true});
const hash=x=>createHash('sha256').update(x).digest('hex');
const cfg={width:704,height:396,warm:6,samples:12,deadlineMs:90_000};
const inputs=[];
const built=await Bun.build({entrypoints:['src/render/qa/emissive-fixture.mjs'],format:'iife',target:'browser',plugins:[{name:'exact-revision',setup(b){
  b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
    const file=relative(root,path);let contents=await Bun.$`git show ${ref+':'+file}`.text();
    inputs.push({file,sha256:hash(contents)});
    if(file==='src/render/index.ts'){
      if(caps)contents=addWindingSwitch(contents);
      const eligible=caps?'(i===S.Box||i===S.Round||i===S.Taper||i===S.Hat||i===S.Blade||i===S.Drop)':'i===S.Ball';
      const line=contents.split('\n').find(s=>s.includes('gpu.drawElementsInstanced('));
      assert.ok(line);assert.equal(contents.split(line).length,2);
      contents=contents.replace(line,`      const cullBall=!isDepth&&${eligible}&&globalThis.qaCullBall===true;
      if(cullBall)gpu.enable(gpu.CULL_FACE);
`+line+'\n      if(cullBall)gpu.disable(gpu.CULL_FACE);');
    }
    return {contents,loader:'ts'};
  });
}}]});assert.ok(built.success,built.logs.map(String).join('\n'));
const bundle=await built.outputs[0].text(),box={};new Function('window',bundle)(box);
const report={ref,mode:caps?'corrected-caps':'ball-only',capProof:caps?await capProof(ref,hash):[],inputs:inputs.sort((a,b)=>a.file.localeCompare(b.file)),bundleSHA256:hash(bundle),cfg,order:'A B B A',status:'prepared',errors:[],correctness:[],blocks:[],recordedDraws:[],
  scope:caps?'Original caps, winding-only, and corrected+cull use identical vertex/normal streams. Correctness compares both changes separately. ABBA measures original versus corrected+cull in the opaque color pass, with index switches before warmup.':'A/B share the QA-instrumented renderer. Only B enables default CCW/BACK culling around the opaque Ball draw of the color pass. Per-frame submission-start-to-fence wall time includes polling and driver overhead; no direct GPU timer or physical hardware claim.'};
// Exercise the actual instrumented draw sequence; infer phase from viewport.
let enabled=false,shadow=false,calls=[];const constants=new Map(),noop=()=>{};
const context=new Proxy({}, {get(_,key){
  if(key==='getExtension')return ()=>null;if(key==='getParameter')return ()=>'SwiftShader recorder';
  if(key==='NO_ERROR')return 0;if(key==='getError')return ()=>0;
  if(key==='checkFramebufferStatus')return ()=>context.FRAMEBUFFER_COMPLETE;
  if(key==='viewport')return (_x,_y,w,h)=>{shadow=w===384&&h===384;};
  if(key==='enable'||key==='disable')return cap=>{if(cap===context.CULL_FACE)enabled=key==='enable';};
  if(key==='drawArrays')return ()=>assert.ok(!enabled,'Fullscreen culling leaked');
  if(key==='drawElementsInstanced')return (_m,n,_type,_off,count)=>{if(enabled){assert.ok(!shadow);assert.ok(caps?[12*3,16*3,64*3].includes(n):n===168*3);calls.push({indices:n,count});}};
  if(key.startsWith('get'))return ()=>true;if(key.startsWith('create'))return ()=>({});
  if(key.toUpperCase()===key){if(!constants.has(key))constants.set(key,constants.size+1);return constants.get(key);}return noop;
}});
globalThis.devicePixelRatio=1;
const dry=box.emissiveAB.createRenderer({clientWidth:704,clientHeight:396,getContext:()=>context});
for(const scene of ['ordinary','parry'])for(const active of [false,true]){
  globalThis.qaCullBall=active;if(caps)globalThis.qaSetWinding(active);calls=[];dry.render(box.emissiveAB.fixture(scene),0,true);
  assert.equal(calls.length,active?(caps?6:1):0);assert.equal(dry.stats.drawCalls,24);assert.ok(!enabled);
  report.recordedDraws.push({scene,active,calls,triangles:dry.stats.triangles});
}
dry.dispose();
async function save(){await Bun.write(out+'/report.tmp',JSON.stringify(report,null,2));await rename(out+'/report.tmp',out+'/report.json');}
await save();console.log('Prepared',out+'/report.json',JSON.stringify(report.recordedDraws));
if(!process.argv.includes('--run'))process.exit(0);

const flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/workspace/ashenecho/tmp/chromium',headless:true,args:flags,timeout:30000});
  report.browser=browser.version();report.flags=flags;report.status='running';await save();
  const page=await browser.newPage({viewport:{width:cfg.width,height:cfg.height},deviceScaleFactor:1});page.setDefaultTimeout(30000);
  page.on('pageerror',e=>report.errors.push(String(e)));page.on('crash',()=>report.errors.push('Page crashed'));
  page.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(msg.text()))report.errors.push(msg.text());});
  await page.setContent('<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>');await page.addScriptTag({content:bundle});
  await page.evaluate(()=>{
    const cv=document.querySelector('canvas'),api=window.emissiveAB,r=api.createRenderer(cv),gl=cv.getContext('webgl2');
    if(gl.getParameter(gl.FRONT_FACE)!==gl.CCW||gl.getParameter(gl.CULL_FACE_MODE)!==gl.BACK)throw Error('Unexpected culling convention');
    const states={ordinary:api.fixture('ordinary'),parry:api.fixture('parry')};
    states.title=structuredClone(states.ordinary);states.title.phase='title';
    r.render(states.ordinary,.1);window.rig={r,gl,cv,states};
  });
  for(const check of (caps?['winding','cull']:['ball']))for(const scene of ['title','ordinary','parry']){
    const result=await page.evaluate(({scene,check})=>{
      const {r,gl,cv,states}=window.rig;const readings=[],images=[];
      for(const cull of [false,true]){
        if(check!=='ball')window.qaSetWinding(check==='winding'?cull:true);
        window.qaCullBall=check!=='winding'&&cull;r.render(states[scene],0,true);
        const bytes=new Uint8Array(cv.width*cv.height*4);gl.readPixels(0,0,cv.width,cv.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        readings.push(bytes);images.push(cv.toDataURL().split(',')[1]);
      }
      const [a,b]=readings;let changed=0,max=0,lo=255,hi=0;
      for(let i=0;i<a.length;i+=4){const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));if(d)changed++;max=Math.max(d,max);lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i]);}
      return {scene,check,changed,max,images:changed?images:[],redRange:hi-lo,glError:gl.getError(),stats:{...r.stats},lost:gl.isContextLost()};
    },{scene,check});
    if(result.images.length){
      for(let i=0;i<2;i++)await Bun.write(out+'/'+check+'-'+scene+'-'+(i?'cull':'baseline')+'.png',Buffer.from(result.images[i],'base64'));
    }
    delete result.images;report.correctness.push(result);await save();
    assert.equal(result.stats.width,704);assert.equal(result.stats.height,396);assert.match(result.stats.renderer,/swiftshader/i);
    assert.ok(result.redRange>30&&!result.glError&&!result.stats.errorCount&&!result.lost);assert.equal(result.changed,0,'Image changed; stop and review before timing');
  }
  for(const cull of [false,true,true,false])for(const scene of ['ordinary','parry']){
    let timer;const result=await Promise.race([page.evaluate(async({scene,cull,cfg,caps})=>{
      const {r,gl,states}=window.rig;if(caps)window.qaSetWinding(cull);window.qaCullBall=cull;
      const submit=[],completed=[],waits=[],rafIntervals=[],draws=[];let last=0;
      for(let frame=0;frame<cfg.warm+cfg.samples;frame++){
        const ts=await new Promise(requestAnimationFrame);
        const begin=performance.now();r.render(states[scene],0);const sent=performance.now();
        const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!fence)throw Error('No fence');gl.flush();
        for(;;){
          const status=gl.clientWaitSync(fence,0,0);
          if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED)break;
          if(status===gl.WAIT_FAILED||performance.now()-sent>30000)throw Error('Fence did not complete');
          await new Promise(resolve=>setTimeout(resolve,4));
        }
        const done=performance.now();gl.deleteSync(fence);
        if(frame>=cfg.warm){submit.push(sent-begin);waits.push(done-sent);completed.push(done-begin);rafIntervals.push(ts-last);draws.push(r.stats.drawCalls);}
        last=ts;
      }
      return {submit,completed,waits,rafIntervals,draws,glError:gl.getError(),stats:{...r.stats},lost:gl.isContextLost()};
    },{scene,cull,cfg,caps}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Block timeout')),cfg.deadlineMs);})]).finally(()=>clearTimeout(timer));
    report.blocks.push({scene,cull,...result});await save();assert.deepEqual(report.errors,[]);assert.ok(!result.lost&&!result.glError&&!result.stats.errorCount);
    assert.equal(result.draws.filter(n=>n===24).length,2);console.log('Completed block',report.blocks.length,scene,cull);
  }
  await page.evaluate(()=>window.rig.r.dispose());report.status='complete';
}catch(error){report.status='incomplete';report.errors.push(String(error));process.exitCode=1;}
finally{await save();await browser?.close();console.log(report.status,out+'/report.json');}
