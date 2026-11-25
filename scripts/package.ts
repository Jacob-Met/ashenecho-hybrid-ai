import {cp,mkdir,rm,mkdtemp,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';

const archive=resolve('artifacts/AshenEcho-web.zip');
if(!await Bun.file('dist/build.json').exists())throw new Error('Build first');
if(!await Bun.file('media/verification.json').exists())throw new Error('Run browser verification before packaging');
const build=await Bun.file('dist/build.json').json();
const report=await Bun.file('media/verification.json').json();
if(build.sourceDirty!==false)throw new Error('Package requires a build from committed source');
if(report.functionalStatus!=='passed')throw new Error('Browser functional verification must pass');
for(const key of ['version','sourceCommit','sourceTree','sourceDirty']){
  if(report.build?.[key]!==build[key])throw new Error('Verification does not match this build: '+key);
}
if(!await Bun.file('media/lifecycle-verification.json').exists())throw new Error('Run lifecycle verification before packaging');
const lifecycle=await Bun.file('media/lifecycle-verification.json').json();
if(lifecycle.synthetic?.status!=='passed'||lifecycle.navigation?.status!=='completed'||!Array.isArray(lifecycle.errors)||lifecycle.errors.length)throw new Error('Lifecycle verification must pass');
for(const key of ['version','sourceCommit','sourceTree','sourceDirty']){
  if(lifecycle.build?.[key]!==build[key])throw new Error('Lifecycle verification does not match this build: '+key);
}
if(!await Bun.file('media/pause-presentation.json').exists())throw new Error('Run pause presentation verification before packaging');
const paused=await Bun.file('media/pause-presentation.json').json();
if(paused.status!=='passed'||!Array.isArray(paused.errors)||paused.errors.length)throw new Error('Pause presentation verification must pass');
for(const key of ['version','sourceCommit','sourceTree','sourceDirty']){
  if(paused.build?.[key]!==build[key])throw new Error('Pause presentation verification does not match this build: '+key);
}
const staging=await mkdtemp(resolve(tmpdir(),'ashenecho-release-'));
const stage=resolve(staging,'web');
try {
  await cp('dist',stage,{recursive:true});
  await cp('LICENSE',stage+'/LICENSE');
  await cp('media/verification.json',stage+'/verification.json');
  await cp('media/lifecycle-verification.json',stage+'/lifecycle-verification.json');
  await cp('media/pause-presentation.json',stage+'/pause-presentation.json');
  await Bun.write(stage+'/serve.mjs',`import {resolve,sep} from 'node:path';
const root=import.meta.dir;const port=Number(process.env.PORT||4173);
Bun.serve({hostname:'127.0.0.1',port,async fetch(req){let u;try{u=decodeURIComponent(new URL(req.url).pathname)}catch{return new Response('Invalid path',{status:400})}const path=resolve(root,'.'+(u==='/'?'/index.html':u));if(!path.startsWith(root+sep))return new Response('Forbidden',{status:403});const f=Bun.file(path);return await f.exists()?new Response(f):new Response('Not found',{status:404})}});
console.log('AshenEcho — open http://localhost:'+port);`);
  await Bun.write(stage+'/START.sh','#!/bin/sh\ncd "$(dirname "$0")"\nexec bun serve.mjs\n');
  await Bun.write(stage+'/START.cmd','@echo off\r\ncd /d "%~dp0"\r\nbun serve.mjs\r\npause\r\n');
  await Bun.write(stage+'/READ_ME.txt',`ASHENECHO — STEEL REMEMBERS
Version: ${build.version}
Source: ${build.sourceCommit}

Install Bun from https://bun.sh if needed. No package installation is needed for this prebuilt game.
Windows: open START.cmd. macOS/Linux: run sh START.sh.
Then open http://localhost:4173 in a WebGL 2 browser.

WASD/arrows move. J attacks. K deflects; hold K to guard. Space dodges.
E performs a deathblow on a staggered boss. R retries. I opens the Director. Escape pauses.
Phones have touch controls.

Open once online to cache this web build. The Director's Airplane mode suppresses cloud work.
Local tactics are labeled heuristic when a device model is unavailable.
Cloud inference needs Firebase configuration at build time. This archive has no credentials.

verification.json separates functional results and software-rendered performance.
lifecycle-verification.json and pause-presentation.json retain separate page-lifetime and frozen-presentation checks.
Physical hardware 60 FPS, live model latency, cloud services and native iOS are separate gates.
Source: https://github.com/Jacob-Met/ashenecho-hybrid-ai
License: Apache-2.0 (included).
`);
  const ready=resolve(staging,'AshenEcho-web.zip');
  const zip=Bun.spawnSync(['zip','-q','-r',ready,'.'],{cwd:stage});
  if(zip.exitCode)throw new Error(zip.stderr.toString());
  await mkdir('artifacts',{recursive:true});
  await rename(ready,archive);
  const hash=new Bun.CryptoHasher('sha256').update(await Bun.file(archive).arrayBuffer()).digest('hex');
  await Bun.write('artifacts/SHA256SUMS',hash+'  AshenEcho-web.zip\n');
  console.log(archive+' ('+Bun.file(archive).size+' bytes)');
} finally {
  await rm(staging,{recursive:true,force:true});
}
