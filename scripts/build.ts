import {mkdir,readdir,copyFile,rm} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true});
await mkdir('dist',{recursive:true});
const envKeys=['FIREBASE_API_KEY','FIREBASE_AUTH_DOMAIN','FIREBASE_PROJECT_ID','FIREBASE_STORAGE_BUCKET','FIREBASE_MESSAGING_SENDER_ID','FIREBASE_APP_ID','FIREBASE_APPCHECK_SITE_KEY','FIREBASE_REMOTE_CONFIG','FIREBASE_AI_MODEL'];
const publicEnv:Record<string,string>={};
for(const key of envKeys)publicEnv[key]=process.env[key]||'';
const result=await Bun.build({entrypoints:['src/main.ts'],outdir:'dist',target:'browser',format:'esm',minify:true,splitting:true,define:{'__ASHENECHO_ENV__':JSON.stringify(publicEnv)},naming:{entry:'[name].[ext]',chunk:'chunks/[name]-[hash].[ext]'}});
if(!result.success){for(const log of result.logs)console.error(log);process.exit(1)}
for(const f of await readdir('public'))await copyFile(`public/${f}`,`dist/${f}`);
const sourceCommit=Bun.spawnSync(["git","rev-parse","HEAD"]).stdout.toString().trim();
const sourceTree=Bun.spawnSync(["git","rev-parse","HEAD^{tree}"]).stdout.toString().trim();
const sourceDirty=Bun.spawnSync(["git","status","--porcelain"]).stdout.toString().trim().length>0;
await Bun.write("dist/build.json",JSON.stringify({version:(await Bun.file("package.json").json()).version,sourceCommit,sourceTree,sourceDirty})+"\n");
const assets=(await readdir('dist',{recursive:true})).filter(f=>f.includes('.')&&!f.endsWith('.map')&&f!=='sw.js').sort();
const digest=new Bun.CryptoHasher('sha256');
for(const f of assets){digest.update(f);digest.update(await Bun.file('dist/'+f).arrayBuffer())}
const cache='ashenecho-'+digest.digest('hex').slice(0,12);
await Bun.write('dist/sw.js',`const CACHE=${JSON.stringify(cache)};const ASSETS=${JSON.stringify(['/',...assets.map(f=>'/'+f)])};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ashenecho-')&&k!==CACHE).slice(0,-1).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==self.location.origin||e.request.method!=='GET')return;e.respondWith(caches.open(CACHE).then(c=>c.match(e.request)).then(current=>current||caches.match(e.request)).then(cached=>cached||fetch(e.request)))});`);
console.log(`Built ${result.outputs.length} bundles; offline shell ${cache}; ${assets.length} cached files`);
