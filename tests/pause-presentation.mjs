import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';

const out=process.env.ASHEN_MEDIA||'media';
const dist=resolve('dist'),report={status:'pending',build:null,browserVersion:null,errors:[],captures:{},checks:{},frameWaits:[]};
const executablePath=process.env.CHROMIUM_PATH||[chromium.executablePath(),'/workspace/ashenecho/tmp/chromium','/usr/bin/chromium'].find(p=>existsSync(p));
let browser,server,watchdog;
function serve(){
  return Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){
    const path=decodeURIComponent(new URL(req.url).pathname);
    if(path==='/away')return new Response('<!doctype html><title>Away</title><link rel="icon" href="data:,">',{headers:{'Content-Type':'text/html'}});
    const filePath=resolve(dist,'.'+(path==='/'?'/index.html':path));
    if(!filePath.startsWith(dist+sep))return new Response(null,{status:403});
    const file=Bun.file(filePath);
    return await file.exists()?new Response(file,{headers:{'Cache-Control':'no-cache'}}):new Response(null,{status:404});
  }});
}
function installProbe(){
  const totals={drawArrays:0,drawElements:0,drawRangeElements:0,drawArraysInstanced:0,drawElementsInstanced:0};
  for(const key of Object.keys(totals)){
    const native=WebGL2RenderingContext.prototype[key];
    WebGL2RenderingContext.prototype[key]=function(...args){
      if(this.canvas.id==='arena')totals[key]++;
      return native.apply(this,args);
    };
  }
  const visibility=[];
  document.addEventListener('visibilitychange',event=>visibility.push({hidden:document.hidden,trusted:event.isTrusted}));
  window.__ASHEN_PAUSE_PROBE__={totals,visibility,frames(n,afterSerial){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Animation callback probe timed out')),20_000);
      function done(){
        const a=window.__ASHENECHO__;
        const presented=afterSerial===null||(a.presentations>afterSerial&&a.presentationPending===false);
        if(--n<=0&&presented){clearTimeout(timer);resolve();}
        else requestAnimationFrame(done);
      }
      requestAnimationFrame(done);
    });
  }};
}
async function frames(page,requestedFrames,stage,afterSerial=null,before) {
  const wait={stage,requestedFrames,afterSerial,startedAt:new Date().toISOString(),status:'sampling',before:null};
  report.frameWaits.push(wait);
  try {
    const s=before??await sample(page);
    wait.before={phase:s.phase,paused:s.paused,hidden:s.hidden,time:s.time,draws:s.draws,presentations:s.presentations,presentationPending:s.presentationPending};
    wait.status='waiting';
    console.log(wait.startedAt,stage,'awaiting',requestedFrames,'animation callbacks',wait.before);
    await page.evaluate(([n,serial])=>window.__ASHEN_PAUSE_PROBE__.frames(n,serial),[requestedFrames,afterSerial]);
    wait.status='completed';
  } catch(error) {
    wait.status='failed';
    wait.error=String(error?.message||error);
    throw error;
  }
}
async function sample(page){
  return page.evaluate(()=>{
    const a=window.__ASHENECHO__,s=a.snapshot(),p=window.__ASHEN_PAUSE_PROBE__,perf=a.performance();
    return {run:s.run,time:s.time,x:s.player.x,phase:s.phase,paused:a.paused,hidden:document.hidden,
      presentations:a.presentations,presentationPending:a.presentationPending,
      draws:Object.values(p.totals).reduce((sum,n)=>sum+n,0),methods:{...p.totals},
      width:perf.width,height:perf.height,glErrors:perf.errors,
      perf:{fps:perf.fps,drawCalls:perf.drawCalls,triangles:perf.triangles,samples:perf.samples,cpuP95:perf.cpuP95,frameP95:perf.frameP95,sampleScope:perf.sampleScope}};
  });
}
async function capture(page,name){
  const r=await page.locator('#arena').boundingBox();
  const clip={x:Math.round(r.x+r.width*.08),y:Math.round(r.y+r.height*.19),
    width:Math.floor(r.width*.84),height:Math.floor(r.height*.57)};
  const file='pause-'+name+'.png';
  const png=await page.screenshot({clip,path:out+'/'+file,timeout:30_000});
  // Analyze the composited page PNG. The side strips omit the central pause typography.
  const metrics=await page.evaluate(async encoded=>{
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    const result=new OffscreenCanvas(image.width,image.height),ctx=result.getContext('2d');
    ctx.drawImage(image,0,0);image.close();
    const rgba=ctx.getImageData(0,0,result.width,result.height).data;
    const colors=new Set();let min=255,max=0;
    for(let y=0;y<result.height;y+=3)for(let x=0;x<result.width;x+=3){
      if(x>result.width*.16&&x<result.width*.84)continue;
      const i=(y*result.width+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2],l=(r+2*g+b)/4;
      min=Math.min(min,l);max=Math.max(max,l);colors.add((r<<16)|(g<<8)|b);
    }
    const digest=await crypto.subtle.digest('SHA-256',rgba);
    return {pixelHash:Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''),
      distinctSideColors:colors.size,sideLumaSpan:max-min};
  },png.toString('base64'));
  report.captures[name]={file,clip,...metrics};
  assert.ok(metrics.distinctSideColors>=8&&metrics.sideLumaSpan>=4,name+' has insufficient scene detail outside pause UI');
  return metrics.pixelHash;
}
async function stable(page,name){
  const before=await sample(page);
  assert.equal(before.presentationPending,false,name+' still awaits a redraw');
  await frames(page,4,'stability: '+name,null,before);
  const after=await sample(page);
  assert.equal(after.presentations,before.presentations,name+' submitted a new frozen frame');
  assert.equal(after.presentationPending,false);
  assert.equal(after.paused,true);assert.equal(after.draws,before.draws,name+' submitted draws while frozen');
  assert.equal(after.time,before.time);assert.equal(after.run,before.run);assert.equal(after.glErrors,0);
  for(const key of ['samples','cpuP95','frameP95'])assert.equal(after.perf[key],before.perf[key],name+' changed '+key+' without a presentation');
  report.checks[name]={before,after};
  return after;
}
async function run(){
  const context=await browser.newContext({viewport:{width:800,height:450},deviceScaleFactor:1});
  await context.addInitScript(installProbe);
  const page=await context.newPage();
  page.setDefaultTimeout(40_000);
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(server.url.href);
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready,null,{polling:100});
  report.build=await page.evaluate(async()=>{
    const response=await fetch('/build.json');if(!response.ok)throw new Error('Missing build.json');return response.json();
  });
  for(const key of ['sourceCommit','sourceTree'])assert.match(report.build[key],/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
  assert.equal(report.build.sourceDirty,false,'Pause gate requires a clean build');assert.ok(report.build.version);
  await page.locator('#start').click();await page.waitForFunction(()=>document.getElementById('ui').dataset.phase==='combat');
  await page.waitForFunction(()=>{const p=window.__ASHENECHO__.performance();return p.samples>0&&p.fps>0&&p.drawCalls>0;},null,{polling:100});
  await page.keyboard.down('d');await frames(page,4,'held movement');await page.keyboard.up('d');
  const active=await sample(page);assert.ok(active.draws>0&&active.x>0);
  assert.ok(Number.isSafeInteger(active.presentations)&&active.presentations>0,'Missing submission serial');
  assert.equal(typeof active.presentationPending,'boolean');
  await page.keyboard.press('Escape');await page.locator('#resume').waitFor({state:'visible'});await frames(page,2,'initial pause',active.presentations);
  const first=await capture(page,'frozen');
  const frozen=await stable(page,'frozen');
  await page.waitForFunction(()=>{const p=window.__ASHENECHO__.performance();return p.fps===0&&p.drawCalls===0;},null,{polling:100,timeout:15_000});
  const idleWindow=await sample(page);
  assert.equal(idleWindow.draws,frozen.draws);assert.equal(idleWindow.perf.triangles,0);
  for(const key of ['samples','cpuP95','frameP95'])assert.equal(idleWindow.perf[key],frozen.perf[key]);
  report.checks.idleReport=idleWindow;
  assert.equal(await capture(page,'frozen-repeat'),first,'Unchanged paused page region changed pixels');
  const away=await context.newPage();await away.goto(new URL('/away',server.url).href);await away.bringToFront();
  // Some headless builds keep every page visible. Keep that handler-only check labelled.
  let nativeHidden=true;
  try {await page.waitForFunction(()=>document.hidden,null,{polling:50,timeout:1500});}
  catch {nativeHidden=false;}
  if(!nativeHidden)await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hidden=await sample(page);
  await page.bringToFront();
  if(!nativeHidden)await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>!document.hidden,null,{polling:50});
  await frames(page,3,'return to visibility',hidden.presentations);
  await away.close();
  const visible=await stable(page,'visible-return');
  assert.equal(visible.run,hidden.run);assert.equal(visible.time,hidden.time);
  assert.ok(visible.draws>hidden.draws,'Returning to visibility must redraw the frozen scene');
  const returned=await capture(page,'visible');
  report.checks.visibility={method:nativeHidden?'Observed browser tab transition':'Synthetic visibilitychange; headless tabs both visible',
    samePixels:returned===first,events:await page.evaluate(()=>window.__ASHEN_PAUSE_PROBE__.visibility)};

  const originalSize=await sample(page);
  await page.setViewportSize({width:844,height:390});
  await page.waitForFunction(prior=>{
    const p=window.__ASHENECHO__.performance(),totals=window.__ASHEN_PAUSE_PROBE__.totals;
    const a=window.__ASHENECHO__;
    return (p.width!==prior.width||p.height!==prior.height)&&Object.values(totals).reduce((a,b)=>a+b,0)>prior.draws&&
      a.presentations>prior.presentations&&a.presentationPending===false;
  },originalSize,{polling:80});
  const resized=await stable(page,'paused-resize');
  assert.equal(resized.time,visible.time);assert.equal(resized.run,visible.run);
  await capture(page,'resized');

  // All three actual actions run in one JS task. No active frame can paint the new run first.
  const edge=await page.evaluate(()=>{
    const a=window.__ASHENECHO__,p=window.__ASHEN_PAUSE_PROBE__;
    const oldRun=a.snapshot().run,presentations=a.presentations,draws=Object.values(p.totals).reduce((x,y)=>x+y,0);
    document.getElementById('resume').click();
    a.retry();
    document.getElementById('pause').click();
    return {oldRun,newRun:a.snapshot().run,paused:a.paused,draws,presentations};
  });
  assert.ok(edge.newRun>edge.oldRun&&edge.paused);
  await frames(page,3,'retry then pause',edge.presentations);
  const retried=await stable(page,'retry-then-pause');
  assert.equal(retried.run,edge.newRun);assert.equal(retried.time,0);assert.equal(retried.x,0);
  assert.ok(retried.draws>edge.draws,'Reset duel was never drawn before resting in pause');
  await capture(page,'retry-frozen');
  await page.locator('#resume').click();await frames(page,4,'resumed combat',retried.presentations);
  await page.waitForFunction(lastSamples=>{
    const p=window.__ASHENECHO__.performance();
    // The rolling sample count stops growing at the 600-entry ring capacity.
    return p.fps>0&&p.drawCalls>0&&(p.samples>lastSamples||(p.samples===600&&lastSamples===600));
  },retried.perf.samples,{polling:100,timeout:15_000});
  const resumed=await sample(page);
  assert.equal(resumed.paused,false);assert.equal(resumed.run,edge.newRun);
  assert.ok(resumed.time>retried.time&&resumed.draws>retried.draws);
  assert.equal(resumed.glErrors,0);
  report.checks.resume={before:retried,after:resumed};
  assert.deepEqual(report.errors,[]);
}
try{
  await mkdir(out,{recursive:true});
  assert.ok(existsSync(resolve(dist,'build.json')),'Build the game before running the pause presentation gate');
  server=serve();
  browser=await chromium.launch({headless:true,executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
  report.browserVersion=browser.version();
  const deadline=new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(new Error('Pause presentation gate exceeded 180 s')),180_000);});
  await Promise.race([run(),deadline]);
  report.status='passed';
}catch(error){
  report.status='failed';report.failure=String(error?.message||error);
  report.lastFrameWaitAtFailure=structuredClone(report.frameWaits.at(-1)??null);
  throw error;
}finally{
  clearTimeout(watchdog);await browser?.close();server?.stop(true);
  await Bun.write(out+'/pause-presentation.json',JSON.stringify(report,null,2)+'\n');
}
