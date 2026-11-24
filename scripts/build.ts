import {mkdir, readdir, copyFile} from 'node:fs/promises';
await mkdir('dist', {recursive:true});
const envKeys=['FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN','FIREBASE_PROJECT_ID','FIREBASE_STORAGE_BUCKET','FIREBASE_MESSAGING_SENDER_ID','FIREBASE_APP_ID','FIREBASE_APPCHECK_SITE_KEY','FIREBASE_APPCHECK_DEBUG_TOKEN','FIREBASE_AI_MODEL'];
const publicEnv:Record<string,string>={};
for(const key of envKeys) publicEnv[key]=process.env[key]||'';
const result=await Bun.build({entrypoints:['src/main.ts'],outdir:'dist',target:'browser',format:'esm',minify:true,splitting:true,define:{'__ASHENECHO_ENV__':JSON.stringify(publicEnv)},naming:{entry:'[name].[ext]',chunk:'chunks/[name]-[hash].[ext]'}});
if(!result.success){for(const log of result.logs)console.error(log);process.exit(1)}
for(const f of await readdir('public'))await copyFile(`public/${f}`,`dist/${f}`);
const assets=(await readdir('dist',{recursive:true})).filter(f=>!f.endsWith('.map')&&!f.includes('sw.js'));
const cache='ashenecho-'+new Bun.CryptoHasher('sha256').update(await Bun.file('dist/main.js').arrayBuffer()).digest('hex').slice(0,12);
await Bun.write('dist/sw.js',`const CACHE=${JSON.stringify(cache)}; const ASSETS=${JSON.stringify(['/',...assets.filter(f=>f.includes('.')).map(f=>'/'+f)])};self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ashenecho-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==self.location.origin||e.request.method!=='GET')return;e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request)))})`);
console.log(`Built ${result.outputs.length} bundles; offline shell ${cache}`);
