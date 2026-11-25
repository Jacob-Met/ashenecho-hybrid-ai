import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { chromium } from 'playwright';
import { checkArenaPixels } from './arena-pixels.mjs';
import { checkpointWriter, deadlineMs, supervise, writeAtomic } from './verify-supervision.mjs';

const out = process.env.ASHEN_MEDIA || 'media';
const url = process.env.ASHEN_URL || 'http://127.0.0.1:4187';
const viewport = { width:1920, height:1080 };
const playViewport = { width:960, height:540 };
const timeout = deadlineMs(process.env.ASHEN_VERIFY_TIMEOUT || 300000,'ASHEN_VERIFY_TIMEOUT');
const globalTimeout = deadlineMs(process.env.ASHEN_VERIFY_GLOBAL_TIMEOUT || 8*timeout+120000,'ASHEN_VERIFY_GLOBAL_TIMEOUT');
const progressPath=out+'/verification-progress.json';
const runId=crypto.randomUUID(), startedAt=new Date().toISOString();
const verifierSha256=new Bun.CryptoHasher('sha256').update(await Bun.file(import.meta.path).arrayBuffer()).digest('hex');
const browserProcesses=[];
const errors = [], captures = [], modes = [], mobile = {}, builds = {};
const executablePath = process.env.CHROMIUM_PATH || [
  chromium.executablePath(),
  '/workspace/ashenecho/tmp/chromium',
  '/usr/bin/chromium',
].find(path=>existsSync(path));
const bootTimeout=30_000;
const fault=Promise.withResolvers();
const writer=checkpointWriter(serialized=>writeAtomic(progressPath,runId,serialized));
let browser,server,activePage,supervisor,browserVersion=null,failure=null,failureContext=null;
let stage='launch',mode='online',stageStartedAt=new Date().toISOString(),heartbeatCount=0;
let lastPageSample=null,samplingSince=null,heartbeatWrite=null,closing=false,completed=false;
function context() {
  return {stage,mode,stageStartedAt,pageURL:activePage?.url()||null,lastPageSample,samplingSince,heartbeatCount};
}
function fail(kind,detail) {
  if(closing||failureContext)return;
  failureContext={kind,at:new Date().toISOString(),...context(),detail};
  errors.push(kind+': '+detail);
  fault.reject(new Error(mode+' / '+stage+' / '+kind+': '+detail));
}
function milestone(message) {
  if(closing)return;
  stage=message;
  stageStartedAt=new Date().toISOString();
  supervisor?.enterStage();
  console.log(stageStartedAt,mode,'·',stage);
}
function beat() {
  heartbeatCount++;
  console.log(new Date().toISOString(),mode,'·',stage,'heartbeat',heartbeatCount,lastPageSample);
  if(!heartbeatWrite)heartbeatWrite=checkpoint().catch(e=>fail('checkpoint',String(e))).finally(()=>{heartbeatWrite=null;});
  const page=activePage;
  if(samplingSince||!page||page.isClosed())return;
  samplingSince=new Date().toISOString();
  const sampleMode=mode;
  void page.evaluate(()=>{
    const s=window.__ASHENECHO__?.snapshot();
    return s?{phase:s.phase,simSeconds:s.time.toFixed(2),playerHP:s.player.hp,parries:s.trace.parries,windup:s.boss.windup.toFixed(2)}:'loading';
  }).then(state=>{
    if(page===activePage)lastPageSample={at:new Date().toISOString(),mode:sampleMode,state};
  }).catch(()=>{}).finally(()=>{samplingSince=null;});
}
async function boot(page,reload=false) {
  milestone(reload?'reload from offline cache':'load game');
  const start=performance.now();
  if(reload)await page.reload({waitUntil:'load',timeout:bootTimeout});
  else await page.goto(url,{waitUntil:'load',timeout:bootTimeout});
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready,null,{
    timeout:Math.max(1,bootTimeout-(performance.now()-start)),
  });
  milestone('game ready');
}
await mkdir(out, { recursive:true });
function checkpoint() {
  return writer.enqueue({kind:'verification-checkpoint',status:'inProgress',releaseEligible:false,runId,startedAt,
    updatedAt:new Date().toISOString(),...context(),stageDeadlineMs:timeout,globalDeadlineMs:globalTimeout,
    browserVersion,builds,completedCaptures:captures,completedModes:modes,mobile,errors});
}
async function recordBuild(page,label) {
  const metadata=await page.evaluate(async()=>{
    const response=await fetch('/build.json');
    if(!response.ok)throw new Error('GET /build.json returned '+response.status);
    const {sourceCommit,sourceTree,version,sourceDirty}=await response.json();
    return {sourceCommit,sourceTree,version,sourceDirty};
  });
  builds[label]=metadata;
  const gitId=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  assert.match(metadata.sourceCommit,gitId,'Build commit');
  assert.match(metadata.sourceTree,gitId,'Build tree');
  assert.equal(typeof metadata.version,'string');
  assert.ok(metadata.version.length>0,'Build version missing');
  assert.equal(metadata.sourceDirty,false,'Release verification requires committed source');
  if(label!=='online')assert.deepEqual(metadata,builds.online,label+' source differs from online build');
  milestone('verified '+label+' build '+metadata.version+' '+metadata.sourceCommit.slice(0,12));
}
async function resizeAndPresent(page,viewport) {
  const previous=await page.evaluate(()=>window.__ASHENECHO__.presentations);
  await page.setViewportSize(viewport);
  await page.waitForFunction(({previous,width,height})=>{
    const a=window.__ASHENECHO__,canvas=document.getElementById('arena');
    if(innerWidth!==width||innerHeight!==height||canvas.clientWidth!==width||canvas.clientHeight!==height)return false;
    const p=a.performance(),cap=/swiftshader|llvmpipe/i.test(p.renderer)?704:1920;
    const ratio=Math.min(devicePixelRatio||1,1.65,cap/Math.max(width,height));
    const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
    return p.width===w&&p.height===h&&canvas.width===w&&canvas.height===h&&
      a.presentations>previous&&a.presentationPending===false;
  },{previous,...viewport},{timeout});
}
async function screenshot(page, name) {
  const png=await page.screenshot({ path:out+'/'+name+'.png', timeout });
  const arenaPixels=checkArenaPixels(png,name);
  captures.push({ name, ...page.viewportSize(),arenaPixels });
  milestone('captured '+name);
  await checkpoint();
}
async function terminalScreenshot(page,name,phase) {
  milestone('waiting for settled '+phase+' pose');
  await page.evaluate(expected=>new Promise((resolve,reject)=>{
    const api=window.__ASHENECHO__;
    let previous=null,animationSeconds=0,settledSerial=null;
    if(!Number.isSafeInteger(api.presentations)){reject(new Error('Missing presentation serial'));return;}
    function sample(now) {
      if(api.cue.phase!==expected||api.suspended||document.hidden) {
        reject(new Error('Interrupted '+expected+' pose capture'));return;
      }
      // The animation clock advances by at most 66.7 ms per active callback, even when a draw is skipped.
      if(previous!==null)animationSeconds+=Math.min(.0667,Math.max(0,now-previous)/1000);
      previous=now;
      if(settledSerial!==null&&api.presentations>settledSerial&&api.presentationPending===false){resolve();return;}
      if(animationSeconds>=.6&&settledSerial===null)settledSerial=api.presentations;
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }),phase);
  await screenshot(page,name);
}
function watch(page) {
  activePage=page;
  lastPageSample=null;
  page.on('crash',()=>fail('page-crash',page.url()));
  page.on('pageerror',e=>fail('pageerror',e.message));
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(m.text()))errors.push(m.type()+': '+m.text());
  });
  page.setDefaultTimeout(bootTimeout);
}
async function snapshot(page) { return page.evaluate(()=>window.__ASHENECHO__.snapshot()); }
async function fightUntil(page, goal) {
  // React only to public windup/posture cues. Every input enters the normal simulation.
  const result=await page.evaluate(({goal,timeout})=>new Promise((resolve,reject)=>{
    const api=window.__ASHENECHO__, cue=api.cue, start=performance.now();
    let pressed=false;
    function watchFrame() {
      if((goal==='parry'&&cue.parries>0)||(goal==='victory'&&cue.phase==='victory')) {
        const s=api.snapshot();
        resolve({trace:s.trace,state:s.phase,doctrine:s.doctrine});return;
      }
      if(cue.phase!=='combat'||performance.now()-start>timeout){
        const s=api.snapshot();
        reject(new Error(goal+' failed: '+JSON.stringify({phase:s.phase,player:s.player,boss:s.boss,trace:s.trace})));return;
      }
      if(cue.action==='windup') {
        if(!pressed && cue.windup<=0.12) {api.input('parry',true);pressed=true;}
      } else pressed=false;
      if(cue.action==='stagger'||cue.stagger>0)api.input('deathblow',true);
      requestAnimationFrame(watchFrame);
    }
    requestAnimationFrame(watchFrame);
  }),{goal,timeout});
  if(goal==='parry')await page.locator('.deflection-cue',{hasText:'Deflected'}).waitFor({state:'visible'});
  return result;
}
async function phase(page, value) {
  milestone('waiting for '+value);
  await page.waitForFunction(v=>window.__ASHENECHO__?.cue.phase===v&&document.querySelector('#ui').dataset.phase===v,value,{timeout});
  milestone(value);
}
async function waitForDirector(page) {
  await page.waitForFunction(()=>{
    const api=window.__ASHENECHO__,s=api.snapshot(),ai=api.telemetry(),p=api.performance(),t=s.trace;
    const value=id=>document.getElementById(id)?.textContent;
    const timing=ms=>ai.tacticCount>0&&Number.isFinite(ms)&&ms>=0?ms.toFixed(1)+' ms':'—';
    const bins=Array.from(document.querySelectorAll('.timing-bands b'),el=>Number(el.textContent));
    return value('trace-parries')===t.parries+' / '+t.parryAttempts &&
      value('trace-dodges')===t.dodgeLeft+' left · '+t.dodgeRight+' right' &&
      value('t-latency')===timing(ai.lastLatencyMs) &&
      value('t-queue')===timing(ai.lastQueueDelayMs) &&
      value('t-request')===timing(ai.lastRequestLatencyMs) &&
      value('t-interval')===(p.samples?p.frameP95.toFixed(2)+' ms':'—') &&
      value('t-tactics')===String(ai.tacticCount) &&
      value('t-doctrine')===s.doctrine.name &&
      bins.length===5 && bins.every((n,i)=>n===t.parryHistogram[i]);
  });
}
async function checkControls(page) {
  milestone('checking controls');
  await page.keyboard.press('i');
  await page.locator('#director-sheet').waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await page.locator('#director-sheet').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.__ASHENECHO__.paused),false);
  await page.keyboard.press('Escape');
  await page.locator('#resume').waitFor({state:'visible'});
  const frozen=await page.evaluate(()=>{
    const api=window.__ASHENECHO__, at=api.snapshot().time;
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(api.paused&&at===api.snapshot().time))));
  });
  assert.ok(frozen,'Simulation time advanced during pause');
  await page.locator('#resume').click();
  assert.equal(await page.evaluate(()=>window.__ASHENECHO__.paused),false);
  const x=(await snapshot(page)).player.x;
  await page.keyboard.down('d');
  try {await page.waitForFunction(x=>window.__ASHENECHO__.snapshot().player.x>x+.05,x);}
  finally {await page.keyboard.up('d');}
  return {drawerEscape:true,pauseFrozeTime:true,resume:true,keyboardMovement:true};
}
async function runMode(offline) {
  mode=offline?'airplane':'online';
  const context=await browser.newContext({viewport, deviceScaleFactor:1});
  const page=await context.newPage();
  watch(page);
  await boot(page);
  if(!offline){await recordBuild(page,'online');await screenshot(page,'01-title');}
  if(offline) {
    milestone('waiting for offline cache');
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.locator('#director').click();
    await page.locator('#airplane').click();
    await page.waitForFunction(()=>window.__ASHENECHO__.telemetry().airplane);
    await page.keyboard.press('Escape');
    await context.setOffline(true);
    await boot(page,true);
    await recordBuild(page,'offline');
    assert.equal(await page.evaluate(()=>window.__ASHENECHO__.telemetry().airplane),true,'Airplane preference did not survive offline reload');
  }
  const before=await page.evaluate(()=>window.__ASHENECHO__.telemetry());
  const titleDoctrine=(await snapshot(page)).doctrine;
  await page.locator('#start').click();
  await phase(page,'combat');
  await page.locator('.fight-hud').waitFor({state:'visible'});
  let controls;
  if(!offline) {
    await screenshot(page,'02-courtyard');
    controls=await checkControls(page);
  } else await resizeAndPresent(page,playViewport);
  milestone('attempting timed deflection');
  const parry=await fightUntil(page,'parry');
  milestone('deflected');
  assert.ok(parry.trace.parries>=1);
  if(!offline) {
    await screenshot(page,'03-deflection');
    await resizeAndPresent(page,playViewport);
  }
  await phase(page,'dead');
  await page.waitForFunction(()=>document.querySelector('#ui').dataset.phase==='dead');
  const dead=await snapshot(page);
  if(!offline) {
    await resizeAndPresent(page,viewport);
    await terminalScreenshot(page,'04-fallen','dead');
    await page.locator('#director').click();
    await waitForDirector(page);
    await page.waitForFunction(()=>document.querySelector('#t-cpu').textContent.includes('ms'));
    await screenshot(page,'05-director');
    await page.keyboard.press('Escape');
    await resizeAndPresent(page,playViewport);
  }
  await page.waitForFunction(id=>window.__ASHENECHO__.snapshot().doctrine.id!==id,titleDoctrine.id);
  milestone('retrying and awaiting a renderer submission');
  const retry=await page.evaluate(()=>{
    const api=window.__ASHENECHO__, previous=api.presentations, t=performance.now();
    document.getElementById('retry').click();
    const elapsedMs=performance.now()-t;
    const s=api.snapshot();
    return new Promise(resolve=>{
      function observe(){
        const observedSubmissions=api.presentations-previous;
        if(observedSubmissions>0){
          resolve({elapsedMs,phase:s.phase,run:s.run,doctrine:s.doctrine,
            firstObservedSubmissionMs:performance.now()-t,observedSubmissions,
            submissionScope:'First RAF observation of a renderer submission after retry; includes observation delay, not GPU completion or physical paint'});
        }else requestAnimationFrame(observe);
      }
      requestAnimationFrame(observe);
    });
  });
  assert.ok(retry.elapsedMs<500,'Retry exceeded 0.5 s');
  assert.ok(Number.isFinite(retry.firstObservedSubmissionMs)&&retry.firstObservedSubmissionMs>=retry.elapsedMs);
  assert.ok(retry.observedSubmissions>=1);
  assert.equal(retry.phase,'combat');
  assert.ok(retry.run>dead.run);
  assert.notEqual(retry.doctrine.id,titleDoctrine.id,'Retry must use the doctrine earned by the previous run');
  await page.waitForFunction(()=>document.getElementById('ui').dataset.phase==='combat'&&
    window.__ASHENECHO__.cue.parries===0&&document.querySelector('.deflection-cue')?.hidden===true);
  milestone('retry reset '+retry.elapsedMs.toFixed(2)+' ms; observed submission '+retry.firstObservedSubmissionMs.toFixed(2)+' ms; duelling to victory');
  const win=await fightUntil(page,'victory');
  milestone('victory');
  await page.waitForFunction(()=>document.querySelector('#ui').dataset.phase==='victory');
  await page.waitForFunction(id=>window.__ASHENECHO__.snapshot().doctrine.id!==id,retry.doctrine.id);
  const afterVictoryDoctrine=(await snapshot(page)).doctrine;
  const evidence=await page.evaluate(()=>({perf:window.__ASHENECHO__.performance(),ai:window.__ASHENECHO__.telemetry(),online:navigator.onLine}));
  assert.equal(evidence.perf.errors,0);
  assert.ok(evidence.perf.drawCalls>0&&evidence.perf.triangles>0&&evidence.perf.samples>0);
  if(offline){assert.equal(evidence.online,false);assert.equal(evidence.ai.airplane,true);assert.equal(evidence.ai.cloudCalls,before.cloudCalls);}
  if(!offline){await resizeAndPresent(page,viewport);await terminalScreenshot(page,'06-victory','victory');}
  modes.push({mode:offline?'airplane + browser offline':'online',playViewport,parries:win.trace.parries,
    controls,deathTrace:dead.trace,doctrineAtTitle:titleDoctrine,doctrineAtRetry:retry.doctrine,doctrineAfterVictory:afterVictoryDoctrine,retry,...evidence,
    cpuTargetMet:evidence.perf.cpuP95<4,frameTargetMet:evidence.perf.frameP95<16.6,
    retrySubmissionTargetMet:retry.firstObservedSubmissionMs<500});
  console.log('Verified',modes.at(-1).mode,'retry',retry.elapsedMs,'ms; CPU p95',evidence.perf.cpuP95,'ms; frame p95',evidence.perf.frameP95,'ms');
  await context.close();
  milestone('completed '+mode+' duel');
  await checkpoint();
}
async function checkMobileBounds(page,selectors,combat=false) {
  const measured=await page.evaluate(({names,combat})=>{
    const rect=r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom});
    const items=names.map(selector=>{
      const el=document.querySelector(selector);
      if(!el)throw new Error('Missing mobile control '+selector);
      const box=el.getBoundingClientRect();
      const insetHits=[];
      if(combat&&el instanceof HTMLButtonElement&&!el.disabled){
        for(const x of [box.left+2,box.right-2])for(const y of [box.top+2,box.bottom-2])insetHits.push(el.contains(document.elementFromPoint(x,y)));
      }
      return {selector,...rect(box),overflowX:el.scrollWidth-el.clientWidth,insetHits};

    });
    const hud=[];
    if(combat){
      for(const selector of ['.player-name','.boss-name','.deflection-cue','#callout','#finish']){
        const el=document.querySelector(selector),range=document.createRange();
        range.selectNodeContents(el);
        for(const box of range.getClientRects())if(box.width>0&&box.height>0)hud.push({selector,text:el.textContent,...rect(box)});
      }
      for(const el of document.querySelectorAll('.fight-hud .meter'))hud.push({selector:el.className,...rect(el.getBoundingClientRect())});
    }
    return {width:innerWidth,height:innerHeight,items,hud};
  },{names:selectors,combat});
  const overlaps=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;

  for(const item of measured.items) {
    assert.ok(item.right>item.left && item.bottom>item.top,item.selector+' has no visible bounds');
    assert.ok(item.left>=-1 && item.right<=measured.width+1,item.selector+' exceeds viewport width');
    assert.ok(item.top>=-1 && item.bottom<=measured.height+1,item.selector+' exceeds viewport height');
    assert.ok(item.overflowX<=1,item.selector+' clips its content horizontally');
    if(combat){
      assert.ok(item.right-item.left>=44&&item.bottom-item.top>=44,item.selector+' needs a 44 px target');
      assert.ok(item.insetHits.every(Boolean),item.selector+' has an obscured hit point');
      for(const other of [...measured.items,...measured.hud])if(other!==item)assert.ok(!overlaps(item,other),item.selector+' overlaps '+other.selector);
    }
  }
  return measured;
}
async function runMobile() {
  mode='mobile';
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const page=await ctx.newPage();
  watch(page);
  await boot(page);
  await recordBuild(page,'mobile');
  await screenshot(page,'07-mobile-title');
  await page.locator('#start').tap();
  const touchControls=['#stick','[data-act="dodge"]','[data-act="parry"]','[data-act="attack"]','[data-act="deathblow"]','#pause'];
  await resizeAndPresent(page,{width:320,height:568});
  mobile.narrowControls=await checkMobileBounds(page,touchControls,true);
  await resizeAndPresent(page,{width:390,height:844});
  await page.locator('[data-act="attack"]').tap();
  await page.waitForFunction(()=>window.__ASHENECHO__.snapshot().trace.attacks>0);
  const opening=await snapshot(page);
  mobile.touchAttack=opening.trace.attacks;
  await screenshot(page,'08-mobile-duel');
  assert.notEqual(opening.boss.action,'stagger');
  mobile.finishDisabledBeforeStagger=await page.locator('[data-act="deathblow"]').isDisabled();
  assert.equal(mobile.finishDisabledBeforeStagger,true,'Finish must wait for a posture break');
  mobile.portraitControls=await checkMobileBounds(page,touchControls,true);
  await fightUntil(page,'parry');
  await page.locator('#director').tap();
  await waitForDirector(page);
  mobile.portraitDirector=await checkMobileBounds(page,['#director-sheet','.timing-bands','#airplane','#enable']);
  await screenshot(page,'09-mobile-director');
  await page.locator('#director-sheet [data-close]').tap();
  await resizeAndPresent(page,{width:844,height:390});
  await page.waitForFunction(()=>innerWidth===844&&innerHeight===390);
  mobile.landscapeControls=await checkMobileBounds(page,touchControls,true);
  await screenshot(page,'10-mobile-landscape');
  await ctx.close();
  milestone('completed mobile checks');
  await checkpoint();
}
async function runInFreshBrowser(label,scenario) {
  if(closing)return;
  mode=label;
  activePage=null;
  lastPageSample=null;
  milestone('launch Chromium');
  const instance=await chromium.launch({headless:true,executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-dev-shm-usage']});
  if(closing){await instance.close();return;}
  browser=instance;
  const disconnected=()=>fail('browser-disconnect','Chromium disconnected during verification');
  instance.on('disconnected',disconnected);
  browserVersion=instance.version();
  browserProcesses.push({mode:label,browserVersion,executablePath:executablePath||'Playwright bundled browser'});
  console.log('Launched Chromium',browserVersion,'for',label);
  await scenario();
  if(closing)return;
  // Its context has completed. Only this explicit process close is expected.
  instance.off('disconnected',disconnected);
  await instance.close();
  browser=undefined;
}
async function verify() {
  await checkpoint();
  if(closing)return;
  if(!process.env.ASHEN_URL) {
    if(!existsSync('dist/main.js'))throw new Error('Build first with bun run build, or set ASHEN_URL.');
    server=Bun.spawn([process.execPath,'scripts/serve.ts'],{env:{...process.env,PORT:'4187'},stdout:'ignore',stderr:'inherit'});
    let served=false;
    for(let i=0;i<80&&!closing;i++){try{if((await fetch(url)).ok){served=true;break;}}catch{}await Bun.sleep(100);}
    assert.ok(served,'Verification server did not start');
  }
  await runInFreshBrowser('online',()=>runMode(false));
  await runInFreshBrowser('airplane',()=>runMode(true));
  await runInFreshBrowser('mobile',runMobile);
  assert.deepEqual(errors,[]);
}

// Archive the previous receipt before starting. Interrupted runs cannot reuse it as
// the current release receipt, even when they verify the very same source tree.
const finalPath=out+'/verification.json';
await rename(finalPath,out+'/verification.previous.json').catch(e=>{if(e.code!=='ENOENT')throw e;});
supervisor=supervise({stageMs:timeout,globalMs:globalTimeout,heartbeatMs:10000,onHeartbeat:beat,
  onDeadline:(kind,ms)=>fail(kind+'-deadline',ms+' ms elapsed')});
try {
  await Promise.race([fault.promise,verify()]);
  completed=true;
} catch(e) {
  failure=String(e?.message||e).split('Call log:')[0].slice(0,6000);
  failureContext??={kind:'verification-error',at:new Date().toISOString(),...context(),detail:failure};
} finally {
  closing=true;
  supervisor.stop();
  server?.kill();
  const drain=writer.close();
  let shutdownTimer;
  // A wedged Playwright pipe must also release the host after the failed receipt.
  const hardStop=setTimeout(()=>{console.error('Verifier teardown exceeded 30 s');process.exit(1);},30000);
  hardStop.unref();
  try {
    await Promise.race([Promise.all([drain,browser?.close()]),new Promise((_,reject)=>{
      shutdownTimer=setTimeout(()=>reject(new Error('Verifier teardown exceeded 15 s')),15000);
    })]);
  } catch(e) {
    failure??=String(e?.message||e);
    failureContext??={kind:'teardown-error',at:new Date().toISOString(),...context(),detail:failure};
    errors.push('teardown: '+String(e));
  } finally {clearTimeout(shutdownTimer);}
  const functionalStatus=completed&&failure===null?'passed':'failed';
  const performanceTargets={
    cpuP95Below4ms:modes.length===2?modes.every(result=>result.cpuTargetMet):null,
    frameP95Below16_6ms:modes.length===2?modes.every(result=>result.frameTargetMet):null,
    observedRetrySubmissionBelow500ms:modes.length===2?modes.every(result=>result.retrySubmissionTargetMet):null,
  };
  await writeAtomic(finalPath,runId,JSON.stringify({status:functionalStatus,functionalStatus,runId,startedAt,
    finishedAt:new Date().toISOString(),verifierSha256,browserProcesses,performanceTargets,build:builds.online||null,builds,failure,failureContext,
    stage,mode,url,browserVersion,executablePath:executablePath||'Playwright bundled browser',captures,modes,mobile,errors,
    requestedRenderer:'ANGLE SwiftShader (software)'},null,2)+'\n');
  // A failed shutdown might still have a blocked write. Retain its nonrelease checkpoint.
  if(functionalStatus==='passed'){
    await rm(progressPath,{force:true});
    clearTimeout(hardStop);
  }
}
if(failure!==null)throw new Error(failure);
