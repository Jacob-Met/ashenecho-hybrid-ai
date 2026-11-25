import assert from 'node:assert/strict';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {checkArenaPixels} from '../../tests/arena-pixels.mjs';
const out=import.meta.dir,dist=resolve(out,'source/dist'),budget=60000;
const source=await Bun.file(out+'/source/tests/verify.mjs').text();
const measure=new Function('assert',source.slice(source.indexOf('async function checkMobileBounds('),source.indexOf('async function runMobile()'))+';return checkMobileBounds;')(assert);
const resize=new Function('timeout',source.slice(source.indexOf('async function resizeAndPresent('),source.indexOf('async function screenshot('))+';return resizeAndPresent;')(budget);
const targets=['#stick','[data-act="dodge"]','[data-act="parry"]','[data-act="attack"]','[data-act="deathblow"]','#pause'];
const r={kind:'real-input stagger hint and touch-target check',scope:'Chromium coarse-pointer emulation and fine-pointer desktop. The input driver reads public windup cues and presses parry through the normal game input path. Native touch and keyboard finish actions complete the duels.',errors:[],cases:[],stage:'launch',status:'pending'};
const record=()=>Bun.write(out+'/receipt.json',JSON.stringify(r,null,2)+'\n');
const server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){const p=new URL(req.url).pathname,f=resolve(dist,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(dist+sep))return new Response(null,{status:403});const b=Bun.file(f);return await b.exists()?new Response(b):new Response(null,{status:404});}});
let browser,timer;
async function drive(page){
 return page.evaluate((budget)=>new Promise((resolve,reject)=>{
  const a=window.__ASHENECHO__,c=a.cue,started=performance.now();let pressed=false;
  function watch(){
   if(c.action==='stagger'&&c.stagger>0){const s=a.snapshot();resolve({phase:s.phase,action:s.boss.action,parries:s.trace.parries,attempts:s.trace.parryAttempts});return;}
   if(c.phase!=='combat'||performance.now()-started>budget){reject(Error('stagger unavailable '+JSON.stringify(a.snapshot().trace)));return;}
   if(c.action==='windup'){if(!pressed&&c.windup<=.12){a.input('parry',true);pressed=true;}}else pressed=false;
   requestAnimationFrame(watch);
  }requestAnimationFrame(watch);
 }),budget);
}
async function one(touch){
 const ctx=await browser.newContext({viewport:{width:400,height:280},deviceScaleFactor:1,isMobile:touch,hasTouch:touch});
 try{
  const page=await ctx.newPage();page.setDefaultTimeout(budget);
  page.on('pageerror',e=>r.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')r.errors.push(m.text());});
  r.stage=touch?'phone start':'desktop start';await record();await page.goto(server.url.href);
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready);
  const build=await page.evaluate(()=>fetch('/build.json').then(x=>x.json()));
  assert.equal(build.sourceDirty,false);assert.equal(build.sourceCommit,'c7ac9d875cd93807407579cb6a5ad894d9a92fb7');if(r.build)assert.deepEqual(r.build,build);else r.build=build;
  const start=page.locator('#start');if(touch)await start.tap();else await start.click();
  const item={touch,captures:[]};r.cases.push(item);
  await page.waitForFunction(()=>window.__ASHENECHO__.cue.phase==='combat');
  assert.equal(await page.locator('#finish').isVisible(),false);
  assert.equal(await page.locator(targets[4]).isDisabled(),true);
  r.stage=touch?'phone parries':'desktop parries';await record();
  item.stagger=await drive(page);assert.equal(item.stagger.phase,'combat');assert.ok(item.stagger.parries>=4);
  for(const [width,height,name] of touch?[[390,844,'01-portrait'],[844,390,'02-landscape']]:[[960,540,'03-desktop']]){
   r.stage=name;await record();await resize(page,{width,height});
   const ui=await page.evaluate(()=>{
    const a=window.__ASHENECHO__,h=document.querySelector('#finish'),k=h.querySelector('kbd'),f=document.querySelector('[data-act="deathblow"]');
    return {hint:h.innerText.trim().replace(/\s+/g,' '),keyVisible:k.getClientRects().length>0,hintVisible:h.getClientRects().length>0,finishEnabled:!f.disabled,button:f.innerText.trim(),touchVisible:f.getClientRects().length>0,coarse:matchMedia('(pointer:coarse)').matches,action:a.cue.action,glErrors:a.performance().errors,presentations:a.presentations};
   });
   assert.equal(ui.hint,touch?'Tap Finish':'E Deathblow');assert.equal(ui.keyVisible,!touch);assert.equal(ui.hintVisible,true);
   assert.equal(ui.action,'stagger');assert.equal(ui.coarse,touch);assert.equal(ui.touchVisible,touch);assert.equal(ui.finishEnabled,true);assert.equal(ui.glErrors,0);
   if(touch)assert.equal(ui.button,'Finish');
   const bounds=touch?await measure(page,targets,true):null;
   const png=await page.screenshot({path:out+'/'+name+'.png'}),arena=checkArenaPixels(png,name);
   assert.equal(await page.evaluate(()=>window.__ASHENECHO__.cue.action),'stagger');
   item.captures.push({name,width,height,ui,bounds,arena,sha256:new Bun.CryptoHasher('sha256').update(png).digest('hex')});await record();
  }
  if(touch)await page.locator(targets[4]).tap();else await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__ASHENECHO__.cue.phase==='victory');
  item.outcome=await page.evaluate(()=>window.__ASHENECHO__.snapshot().trace.outcome);
  assert.equal(item.outcome,'victory');
 }finally{await ctx.close();}
}
async function run(){
 browser=await chromium.launch({headless:true,executablePath:'/workspace/ashenecho/tmp/chromium',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
 r.browser=browser.version();r.driverSha256=new Bun.CryptoHasher('sha256').update(await Bun.file(import.meta.path).arrayBuffer()).digest('hex');
 await one(true);await one(false);assert.deepEqual(r.errors,[]);r.status='passed';r.stage='complete';
}
try{await Promise.race([run(),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Stagger check exceeded 150s at '+r.stage)),150000))]);}
catch(e){r.status='failed';r.error=String(e.message||e);process.exitCode=1;}
finally{clearTimeout(timer);await record();await browser?.close();server.stop(true);console.log(r.status,r.stage,r.error||'');}
