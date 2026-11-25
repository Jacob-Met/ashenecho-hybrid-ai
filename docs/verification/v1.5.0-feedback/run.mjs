import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {chromium} from 'playwright';
const out=import.meta.dir,ref=(await Bun.$`git rev-parse HEAD`.text()).trim(),tree=(await Bun.$`git rev-parse HEAD^{tree}`.text()).trim();
assert.equal(ref,'dd6423f7c0c01f6d1da40dc58567c67b2a18ef62');assert.equal((await Bun.$`git status --short --untracked-files=no`.text()).trim(),'');
const {outputs,success}=await Bun.build({entrypoints:['src/render/.qa/cache-entry.ts'],format:'iife',target:'browser'});assert.ok(success);
const code=await outputs[0].text(),hash=value=>createHash('sha256').update(value).digest('hex');
const report={ref,tree,bundleSHA256:hash(code),scope:'Real combat/parry and unmodified WebGL2 scene. No HUD. Two startup submissions then fixed 60Hz game steps in one JavaScript task, without changing query availability. Stop game and renderer clock at the expired flash; record two admitted composites. Synchronous pixel reads are QA-only. No timing or FPS measurement.',errors:[],status:'started'};
const save=()=>Bun.write(join(out,'report.json'),JSON.stringify(report,null,2));
await save();
let browser;
try{
 report.binary='/workspace/ashenecho/tmp/chromium';report.flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
 browser=await chromium.launch({executablePath:report.binary,args:report.flags,headless:true,timeout:15000});report.browser=browser.version();
 const page=await browser.newPage({viewport:{width:704,height:396},deviceScaleFactor:1});page.on('crash',()=>report.errors.push('page crashed'));page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 await page.setContent('<style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>');await page.addScriptTag({content:code});
 const result=await page.evaluate(async()=>{
  const cv=document.querySelector('canvas'),renderer=window.makeRenderer(cv),gl=cv.getContext('webgl2'),game=window.makeGame(),s=game.state;
  const input={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
  game.start();renderer.clearTransientFeedback(s);
  let steps=0;const dt=1/60;while(steps<240 && !(s.boss.action==='windup'&&s.boss.windup<=.11)){game.step(dt,input);steps++;}
  if(steps===240)throw Error('No windup');
  let submitted=0;function render(delta){const accepted=renderer.render(s,delta);if(accepted)submitted++;return accepted;}
  const initial=[render(dt),render(dt)];if(!initial.every(Boolean))throw Error('No initial pool');
  const before={steps,time:s.time,parries:s.trace.parries,submitted,stats:{...renderer.stats}};
  let event=null,after=0;
  while(after<24 && steps<320){
    input.parry=!s.trace.parries&&s.boss.action==='windup'&&s.boss.windup<.09;
    game.step(dt,input);steps++;
    const accepted=render(dt);if(accepted)throw Error('Query unexpectedly became available during blocked interval');
    if(s.trace.parries&&!event)event={steps,time:s.time,parries:s.trace.parries,flash:s.flash,accepted,contactX:s.player.x*.55+s.boss.x*.45,contactZ:s.player.z*.55+s.boss.z*.45};
    else if(event)after++;
  }
  if(!event||after!==24||s.flash!==0)throw Error('Expected expired real parry');
  const expired={steps,after,time:s.time,flash:s.flash,shake:s.shake,trace:{...s.trace},submitted,stats:{...renderer.stats}};
  const images=[],readbacks=[],frames=[];
  for(let i=0;i<2;i++){
   let accepted=false;const deadline=performance.now()+15000;
   while(!accepted&&performance.now()<deadline){await new Promise(requestAnimationFrame);accepted=render(0);}
   if(!accepted)throw Error('Admission timeout');
   frames.push({submitted,flash:s.flash,time:s.time,stats:{...renderer.stats}});
   const rgba=new Uint8Array(cv.width*cv.height*4);gl.readPixels(0,0,cv.width,cv.height,gl.RGBA,gl.UNSIGNED_BYTE,rgba);readbacks.push(rgba);
   images.push(cv.toDataURL('image/png').split(',')[1]);
  }
  const [a,b]=readbacks;let changed=0,max=0,energy=0,minX=cv.width,minY=cv.height,maxX=-1,maxY=-1;
  for(let i=0;i<a.length;i+=4){
   const diff=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));max=Math.max(max,diff);energy+=diff;
   if(diff){const x=(i/4)%cv.width,y=cv.height-1-Math.floor(i/(4*cv.width));changed++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  }
  const glError=gl.getError(),lost=gl.isContextLost();
  renderer.dispose();return {images,before,event,expired,frames,difference:{changed,max,energy,minX,minY,maxX,maxY},glError,lost,pendingAfterDispose:renderer.stats.pendingQueries};
 });
 const {images,...data}=result;report.result=data;report.files=[];
 for(let i=0;i<images.length;i++){const file=['01-retained-contact.png','02-following-dry.png'][i],buf=Buffer.from(images[i],'base64');await Bun.write(join(out,file),buf);report.files.push({file,bytes:buf.length,sha256:hash(buf)});}
 assert.equal(data.before.stats.pendingQueries,2);assert.match(data.before.stats.renderer,/SwiftShader/);assert.equal(data.expired.submitted,2);assert.equal(data.expired.flash,0);assert.equal(data.expired.trace.parries,1);assert.equal(data.frames[0].submitted,3);assert.equal(data.frames[1].submitted,4);
 assert.equal(data.frames[0].stats.drawCalls,data.frames[1].stats.drawCalls);assert.ok(data.frames[0].stats.triangles>data.frames[1].stats.triangles);
 assert.ok(data.difference.changed>20&&data.difference.max>32);assert.deepEqual(report.errors,[]);assert.ok(!data.glError&&!data.lost&&!data.frames[1].stats.errorCount);report.status='passed';
} catch(e){report.status='failed';report.failure=String(e);process.exitCode=1;}
finally{await browser?.close();await save();console.log(JSON.stringify(report));}
