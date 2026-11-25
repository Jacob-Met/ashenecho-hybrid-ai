import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const out=process.env.ASHEN_MEDIA||'media';
const executablePath=process.env.CHROMIUM_PATH||[
  chromium.executablePath(),'/workspace/ashenecho/tmp/chromium','/usr/bin/chromium',
].find(path=>existsSync(path));
const report={build:null,browserVersion:null,executablePath:executablePath||'Playwright default',
  synthetic:{status:'pending'},navigation:{status:'pending',restored:null},errors:[]};
const dist=resolve('dist');
const stepTimeout=40_000;
let browser,server;

function serve() {
  return Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){
    const path=decodeURIComponent(new URL(request.url).pathname);
    if(path==='/away')return new Response('<!doctype html><title>Away</title><link rel="icon" href="data:,"><p>History traversal destination.</p>',
      {headers:{'Content-Type':'text/html; charset=utf-8'}});
    const filePath=resolve(dist,'.'+(path==='/'?'/index.html':path));
    if(!filePath.startsWith(dist+sep))return new Response('Forbidden',{status:403});
    const file=Bun.file(filePath);
    return await file.exists()?new Response(file,{headers:{'Cache-Control':'no-cache'}}):new Response('Not found',{status:404});
  }});
}

// Observe scheduled callbacks, but use the native scheduler for our own samples.
// No simulation snapshots or input injection occur in the animation-frame loop.
function installProbe() {
  const request=window.requestAnimationFrame.bind(window);
  const cancel=window.cancelAnimationFrame.bind(window);
  const pending=new Set(),events=[];
  let requests=0;
  window.requestAnimationFrame=callback=>{
    const handle=request(time=>{pending.delete(handle);callback(time);});
    pending.add(handle);requests++;
    return handle;
  };
  window.cancelAnimationFrame=handle=>{pending.delete(handle);cancel(handle);};
  for(const type of ['pageshow','pagehide'])addEventListener(type,event=>{
    events.push({type,persisted:event.persisted,trusted:event.isTrusted});
  });
  window.__ASHEN_LIFECYCLE_PROBE__={
    // Only compared within this history traversal, including non-secure documents.
    documentId:performance.timeOrigin.toString(36)+'-'+Math.random().toString(36).slice(2),
    events,get pending(){return pending.size;},get requests(){return requests;},
    frames(count){return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('Animation sampling timed out')),20_000);
      function next(){if(--count>0)request(next);else{clearTimeout(timer);resolve();}}
      request(next);
    });},
  };
}
async function sample(page) {
  return page.evaluate(()=>{
    const a=window.__ASHENECHO__,p=window.__ASHEN_LIFECYCLE_PROBE__,s=a.snapshot();
    return {run:s.run,phase:s.phase,time:s.time,x:s.player.x,z:s.player.z,ready:a.ready,
      parked:a.parked,paused:a.paused,suspended:a.suspended,pendingRAF:p.pending,requests:p.requests,documentId:p.documentId};
  });
}
const frames=(page,n)=>page.evaluate(n=>window.__ASHEN_LIFECYCLE_PROBE__.frames(n),n);
const transition=(page,type,persisted)=>page.evaluate(({type,persisted})=>{
  dispatchEvent(new PageTransitionEvent(type,{persisted}));
},{type,persisted});

async function startDuel(page) {
  await page.goto(server.url.href,{waitUntil:'load'});
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready,null,{polling:100});
  const build=await page.evaluate(async()=>{
    const response=await fetch('/build.json');
    if(!response.ok)throw new Error('Could not read source build');
    const {sourceCommit,sourceTree,sourceDirty,version}=await response.json();
    return {sourceCommit,sourceTree,sourceDirty,version};
  });
  assert.match(build.sourceCommit,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  assert.match(build.sourceTree,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
  assert.equal(typeof build.sourceDirty,'boolean','Build sourceDirty must be a boolean');
  assert.ok(typeof build.version==='string'&&build.version);
  if(report.build)assert.deepEqual(build,report.build);else report.build=build;
  await page.locator('#start').click();
  await page.waitForFunction(()=>document.querySelector('#ui').dataset.phase==='combat',null,{polling:100});
}

async function synthetic(page) {
  await startDuel(page);
  const initial=await sample(page);
  assert.equal(initial.pendingRAF,1,'Expected one game frame chain before parking');
  await page.keyboard.down('d');
  await frames(page,4);
  const moving=await sample(page);
  assert.ok(moving.x>initial.x,'Held movement did not reach simulation');
  await transition(page,'pagehide',true);
  const parked=await sample(page);
  assert.equal(parked.parked,true);assert.equal(parked.suspended,true);
  assert.equal(parked.ready,true);assert.equal(parked.pendingRAF,0);
  await frames(page,4);
  assert.equal((await sample(page)).time,parked.time,'Parked simulation advanced');

  await transition(page,'pageshow',true);
  const restored=await sample(page);
  assert.equal(restored.run,initial.run);assert.equal(restored.parked,false);
  assert.equal(restored.paused,false);assert.equal(restored.suspended,false);
  assert.equal(restored.pendingRAF,1);
  await page.evaluate(()=>dispatchEvent(new KeyboardEvent('keyup',{code:'KeyJ'})));
  await frames(page,4);
  const advancing=await sample(page);
  assert.ok(advancing.time>parked.time);
  assert.equal(advancing.x,parked.x,'An unrelated keyup revived held movement');
  await page.keyboard.up('d');
  // Compare inside one task so naturally occurring rAFs cannot affect either count.
  const duplicate=await page.evaluate(()=>{
    const a=window.__ASHENECHO__,p=window.__ASHEN_LIFECYCLE_PROBE__;
    const time=a.snapshot().time,count=p.requests;
    dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    return {unchangedTime:a.snapshot().time===time,newRequests:p.requests-count,pending:p.pending};
  });
  assert.deepEqual(duplicate,{unchangedTime:true,newRequests:0,pending:1});

  await page.keyboard.press('Escape');
  const manual=await sample(page);assert.equal(manual.paused,true);
  await transition(page,'pagehide',true);await transition(page,'pageshow',true);
  await frames(page,3);
  const returned=await sample(page);
  assert.equal(returned.run,manual.run);assert.equal(returned.paused,true);
  assert.equal(returned.time,manual.time);assert.equal(returned.pendingRAF,1);
  await transition(page,'pagehide',false);
  assert.equal(await page.evaluate(()=>window.__ASHENECHO__.ready),false);
  assert.equal(await page.evaluate(()=>window.__ASHEN_LIFECYCLE_PROBE__.pending),0);
  await transition(page,'pageshow',true);
  assert.equal(await page.evaluate(()=>window.__ASHEN_LIFECYCLE_PROBE__.pending),0);
  return {status:'passed',method:'Synthetic PageTransitionEvent',run:initial.run,
    parkedTime:parked.time,resumedTime:advancing.time,duplicate,manualPausePreserved:true,
    heldMovementReleased:true,terminalDisposal:true};
}

async function historyTraversal(page) {
  await startDuel(page);
  await page.keyboard.press('Escape');
  const before=await sample(page);assert.equal(before.paused,true);
  await page.goto(new URL('/away',server.url).href,{waitUntil:'load'});
  assert.equal(await page.title(),'Away');
  await page.goBack({waitUntil:'commit'});
  await page.waitForFunction(previousId=>{
    const probe=window.__ASHEN_LIFECYCLE_PROBE__;
    return location.pathname==='/'&&window.__ASHENECHO__?.ready&&probe&&
      probe.events.some(e=>e.type==='pageshow'&&e.trusted&&(probe.documentId!==previousId||e.persisted));
  },before.documentId,{polling:100});
  const receipt=await page.evaluate(()=>{
    const p=window.__ASHEN_LIFECYCLE_PROBE__,entry=performance.getEntriesByType('navigation')[0];
    const exposed=!!entry&&'notRestoredReasons' in entry;
    return {documentId:p.documentId,events:p.events,navigationType:entry?.type||null,
      reasonsAvailable:exposed,notRestoredReasons:exposed?(entry.notRestoredReasons?.toJSON?.()??entry.notRestoredReasons??null):null};
  });
  const sameDocument=receipt.documentId===before.documentId;
  const restored=receipt.events.some(e=>e.type==='pageshow'&&e.persisted&&e.trusted);
  if(restored) {
    assert.ok(sameDocument,'Persisted pageshow must retain document identity');
    assert.ok(receipt.events.some(e=>e.type==='pagehide'&&e.persisted&&e.trusted));
    const after=await sample(page);
    assert.equal(after.phase,'combat');assert.equal(after.run,before.run);
    assert.equal(after.time,before.time);assert.equal(after.paused,true);
    assert.equal(after.parked,false);assert.equal(after.pendingRAF,1);
  }
  const reasonNote=restored?undefined:receipt.reasonsAvailable
    ? receipt.notRestoredReasons?'Browser supplied notRestoredReasons.':'Browser returned null for notRestoredReasons.'
    : 'Browser did not expose notRestoredReasons.';
  return {status:'completed',method:'Real same-origin history traversal',restored,
    sameDocument,reasonNote,...receipt};
}

async function runScenario(key,scenario) {
  const context=await browser.newContext({viewport:{width:640,height:360},deviceScaleFactor:1});
  let timer;
  try {
    const page=await context.newPage(),fault=Promise.withResolvers();
    page.setDefaultTimeout(stepTimeout);page.setDefaultNavigationTimeout(stepTimeout);
    page.on('pageerror',error=>fault.reject(new Error('Uncaught browser error: '+error.message)));
    page.on('console',message=>{
      if(message.type()==='error')fault.reject(new Error('Browser console error: '+message.text()));
    });
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(key+' exceeded 150 s')),150_000);});
    // Register injection only after this page is listening, including about:blank.
    const run=page.addInitScript(installProbe).then(()=>scenario(page));
    report[key]=await Promise.race([fault.promise,deadline,run]);
    console.log(key,report[key].status,key==='navigation'?'persisted='+report[key].restored:'');
  } catch(error) {
    const message=String(error?.message||error);
    report[key]={...report[key],status:'failed',error:message};
    report.errors.push(key+': '+message);
  } finally {clearTimeout(timer);await context.close();}
}
try {
  await mkdir(out,{recursive:true});
  assert.ok(existsSync(resolve(dist,'build.json')),'Build the game with bun run build before lifecycle QA');
  server=serve();
  browser=await chromium.launch({headless:true,executablePath,ignoreDefaultArgs:['--disable-back-forward-cache'],
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-dev-shm-usage']});
  report.browserVersion=browser.version();
  await runScenario('navigation',historyTraversal);
  await runScenario('synthetic',synthetic);
} catch(error) {
  report.errors.push(String(error?.message||error));
} finally {
  await browser?.close();
  server?.stop(true);
  await Bun.write(out+'/lifecycle-verification.json',JSON.stringify(report,null,2)+'\n');
}
if(report.errors.length)throw new Error(report.errors.join('\n'));
