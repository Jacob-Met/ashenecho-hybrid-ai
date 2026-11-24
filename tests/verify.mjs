import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const out = process.env.ASHEN_MEDIA || 'media';
const url = process.env.ASHEN_URL || 'http://127.0.0.1:4187';
const viewport = { width:1920, height:1080 };
const playViewport = { width:960, height:540 };
const timeout = Number(process.env.ASHEN_VERIFY_TIMEOUT || 300000);
const errors = [], captures = [], modes = [], mobile = {};
const executablePath = process.env.CHROMIUM_PATH ||
  (existsSync(chromium.executablePath()) ? chromium.executablePath() :
   existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
let browser, server, failure=null;
await mkdir(out, { recursive:true });
async function screenshot(page, name) {
  await page.screenshot({ path:out+'/'+name+'.png', timeout });
  captures.push({ name, ...page.viewportSize() });
}
function watch(page) {
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID_|WebGL: (?:CONTEXT_LOST|INVALID_)/.test(m.text()))errors.push(m.type()+': '+m.text());
  });
  page.setDefaultTimeout(timeout);
}
async function snapshot(page) { return page.evaluate(()=>window.__ASHENECHO__.snapshot()); }
async function fightUntil(page, goal) {
  // React only to public windup/posture cues. Every input enters the normal simulation.
  return page.evaluate(({goal,timeout})=>new Promise((resolve,reject)=>{
    const api=window.__ASHENECHO__, start=performance.now();
    let pressed=false;
    function watchFrame() {
      const s=api.snapshot();
      if((goal==='parry'&&s.trace.parries>0)||(goal==='victory'&&s.phase==='victory')) {
        resolve({trace:s.trace,state:s.phase,doctrine:s.doctrine});return;
      }
      if(s.phase!=='combat'||performance.now()-start>timeout){
        reject(new Error(goal+' failed: '+JSON.stringify({phase:s.phase,player:s.player,boss:s.boss,trace:s.trace})));return;
      }
      if(s.boss.action==='windup') {
        if(!pressed && s.boss.windup<=0.12) {api.input('parry',true);pressed=true;}
      } else pressed=false;
      if(s.boss.action==='stagger'||s.boss.stagger>0)api.input('deathblow',true);
      requestAnimationFrame(watchFrame);
    }
    requestAnimationFrame(watchFrame);
  }),{goal,timeout});
}
async function phase(page, value) {
  await page.waitForFunction(v=>window.__ASHENECHO__?.snapshot().phase===v,value,{timeout});
}
async function checkControls(page) {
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
  const context=await browser.newContext({viewport, deviceScaleFactor:1});
  const page=await context.newPage();
  watch(page);
  await page.goto(url);
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  if(!offline)await screenshot(page,'01-title');
  if(offline) {
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload({waitUntil:'load'});
    await page.waitForFunction(()=>window.__ASHENECHO__?.ready);
    await page.locator('#director').click();
    await page.locator('#airplane').click();
    await page.waitForFunction(()=>window.__ASHENECHO__.telemetry().airplane);
    await page.keyboard.press('Escape');
  }
  const before=await page.evaluate(()=>window.__ASHENECHO__.telemetry());
  await page.locator('#start').click();
  await phase(page,'combat');
  await page.locator('.fight-hud').waitFor({state:'visible'});
  let controls;
  if(!offline) {
    await screenshot(page,'02-courtyard');
    controls=await checkControls(page);
  } else await page.setViewportSize(playViewport);
  const parry=await fightUntil(page,'parry');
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
    await page.waitForFunction(()=>document.querySelector('#t-cpu').textContent.includes('ms'));
    await screenshot(page,'05-director');
    await page.keyboard.press('Escape');
    await page.setViewportSize(playViewport);
  }
  const retry=await page.evaluate(()=>{
    const api=window.__ASHENECHO__, t=performance.now();
    document.getElementById('retry').click();
    return { elapsedMs:performance.now()-t, phase:api.snapshot().phase, run:api.snapshot().run };
  });
  assert.ok(retry.elapsedMs<500,'Retry exceeded 0.5 s');
  assert.equal(retry.phase,'combat');
  assert.ok(retry.run>dead.run);
  const win=await fightUntil(page,'victory');
  await page.waitForFunction(()=>document.querySelector('#ui').dataset.phase==='victory');
  assert.notEqual(win.doctrine.id,parry.doctrine.id,'Between-run doctrine must change');
  const evidence=await page.evaluate(()=>({perf:window.__ASHENECHO__.performance(),ai:window.__ASHENECHO__.telemetry(),online:navigator.onLine}));
  assert.equal(evidence.perf.errors,0);
  assert.ok(evidence.perf.drawCalls>0&&evidence.perf.triangles>0&&evidence.perf.samples>0);
  if(offline){assert.equal(evidence.online,false);assert.equal(evidence.ai.airplane,true);assert.equal(evidence.ai.cloudCalls,before.cloudCalls);}
  if(!offline){await page.setViewportSize(viewport);await screenshot(page,'06-victory');}
  modes.push({mode:offline?'airplane + browser offline':'online',playViewport,parries:win.trace.parries,
    controls,deathTrace:dead.trace,doctrineAtTitle:parry.doctrine,doctrineAtRetry:win.doctrine,retry,...evidence,
    cpuTargetMet:evidence.perf.cpuP95<4,frameTargetMet:evidence.perf.frameP95<16.6});
  console.log('Verified',modes.at(-1).mode,'retry',retry.elapsedMs,'ms; CPU p95',evidence.perf.cpuP95,'ms; frame p95',evidence.perf.frameP95,'ms');
  await context.close();
}
try {
  if(!process.env.ASHEN_URL) {
    if(!existsSync('dist/main.js'))throw new Error('Build first with bun run build, or set ASHEN_URL.');
    server=Bun.spawn([process.execPath,'scripts/serve.ts'],{env:{...process.env,PORT:'4187'},stdout:'ignore',stderr:'inherit'});
    let served=false;
    for(let i=0;i<80;i++){try{if((await fetch(url)).ok){served=true;break;}}catch{}await Bun.sleep(100);}
    assert.ok(served,'Verification server did not start');
  }
  browser=await chromium.launch({headless:true,executablePath,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-dev-shm-usage']});
  for(const offline of [false,true])await runMode(offline);
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const page=await ctx.newPage();
  watch(page);
  await page.goto(url);
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready);
  await screenshot(page,'07-mobile-title');
  await page.locator('#start').tap();
  await page.locator('[data-act="attack"]').tap();
  await page.waitForFunction(()=>window.__ASHENECHO__.snapshot().trace.attacks>0);
  await screenshot(page,'08-mobile-duel');
  mobile.touchAttack=(await snapshot(page)).trace.attacks;
  await ctx.close();
  assert.deepEqual(errors,[]);
} catch(e) {
  failure=String(e?.message||e).split('Call log:')[0].slice(0,6000);
  throw e;
} finally {
  await browser?.close();
  server?.kill();
  await Bun.write(out+'/verification.json',JSON.stringify({status:failure?'failed':'passed',failure,url,captures,modes,mobile,errors,rendererMode:'Chromium ANGLE SwiftShader (software)'},null,2)+'\n');
}
