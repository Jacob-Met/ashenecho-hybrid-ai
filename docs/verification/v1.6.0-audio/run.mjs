import assert from 'node:assert/strict';
import {join} from 'node:path';
import {chromium} from 'playwright';
const [tag,ref]=process.argv.slice(2),dir=import.meta.dir;
assert.match(tag,/^[a-z0-9-]+$/);
assert.match(ref,/^[a-f0-9]{7,40}$/);
const file=join(dir,tag+'.json'),pcmFile=join(dir,tag+'-pcm.json');
for(const path of [file,pcmFile])assert.equal(await Bun.file(path).exists(),false);
function git(...args){
 const p=Bun.spawnSync(['git',...args]);assert.equal(p.exitCode,0);return p.stdout.toString();
}
const sha=s=>new Bun.CryptoHasher('sha256').update(s).digest('hex');
const commit=git('rev-parse',ref).trim(),source=git('show',commit+':src/audio/index.ts');
const build=await Bun.build({entrypoints:[join(dir,'offline-entry.ts')],target:'browser',format:'esm',plugins:[{
 name:'pinned audio module',setup(build){
  build.onResolve({filter:/^\.\.\/\.\.\/src\/audio$/},()=>({path:'pinned',namespace:'audio'}));
  build.onLoad({filter:/.*/,namespace:'audio'},()=>({contents:source,loader:'ts'}));
 }}]});
assert.ok(build.success,build.logs.join('\n'));
const js=await build.outputs[0].text();
const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(req){
 if(new URL(req.url).pathname==='/audit.js')return new Response(js,{headers:{'Content-Type':'text/javascript'}});
 return new Response('<!doctype html><title>Offline PCM audit</title><link rel="icon" href="data:,">',{headers:{'Content-Type':'text/html'}});
}});
const r={kind:'offline-pcm-diagnostic',scope:'Native offline PCM and graph allocation counts; simulated game events, no audition or hardware measurement.',sourceCommit:commit,sourceTree:git('rev-parse',commit+'^{tree}').trim(),audioSha256:sha(source),
 driverSha256:sha(await Bun.file(import.meta.path).text()),entrySha256:sha(await Bun.file(join(dir,'offline-entry.ts')).text()),bundleSha256:sha(js),errors:[],status:'pending'};
let browser,timer;
async function run(){
 browser=await chromium.launch({headless:true,executablePath:'/workspace/toolchains/playwright/alternate-153/extracted/chromium',args:['--disable-gpu','--disable-dev-shm-usage']});
 r.browser=browser.version();const page=await browser.newPage();
 page.on('pageerror',e=>r.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')r.errors.push(m.text());});
 await page.goto(server.url.href);
 const {pcm,...m}=await page.evaluate(async()=>{const m=await import('/audit.js');return m.audit();});
 const samples=JSON.stringify(pcm)+'\n';await Bun.write(pcmFile,samples);r.pcm={file:tag+'-pcm.json',sha256:sha(samples)};
 r.measurement=m;
 assert.deepEqual(r.errors,[]);assert.deepEqual(m.atUnlock,m.afterEvents);assert.deepEqual(m.atUnlock,m.afterRapidEvents);
 assert.equal(m.preSteal.maxAbsoluteSampleDifference,0);assert.equal(m.rapid.secondFrame-m.stealFrame,128);
 assert.ok(m.rapid.finalTrianglePeak>.01);
 if(tag.startsWith('candidate')){
  assert.equal(m.release.maxAbsoluteSampleDifference,0);assert.equal(m.rapid.distinctLane,true);
  assert.equal(m.rapid.intermediatePeakAfterCanceledOnset,0);assert.equal(Object.values(m.atUnlock).reduce((a,b)=>a+b,0),43);
 }else{assert.ok(m.release.maxAbsoluteSampleDifference>.001);assert.equal(Object.values(m.atUnlock).reduce((a,b)=>a+b,0),27);}
 r.status='completed';
}
try{await Promise.race([run(),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('PCM probe exceeded 22s')),22000))]);}
catch(e){r.status='failed';r.failure=String(e.message||e);process.exitCode=1;}
finally{clearTimeout(timer);await Bun.write(file,JSON.stringify(r,null,2)+'\n');await browser?.close();server.stop(true);console.log(r.status,r.failure||'',r.measurement?.release,r.measurement?.rapid);}
