import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { chromium } from 'playwright';

const out = process.env.ASHEN_MEDIA || 'media';
const url = process.env.ASHEN_URL || 'http://127.0.0.1:4187';
const viewport = { width:1920, height:1080 };
const playViewport = { width:960, height:540 };
const timeout = Number(process.env.ASHEN_VERIFY_TIMEOUT || 300000);
const progressPath=out+'/verification-progress.json';
const runId=crypto.randomUUID(), startedAt=new Date().toISOString();
const errors = [], captures = [], modes = [], mobile = {}, builds = {};
const executablePath = process.env.CHROMIUM_PATH || [
  chromium.executablePath(),
  '/workspace/ashenecho/tmp/chromium',
  '/usr/bin/chromium',
].find(path=>existsSync(path));
const bootTimeout=30_000;
const pageFault=Promise.withResolvers();
let browser, server, activePage, browserVersion=null, failure=null, stage='launch', mode='online';
function milestone(message) {
  stage=message;
  console.log(new Date().toISOString(),mode,'·',stage);
}
let inspecting=false;
const heartbeat=setInterval(async()=>{
  if(inspecting||!activePage||activePage.isClosed())return;
  inspecting=true;
  try {
    const progress=await activePage.evaluate(()=>{
      const s=window.__ASHENECHO__?.snapshot();
      return s?{phase:s.phase,simSeconds:s.time.toFixed(2),playerHP:s.player.hp,parries:s.trace.parries,windup:s.boss.windup.toFixed(2)}:'loading';
    });
    console.log(new Date().toISOString(),mode,'·',stage,progress);
  } catch {/* A page can close between the check and evaluation. */}
  finally {inspecting=false;}
},20_000);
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
async function checkpoint() {
  const temporaryPath=progressPath+'.'+runId+'.tmp';
  const data={kind:'verification-checkpoint',status:'inProgress',releaseEligible:false,runId,startedAt,
    updatedAt:new Date().toISOString(),stage,mode,browserVersion,builds,completedCaptures:captures,completedModes:modes,mobile,errors};
  await Bun.write(temporaryPath,JSON.stringify(data,null,2)+'\n');
  await rename(temporaryPath,progressPath);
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
async function screenshot(page, name) {
  await page.screenshot({ path:out+'/'+name+'.png', timeout });
  captures.push({ name, ...page.viewportSize() });
  milestone('captured '+name);
  await checkpoint();
}
function watch(page) {
  activePage=page;
  page.on('pageerror',e=>{
    errors.push('pageerror: '+e.message);
    pageFault.reject(new Error(mode+' / '+stage+' / '+e.message));
  });
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(m.text()))errors.push(m.type()+': '+m.text());
  });
  page.setDefaultTimeout(bootTimeout);
}
async function snapshot(page) { return page.evaluate(()=>window.__ASHENECHO__.snapshot()); }
async function fightUntil(page, goal) {
  // React only to public windup/posture cues. Every input enters the normal simulation.
  return page.evaluate(({goal,timeout})=>new Promise((resolve,reject)=>{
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
}
async function phase(page, value) {
  milestone('waiting for '+value);
  await page.waitForFunction(v=>window.__ASHENECHO__?.cue.phase===v&&document.querySelector('#ui').dataset.phase===v,value,{timeout});
  milestone(value);
}
async function waitForDirector(page) {
  await page.waitForFunction(()=>{
    const api=window.__ASHENECHO__,s=api.snapshot(),ai=api.telemetry(),t=s.trace;
    const value=id=>document.getElementById(id)?.textContent;
    const timing=ms=>ai.tacticCount>0&&Number.isFinite(ms)&&ms>=0?ms.toFixed(1)+' ms':'—';
    const bins=Array.from(document.querySelectorAll('.timing-bands b'),el=>Number(el.textContent));
    return value('trace-parries')===t.parries+' / '+t.parryAttempts &&
      value('trace-dodges')===t.dodgeLeft+' left · '+t.dodgeRight+' right' &&
      value('t-latency')===timing(ai.lastLatencyMs) &&
      value('t-queue')===timing(ai.lastQueueDelayMs) &&
      value('t-request')===timing(ai.lastRequestLatencyMs) &&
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
  } else await page.setViewportSize(playViewport);
  milestone('attempting timed deflection');
  const parry=await fightUntil(page,'parry');
  milestone('deflected');
  assert.ok(parry.trace.parries>=1);
  if(!offline) {
    await screenshot(page,'03-deflection');
    await page.setViewportSize(playViewport);
  }
  await phase(page,'dead');
  await page.waitForFunction(()=>document.querySelector('#ui').dataset.phase==='dead');
  const dead=await snapshot(page);
  if(!offline) {
    await page.setViewportSize(viewport);
    await screenshot(page,'04-fallen');
    await page.locator('#director').click();
    await waitForDirector(page);
    await page.waitForFunction(()=>document.querySelector('#t-cpu').textContent.includes('ms'));
    await screenshot(page,'05-director');
    await page.keyboard.press('Escape');
    await page.setViewportSize(playViewport);
  }
  await page.waitForFunction(id=>window.__ASHENECHO__.snapshot().doctrine.id!==id,titleDoctrine.id);
  const retry=await page.evaluate(()=>{
    const api=window.__ASHENECHO__, t=performance.now();
    document.getElementById('retry').click();
    const elapsedMs=performance.now()-t;
    const s=api.snapshot();
    return { elapsedMs, phase:s.phase, run:s.run, doctrine:s.doctrine };
  });
  assert.ok(retry.elapsedMs<500,'Retry exceeded 0.5 s');
  assert.equal(retry.phase,'combat');
  assert.ok(retry.run>dead.run);
  assert.notEqual(retry.doctrine.id,titleDoctrine.id,'Retry must use the doctrine earned by the previous run');
  milestone('retry '+retry.elapsedMs.toFixed(2)+' ms; duelling to victory');
  const win=await fightUntil(page,'victory');
  milestone('victory');
  await page.waitForFunction(()=>document.querySelector('#ui').dataset.phase==='victory');
  await page.waitForFunction(id=>window.__ASHENECHO__.snapshot().doctrine.id!==id,retry.doctrine.id);
  const afterVictoryDoctrine=(await snapshot(page)).doctrine;
  const evidence=await page.evaluate(()=>({perf:window.__ASHENECHO__.performance(),ai:window.__ASHENECHO__.telemetry(),online:navigator.onLine}));
  assert.equal(evidence.perf.errors,0);
  assert.ok(evidence.perf.drawCalls>0&&evidence.perf.triangles>0&&evidence.perf.samples>0);
  if(offline){assert.equal(evidence.online,false);assert.equal(evidence.ai.airplane,true);assert.equal(evidence.ai.cloudCalls,before.cloudCalls);}
  if(!offline){await page.setViewportSize(viewport);await screenshot(page,'06-victory');}
  modes.push({mode:offline?'airplane + browser offline':'online',playViewport,parries:win.trace.parries,
    controls,deathTrace:dead.trace,doctrineAtTitle:titleDoctrine,doctrineAtRetry:retry.doctrine,doctrineAfterVictory:afterVictoryDoctrine,retry,...evidence,
    cpuTargetMet:evidence.perf.cpuP95<4,frameTargetMet:evidence.perf.frameP95<16.6});
  console.log('Verified',modes.at(-1).mode,'retry',retry.elapsedMs,'ms; CPU p95',evidence.perf.cpuP95,'ms; frame p95',evidence.perf.frameP95,'ms');
  await context.close();
  milestone('completed '+mode+' duel');
  await checkpoint();
}
async function checkMobileBounds(page,selectors) {
  const measured=await page.evaluate(names=>{
    const items=names.map(selector=>{
      const el=document.querySelector(selector);
      if(!el)throw new Error('Missing mobile control '+selector);
      const box=el.getBoundingClientRect();
      return {selector,left:box.left,right:box.right,top:box.top,bottom:box.bottom,overflowX:el.scrollWidth-el.clientWidth};
    });
    return {width:innerWidth,height:innerHeight,items};
  },selectors);
  for(const item of measured.items) {
    assert.ok(item.right>item.left && item.bottom>item.top,item.selector+' has no visible bounds');
    assert.ok(item.left>=-1 && item.right<=measured.width+1,item.selector+' exceeds viewport width');
    assert.ok(item.top>=-1 && item.bottom<=measured.height+1,item.selector+' exceeds viewport height');
    assert.ok(item.overflowX<=1,item.selector+' clips its content horizontally');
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
  await page.locator('[data-act="attack"]').tap();
  await page.waitForFunction(()=>window.__ASHENECHO__.snapshot().trace.attacks>0);
  const opening=await snapshot(page);
  mobile.touchAttack=opening.trace.attacks;
  await screenshot(page,'08-mobile-duel');
  assert.notEqual(opening.boss.action,'stagger');
  mobile.finishDisabledBeforeStagger=await page.locator('[data-act="deathblow"]').isDisabled();
  assert.equal(mobile.finishDisabledBeforeStagger,true,'Finish must wait for a posture break');
  const touchControls=['#stick','[data-act="dodge"]','[data-act="parry"]','[data-act="attack"]','[data-act="deathblow"]','#pause'];
  mobile.portraitControls=await checkMobileBounds(page,touchControls);
  await fightUntil(page,'parry');
  await page.locator('#director').tap();
  await waitForDirector(page);
  mobile.portraitDirector=await checkMobileBounds(page,['#director-sheet','.timing-bands','#airplane','#enable']);
  await screenshot(page,'09-mobile-director');
  await page.locator('#director-sheet [data-close]').tap();
  await page.setViewportSize({width:844,height:390});
  await page.waitForFunction(()=>innerWidth===844&&innerHeight===390);
  mobile.landscapeControls=await checkMobileBounds(page,touchControls);
  await screenshot(page,'10-mobile-landscape');
  await ctx.close();
  milestone('completed mobile checks');
  await checkpoint();
}
try {
  await checkpoint();
  if(!process.env.ASHEN_URL) {
    if(!existsSync('dist/main.js'))throw new Error('Build first with bun run build, or set ASHEN_URL.');
    server=Bun.spawn([process.execPath,'scripts/serve.ts'],{env:{...process.env,PORT:'4187'},stdout:'ignore',stderr:'inherit'});
    let served=false;
    for(let i=0;i<80;i++){try{if((await fetch(url)).ok){served=true;break;}}catch{}await Bun.sleep(100);}
    assert.ok(served,'Verification server did not start');
  }
  browser=await chromium.launch({headless:true,executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-dev-shm-usage']});
  browserVersion=browser.version();
  console.log('Launched Chromium',browserVersion);
  for(const offline of [false,true])await Promise.race([runMode(offline),pageFault.promise]);
  await Promise.race([runMobile(),pageFault.promise]);
  assert.deepEqual(errors,[]);
} catch(e) {
  failure=String(e?.message||e).split('Call log:')[0].slice(0,6000);
  throw e;
} finally {
  clearInterval(heartbeat);
  await browser?.close();
  server?.kill();
  const functionalStatus=failure?'failed':'passed';
  const performanceTargets={
    cpuP95Below4ms:modes.length===2?modes.every(result=>result.cpuTargetMet):null,
    frameP95Below16_6ms:modes.length===2?modes.every(result=>result.frameTargetMet):null,
  };
  await Bun.write(out+'/verification.json',JSON.stringify({status:functionalStatus,functionalStatus,performanceTargets,build:builds.online||null,builds,failure,stage,mode,url,browserVersion,executablePath:executablePath||'Playwright bundled browser',captures,modes,mobile,errors,requestedRenderer:'ANGLE SwiftShader (software)'},null,2)+'\n');
  await rm(progressPath,{force:true});
}
