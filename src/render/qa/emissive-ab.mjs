import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,rename} from 'node:fs/promises';
import {relative,resolve} from 'node:path';
import {chromium} from 'playwright';

const refs=['97acc6b12d51ecce17e4cdff0f622a12da905122','10b9491789be3f19662460420544a37b3fa95ede'];
const shaders=['e3c70732ac1954cadc42753533f49ba4ce8b590d','ac3a6e3544b43c28a55fde90640599b7fa126a1f'];
const config={width:704,height:396,warmup:6,samples:18,sceneDeadlineMs:75_000};
const scenes=['ordinary','parry'];
const flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576','--disable-gpu-shader-disk-cache'];
const hash=data=>createHash('sha256').update(data).digest('hex');
const root=resolve(import.meta.dir,'../../..');
process.chdir(root);
const bundles=[],pins=[];
assert.equal((await Bun.$`git diff --name-only ${refs[0]} ${refs[1]}`.text()).trim(),'src/render/shaders.ts');
for(const [index,ref] of refs.entries()){
  const shader=(await Bun.$`git rev-parse ${ref+':src/render/shaders.ts'}`.text()).trim();
  assert.equal(shader,shaders[index]);
  const inputs=[];
  const built=await Bun.build({entrypoints:['src/render/qa/emissive-fixture.mjs'],target:'browser',format:'iife',plugins:[{
    name:'exact-revision',setup(build){
      build.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
        const file=relative(root,path);
        inputs.push(file);
        return {loader:'ts',contents:await Bun.$`git show ${ref+':'+file}`.text()};
      });
    },
  }]});
  if(!built.success)throw Error(built.logs.map(String).join('\n'));
  const code=await built.outputs[0].text();
  const sandbox={};
  // CPU-only fixture preflight uses the very same bundled game; makeRenderer is never called here.
  new Function('window',code)(sandbox);
  const states=scenes.map(scene=>sandbox.emissiveAB.fixture(scene));
  const pin={ref,shader,bundleSHA256:hash(code),inputs:inputs.sort(),fixtures:states.map(s=>({time:s.time,phase:s.phase,flash:s.flash,parries:s.trace.parries,stateSHA256:hash(JSON.stringify(s))}))};
  pins.push(pin);bundles.push(code);
  console.log('Prepared',JSON.stringify(pin));
}
assert.deepEqual(pins[0].fixtures,pins[1].fixtures);
assert.ok(pins[0].inputs.includes('src/render/shaders.ts'));
assert.deepEqual(pins[0].inputs,pins[1].inputs);
if(!process.argv.includes('--run')){
  console.log('CPU preflight passed. Pass --run for the browser A/B.');
  process.exit(0);
}

const out=resolve('src/render/.qa/emissive-results',new Date().toISOString().replaceAll(':','-')+'-'+process.pid);
await mkdir(out,{recursive:true});
const report={status:'incomplete',pins,config,flags,order:'ABBA; ordinary then parry within each block',errors:[],correctness:[],timing:[],
  scope:'Software WebGL2. Fixed game state and 0.1s render clock. Submission duration is elapsed main-thread time inside render(), which may include driver stalls. RAF intervals are next callback timestamps. No readPixels, finish, or pixel hashing in the timed sequence.'};
console.log('Receipt',out+'/report.json');
async function save(){
  await Bun.write(out+'/report.tmp',JSON.stringify(report,null,2));
  await rename(out+'/report.tmp',out+'/report.json');
}
function summary(samples){
  const sorted=[...samples].sort((a,b)=>a-b);
  const quantile=q=>sorted[Math.ceil(q*sorted.length)-1];
  return {count:sorted.length,min:sorted[0],p50:quantile(.50),p95:quantile(.95),max:sorted.at(-1),mean:sorted.reduce((sum,n)=>sum+n,0)/sorted.length};
}
function difference(a,b){
  assert.equal(a.length,b.length);
  let unequalPixels=0,maxChannelDelta=0;
  for(let i=0;i<a.length;i+=4){
    let delta=0;
    for(let j=0;j<4;j++)delta=Math.max(delta,Math.abs(a[i+j]-b[i+j]));
    if(delta)unequalPixels++;
    maxChannelDelta=Math.max(delta,maxChannelDelta);
  }
  return {unequalPixels,maxChannelDelta};
}
async function capture({scene,timing,config}){
  const canvas=document.querySelector('canvas');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
  if(!gl)throw Error('Missing WebGL2');
  const links=[],link=gl.linkProgram;
  gl.linkProgram=program=>{
    link.call(gl,program);
    links.push({linked:gl.getProgramParameter(program,gl.LINK_STATUS),log:gl.getProgramInfoLog(program)});
  };
  let renderer;
  try{
    const state=window.emissiveAB.fixture(scene);
    renderer=window.emissiveAB.createRenderer(canvas);
    if(canvas.width!==config.width||canvas.height!==config.height)throw Error('Framebuffer dimensions differ');
    renderer.render(state,.1);
    const submitMs=[],rafMs=[],drawCalls=[];
    let pixels;
    if(timing){
      await new Promise((ok,fail)=>{
        let frame=0,last=0;
        function tick(now){
          try{
            if(frame>config.warmup)rafMs.push(now-last);
            if(frame===config.warmup+config.samples){ok();return;}
            const begin=performance.now();
            renderer.render(state,0);
            const end=performance.now();
            if(frame>=config.warmup){submitMs.push(end-begin);drawCalls.push(renderer.stats.drawCalls);}
            frame++;last=now;requestAnimationFrame(tick);
          }catch(error){fail(error);}
        }
        requestAnimationFrame(tick);
      });
    }else{
      renderer.render(state,0,true);
      const bytes=new Uint8Array(canvas.width*canvas.height*4);
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      let raw='';
      for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
      pixels=btoa(raw);
    }
    return {links,scene,stats:{...renderer.stats},stateTime:state.time,parries:state.trace.parries,
      glError:gl.getError(),contextLost:gl.isContextLost(),submitMs,rafMs,drawCalls,pixels};
  }catch(error){
    return {error:String(error),links,glError:gl.getError(),contextLost:gl.isContextLost()};
  }finally{renderer?.dispose();gl.linkProgram=link;}
}

let browser;
const originals=new Map();
async function block(variant,timing){
  const page=await browser.newPage({viewport:{width:config.width,height:config.height},deviceScaleFactor:1});
  page.setDefaultTimeout(30_000);
  page.on('crash',()=>report.errors.push('Browser page crashed'));
  page.on('pageerror',err=>report.errors.push(String(err)));
  page.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(msg.text()))report.errors.push(msg.text());});
  try{
    await page.setContent('<style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>');
    await page.addScriptTag({content:bundles[variant]});
    for(const scene of scenes){
      let timer;
      const result=await Promise.race([
        page.evaluate(capture,{scene,timing,config}),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Scene deadline: '+scene)),config.sceneDeadlineMs);}),
      ]).finally(()=>clearTimeout(timer));
      if(result.error){report.errors.push({variant,scene,...result});throw Error(result.error);}
      const bytes=result.pixels?Buffer.from(result.pixels,'base64'):null;
      delete result.pixels;
      const item={variant,ref:refs[variant],...result};
      (timing?report.timing:report.correctness).push(item);
      assert.ok(item.links.length===5&&item.links.every(p=>p.linked));
      assert.ok(!item.contextLost&&item.glError===0&&item.stats.errorCount===0);
      assert.match(item.stats.renderer,/swiftshader/i);assert.deepEqual(report.errors,[]);
      if(timing){
        assert.equal(item.rafMs.length,config.samples);assert.equal(item.submitMs.length,config.samples);
        item.submitSummary=summary(item.submitMs);item.rafSummary=summary(item.rafMs);
      }else{
        assert.equal(bytes.length,config.width*config.height*4);
        let low=255,high=0;
        for(let i=0;i<bytes.length;i+=4){low=Math.min(low,bytes[i]);high=Math.max(high,bytes[i]);}
        assert.ok(high-low>30,'Flat capture');
        item.rgbaSHA256=hash(bytes);
        if(variant){
          item.difference=difference(originals.get(scene),bytes);
          assert.equal(item.difference.unequalPixels,0,'Stop before timing: pixels differ for '+scene);
        }else originals.set(scene,bytes);
      }
      await save();console.log(timing?'timing':'pixels',variant,scene,item.rgbaSHA256||item.rafSummary);
    }
  }finally{await page.close();}
}
await save();
try{
  const executablePath=process.env.CHROMIUM_PATH||'/workspace/ashenecho/tmp/chromium';
  browser=await chromium.launch({executablePath,headless:true,args:flags,timeout:30_000});
  report.browser=browser.version();report.executablePath=executablePath;
  for(const variant of [0,1])await block(variant,false);
  for(const variant of [0,1,1,0])await block(variant,true);
  report.aggregate=[];
  for(const variant of [0,1])for(const scene of scenes){
    const blocks=report.timing.filter(x=>x.variant===variant&&x.scene===scene);
    report.aggregate.push({variant,scene,submitMs:summary(blocks.flatMap(x=>x.submitMs)),rafMs:summary(blocks.flatMap(x=>x.rafMs))});
  }
  report.status='complete';
}catch(error){
  report.errors.push(String(error));process.exitCode=1;
}finally{
  await save();
  await browser?.close();
  console.log('Result',report.status,out+'/report.json');
}
