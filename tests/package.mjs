import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
const app=process.cwd();
const stage=await mkdtemp(resolve(tmpdir(),'ashenecho-package-'));
const unzip=Bun.spawnSync(['unzip','-q',app+'/artifacts/AshenEcho-web.zip','-d',stage]);
assert.equal(unzip.exitCode,0,unzip.stderr.toString());
const source=await Bun.file(app+'/dist/build.json').json();
assert.deepEqual(await Bun.file(stage+'/build.json').json(),source);
const bundledReport=await Bun.file(stage+'/verification.json').json();
const lifecycle=await Bun.file(stage+'/lifecycle-verification.json').json();
assert.equal(lifecycle.synthetic.status,'passed');
assert.equal(lifecycle.navigation.status,'completed');
assert.deepEqual(lifecycle.errors,[]);
for(const k of ['version','sourceCommit','sourceTree','sourceDirty'])assert.equal(source[k],lifecycle.build[k]);
const paused=await Bun.file(stage+'/pause-presentation.json').json();
assert.equal(paused.status,'passed');assert.deepEqual(paused.errors,[]);
for(const k of ['version','sourceCommit','sourceTree','sourceDirty'])assert.equal(source[k],paused.build[k]);
for(const receipt of ['verification.json','lifecycle-verification.json','pause-presentation.json']){
  assert.equal(Buffer.compare(Buffer.from(await Bun.file(stage+'/'+receipt).arrayBuffer()),Buffer.from(await Bun.file(app+'/media/'+receipt).arrayBuffer())),0,'Archive receipt mismatch '+receipt);
}
assert.equal(bundledReport.functionalStatus,'passed');
for(const k of ['version','sourceCommit','sourceTree'])assert.equal(source[k],bundledReport.build[k]);
async function compare(dir,relative=''){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const next=join(relative,entry.name);
    if(entry.isDirectory())await compare(join(dir,entry.name),next);
    else assert.equal(Buffer.compare(Buffer.from(await Bun.file(join(dir,entry.name)).arrayBuffer()),Buffer.from(await Bun.file(join(stage,next)).arrayBuffer())),0,'Archive mismatch '+next);
  }
}
await compare(app+'/dist');
const reservation=Bun.serve({hostname:'127.0.0.1',port:0,fetch:()=>new Response('')});
const port=reservation.port;reservation.stop(true);
const url='http://127.0.0.1:'+port;
const server=Bun.spawn(['sh','START.sh'],{cwd:stage,env:{...process.env,PORT:String(port)},stdout:'ignore',stderr:'pipe'});
let browser;
const errors=[];
try {
  for(let n=0;n<40;n++){
    try{if((await fetch(url)).ok)break;}catch{}
    await Bun.sleep(50);
  }
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||[chromium.executablePath(),'/workspace/ashenecho/tmp/chromium','/usr/bin/chromium'].find(path=>existsSync(path)),headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:960,height:540}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(url,{waitUntil:'load',timeout:30000});
  await page.waitForFunction(()=>window.__ASHENECHO__?.ready,null,{timeout:30000});
  assert.deepEqual(await page.evaluate(()=>fetch('/build.json').then(r=>r.json())),source);
  await page.getByRole('button',{name:'Enter the courtyard'}).click();
  await page.waitForFunction(()=>window.__ASHENECHO__.snapshot().phase==='combat');
  const result={status:'passed',build:source,archiveBytes:Bun.file(app+'/artifacts/AshenEcho-web.zip').size,allDistBytesMatched:true,combatReceiptMatched:true,lifecycleReceiptMatched:true,pauseReceiptMatched:true,dependencyInstallRequired:false,launcher:'sh START.sh',browser:await browser.version(),ready:true,enteredCombat:true,errors};
  assert.equal(errors.length,0);
  await Bun.write(app+'/media/package-verification.json',JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result,null,2));
}finally{await browser?.close();server.kill();await rm(stage,{recursive:true,force:true});}
