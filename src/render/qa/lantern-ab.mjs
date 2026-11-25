import assert from 'node:assert/strict';
import {mkdir,rename} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

const ref='97acc6b12d51ecce17e4cdff0f622a12da905122',integration='7fa2ddf34975afaca468e950a30cc77fc77ec1ba';
const root=resolve(import.meta.dir,'../../..');process.chdir(root);
const out=resolve('src/render/.qa/lantern-results',new Date().toISOString().replaceAll(':','-')+'-'+process.pid);
await mkdir(out,{recursive:true});
const sha=x=>createHash('sha256').update(x).digest('hex');
const rib='p(S.Round,x+.34*a*Math.cos(t),base+.37*a,z+.34*a*Math.sin(t),.018*a,.36*a,.018*a,wood);';
const square='p(S.Box,x+.34*a*Math.cos(t),base+.37*a,z+.34*a*Math.sin(t),.018*a*Math.SQRT1_2,.36*a,.018*a*Math.SQRT1_2,wood,0,t);';
const scene=await Bun.$`git show ${ref+':src/render/scene.ts'}`.text();
assert.equal(scene.split(rib).length,2);
const variant=scene.replace(rib,square);
await Bun.write(out+'/baseline.ts',scene);await Bun.write(out+'/variant.ts',variant);
const diff=await Bun.$`diff -u -L a/src/render/scene.ts -L b/src/render/scene.ts ${out+'/baseline.ts'} ${out+'/variant.ts'}`.nothrow().quiet();
assert.equal(diff.exitCode,1);await Bun.write(out+'/rib.patch',diff.stdout);
assert.equal((await Bun.$`git diff --name-only ${ref} ${integration} -- src/game src/render`.text()).trim(),'');
const flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
const report={status:'preflight',ref,integration,flags,baselineSHA256:sha(scene),variantSHA256:sha(variant),patchSHA256:sha(diff.stdout),bundles:[],topology:[],captures:[],errors:[],
  scope:'Appearance only. Both variants use baseline shaders. At 1280 the QA-only software cap is raised; close camera eye (8.7,2.1,0.8) looks at (6.6,1.7,-1.4). World and shader clock zero. Shadow map is raw packed depth from texture level 0.'};
async function save(){await Bun.write(out+'/report.tmp',JSON.stringify(report,null,2));await rename(out+'/report.tmp',out+'/report.json');}
const cases=[];
for(const sceneName of ['ordinary','close'])for(const width of [704,1280])for(const name of ['baseline','variant']){
  const built=await Bun.build({entrypoints:['src/render/qa/lantern-fixture.mjs'],format:'iife',target:'browser',plugins:[{name:'pinned',setup(b){
    b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{
      const file=relative(root,path);let contents=await Bun.$`git show ${ref+':'+file}`.text();
      if(file==='src/render/scene.ts'&&name==='variant')contents=variant;
      if(file==='src/render/index.ts'){
        if(width===1280){assert.ok(contents.includes('(software?704:1920)'));contents=contents.replace('(software?704:1920)','(software?1280:1920)');}
        if(sceneName==='close'){
          const lines=/    const ex=mx\+[^\n]+\n    const tx=mx[^\n]+/;
          assert.ok(lines.test(contents));
          contents=contents.replace(lines,'    const ex=8.7,ey=2.1,ez=.8;\n    const tx=6.6,ty=1.7,tz=-1.4;');
        }
      }
      return {loader:'ts',contents};
    });
  }}]});
  assert.ok(built.success,built.logs.map(String).join('\n'));
  const code=await built.outputs[0].text();
  report.bundles.push({name,sceneName,width,sha256:sha(code)});cases.push({name,width,sceneName,code});
  if(sceneName==='ordinary'&&width===704){
    const w={};new Function('window',code)(w);const {parts,row}=w.lanternAB.topology();
    const main=row.reduce((a,b)=>a+b.main,0),shadow=row.reduce((a,b)=>a+b.shadow,0);
    report.topology.push({name,main,shadow,row,draws:row.filter(r=>r.main).length+row.filter(r=>r.shadow).length+3,parts:parts.length});
    if(name==='baseline')globalThis.referenceParts=parts;
    else{
      let changed=0;
      for(let i=0;i<parts.length;i++){
        const a=globalThis.referenceParts[i],b=parts[i];
        if(JSON.stringify(a)===JSON.stringify(b))continue;
        changed++;
        assert.ok(a[0]===1&&b[0]===0&&a[4]<=.02&&a[5]>.2);
        assert.deepEqual(a.slice(1,4),b.slice(1,4));assert.equal(a[5],b[5]);assert.equal(a[7],b[7]);
        assert.ok(Math.abs(a[4]*Math.SQRT1_2-b[4])<1e-12&&Math.abs(a[6]*Math.SQRT1_2-b[6])<1e-12);
      }
      assert.equal(changed,144);report.changedRibs=changed;delete globalThis.referenceParts;
    }
  }
}
assert.deepEqual(report.topology.map(t=>[t.main,t.shadow,t.draws]),[[82292,54548,24],[75380,47636,24]]);
await save();console.log('Preflight',report.changedRibs,report.topology.map(x=>[x.main,x.shadow]),out);
if(!process.argv.includes('--run'))process.exit(0);

async function capture({wantShadow}){
  const cv=document.querySelector('canvas'),api=window.lanternAB,r=api.createRenderer(cv),gl=cv.getContext('webgl2');
  try{
    r.render(api.state(),0,true);
    const png=cv.toDataURL().split(',')[1],stats={...r.stats};
    const getBytes=(w,h)=>{const bytes=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);};
    const rgba=getBytes(cv.width,cv.height);
    let packed=null;
    if(wantShadow){
      // The production renderer keeps its 384px software depth texture on unit 0.
      const vs='#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}',fs='#version 300 es\nprecision highp float;precision highp int;uniform highp sampler2D depth;out vec4 o;void main(){uint z=uint(round(texelFetch(depth,ivec2(gl_FragCoord.xy),0).r*16777215.));o=vec4(float(z>>16),float((z>>8)&255u),float(z&255u),255.)/255.;}';
      const program=gl.createProgram();
      for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));gl.attachShader(program,shader);gl.deleteShader(shader);}
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);gl.uniform1i(gl.getUniformLocation(program,'depth'),0);
      gl.viewport(0,0,384,384);gl.disable(gl.DEPTH_TEST);gl.disable(gl.DITHER);gl.drawArrays(gl.TRIANGLES,0,3);packed=getBytes(384,384);gl.deleteProgram(program);
    }
    return {png,rgba,packed,stats,glError:gl.getError(),lost:gl.isContextLost()};
  }finally{r.dispose();}
}
const baselines=new Map();
function compare(label,bytes,channels,name){
  if(name==='baseline'){baselines.set(label,bytes);return;}
  const previous=baselines.get(label);assert.equal(previous.length,bytes.length);
  let unequalPixels=0,maxDelta=0;
  for(let i=0;i<bytes.length;i+=channels){
    let delta=0;
    if(label==='shadow'){
      const z=(a)=>a[i]*65536+a[i+1]*256+a[i+2];
      delta=Math.abs(z(bytes)-z(previous));
    }else for(let j=0;j<3;j++)delta=Math.max(delta,Math.abs(bytes[i+j]-previous[i+j]));
    if(delta)unequalPixels++;maxDelta=Math.max(maxDelta,delta);
  }
  return {unequalPixels,maxDelta};
}
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/workspace/ashenecho/tmp/chromium',args:flags,headless:true,timeout:30000});report.browser=browser.version();
  for(const {code,name,sceneName,width} of cases){
    const height=width===704?396:720;
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});let timer;
    try{
      page.setDefaultTimeout(30000);page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(m.text()))report.errors.push(m.text());});
      await page.setContent('<style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>');await page.addScriptTag({content:code});
      const result=await Promise.race([page.evaluate(capture,{wantShadow:width===704&&sceneName==='ordinary'}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Scene exceeded 75s')),75000);})]);
      const {stats,glError,lost}=result,label=sceneName+'-'+width,bytes=Buffer.from(result.rgba,'base64');
      const item={name,label,stats,glError,lost,image:name+'-'+label+'.png',rgbaSHA256:sha(bytes),difference:compare(label,bytes,4,name)};
      report.captures.push(item);await Bun.write(out+'/'+item.image,Buffer.from(result.png,'base64'));
      assert.equal(stats.width,width);assert.equal(stats.height,height);assert.equal(stats.drawCalls,24);assert.equal(stats.triangles,name==='baseline'?136843:123019);assert.match(stats.renderer,/SwiftShader/i);
      assert.ok(!lost&&glError===0&&!stats.errorCount);assert.deepEqual(report.errors,[]);
      if(result.packed){
        const depth=Buffer.from(result.packed,'base64');assert.equal(depth.length,384*384*4);
        const gray=Buffer.alloc(384*384);for(let i=0;i<gray.length;i++)gray[i]=depth[i*4];
        let low=255,high=0;for(const v of gray){low=Math.min(low,v);high=Math.max(high,v);}
        assert.ok(high-low>5,'Flat shadow map: '+low+'..'+high);
        item.shadow={sha256:sha(depth),difference:compare('shadow',depth,4,name),image:name+'-shadow.png'};
        const convert=Bun.spawn(['convert','-size','384x384','-depth','8','gray:-','-flip',out+'/'+item.shadow.image],{stdin:gray});assert.equal(await convert.exited,0);
      }
      await save();
    }finally{clearTimeout(timer);await page.close();}
  }
  report.status='complete';
}catch(error){report.status='incomplete';report.errors.push(String(error));process.exitCode=1;}
finally{await save();await browser?.close();console.log(report.status,out+'/report.json');}
