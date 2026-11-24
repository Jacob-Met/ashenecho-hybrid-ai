import {resolve,sep} from 'node:path';
const root=resolve('dist');
const port=Number(process.env.PORT||4173);
const server=Bun.serve({hostname:'0.0.0.0',port,async fetch(req){let pathname:string;try{pathname=decodeURIComponent(new URL(req.url).pathname)}catch{return new Response('Bad path',{status:400})}const path=resolve(root,'.'+pathname);if(path!==root&&!path.startsWith(root+sep))return new Response('Forbidden',{status:403});const file=Bun.file(pathname==='/'?resolve(root,'index.html'):path);if(await file.exists())return new Response(file,{headers:{'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});return new Response('Not found',{status:404});}});
console.log(`AshenEcho listening on http://localhost:${server.port}`);
