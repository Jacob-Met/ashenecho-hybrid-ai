import assert from 'node:assert/strict';import {chromium} from 'playwright';import {createHash} from 'node:crypto';import {relative} from 'node:path';
const out=import.meta.dir,sha=b=>createHash('sha256').update(b).digest('hex');
const report={scope:'Matched real 60Hz hazard-.7 duel states on one reused 704×396 SwiftShader context. Game input holds block. Each shot force-refreshes shadows; warning/release each submit all three stream slots. QA reads the uploaded rim transform and actual view-projection matrix; no application data or GL availability override.',refs:{A:'62b6788f778ea880287afe734006d4c794e3c133',B:'0d5b18c785ffaea864f28cc66e282697c4f0e5fd'},source:{},shots:[],errors:[],status:'running'};
const save=()=>Bun.write(out+'/report.json',JSON.stringify(report,null,2));await save();let browser;
try{
 report.binary='/workspace/ashenecho/tmp/chromium';report.flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disk-cache-size=1048576'];
 browser=await chromium.launch({executablePath:report.binary,args:report.flags,headless:true,timeout:15000});report.version=browser.version();
 const page=await browser.newPage({viewport:{width:704,height:396},deviceScaleFactor:1});page.on('pageerror',e=>report.errors.push(String(e)));page.on('crash',()=>report.errors.push('page crashed'));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 await page.setContent('<style>*{margin:0}canvas{display:block;width:704px;height:396px}</style><canvas></canvas>');
 await page.evaluate(()=>{
  const cv=document.querySelector('canvas'),gl=cv.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'}),probe={cv,gl,baseline:{},rim:null,matrix:null};
  const vp=new Set(),find=gl.getUniformLocation.bind(gl),matrix=gl.uniformMatrix4fv.bind(gl),upload=gl.bufferSubData.bind(gl);
  gl.getUniformLocation=(p,n)=>{const l=find(p,n);if(l&&n==='vp')vp.add(l);return l;};
  gl.uniformMatrix4fv=(l,t,v)=>{if(vp.has(l))probe.matrix=Array.from(v);return matrix(l,t,v);};
  gl.bufferSubData=(...args)=>{const [,,data,start,count]=args;
   if(count===48&&Math.abs(data[start+11]+6.45)<.001&&Math.abs(data[start+7]-2.85)<.06)probe.rim=[data[start+3],data[start+7],data[start+11]];
   return upload(...args);};
  window.fixture=probe;
 });
 for(const [arm,ref] of Object.entries(report.refs)){
  const built=await Bun.build({entrypoints:['src/render/.qa/cache-entry.ts'],format:'iife',target:'browser',plugins:[{name:'pin',setup(b){b.onLoad({filter:/\/src\/.*\.ts$/},async({path})=>{if(path.includes('/.qa/'))return;return{loader:'ts',contents:await Bun.$`git show ${ref+':'+relative(process.cwd(),path)}`.text()};});}}]});assert.ok(built.success);const code=await built.outputs[0].text();report.source[arm]={tree:(await Bun.$`git rev-parse ${ref+'^{tree}'}`.text()).trim(),bundleSHA256:sha(code)};
  await page.addScriptTag({content:code});await page.evaluate(()=>{
   const q=window.fixture;q.rim=null;q.r=makeRenderer(q.cv);q.g=makeGame();q.g.applyDoctrine({...q.g.state.doctrine,hazard:.7});q.g.start();q.input={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:true};
  });
  for(const stage of ['quiet','warning','release']){
   const res=await page.evaluate(async({arm,stage})=>{
    const q=window.fixture,{cv,gl,r,g,input}=q,s=g.state,p=s.arenaPulse;
    const dt=1/60;function step(){g.step(dt,input);if(s.phase!=='combat'||s.time>8)throw Error('Real warning missing');}
    if(stage==='quiet'){while(s.time<.4)step();}
    else if(stage==='warning'){while(p.phase!=='warning')step();while(1.15-p.time<.145)step();}
    else {while(p.phase==='warning')step();if(p.phase!=='wave')throw Error('Missing wave');}
    for(let i=0;i<(stage==='quiet'?1:3);i++){
      const until=performance.now()+10000;let accepted=false;
      while(!accepted&&performance.now()<until){await new Promise(requestAnimationFrame);accepted=r.render(s,0,true);}
      if(!accepted)throw Error('Admission timed out');
    }
    const pix=new Uint8Array(cv.width*cv.height*4);gl.readPixels(0,0,cv.width,cv.height,gl.RGBA,gl.UNSIGNED_BYTE,pix);
    const png=cv.toDataURL().split(',')[1];let changed=0,max=0,minX=cv.width,minY=cv.height,maxX=-1,maxY=-1;
    if(arm==='A')q.baseline[stage]=pix;else for(let i=0;i<pix.length;i+=4){
      let d=0;for(let k=0;k<4;k++)d=Math.max(d,Math.abs(pix[i+k]-q.baseline[stage][i+k]));if(!d)continue;
      const x=i/4%cv.width,y=cv.height-1-Math.floor(i/4/cv.width);changed++;max=Math.max(max,d);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
    }
    function project([x,y,z]){const m=q.matrix,w=m[3]*x+m[7]*y+m[11]*z+m[15];return [(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w)*cv.width/2,(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/w)*cv.height/2];}
    const origin=project([0,2.85,-6.45]),rim=q.rim?project(q.rim):origin;return {png,raw:pix.toBase64(),arm,stage,time:s.time,phase:p.phase,remaining:p.time,radius:p.radius,hp:s.player.hp,stats:{...r.stats},rimWorld:q.rim,origin,rim,shift:rim[0]-origin[0],changed,max,bounds:changed?[minX,minY,maxX,maxY]:null,glError:gl.getError(),lost:gl.isContextLost()};
   },{arm,stage});
   const {png,raw,...v}=res;v.file=arm+'-'+stage+'.png';v.rawSHA256=sha(Buffer.from(raw,'base64'));await Bun.write(out+'/'+v.file,Buffer.from(png,'base64'));report.shots.push(v);await save();
   console.log(arm,stage,v.phase,v.shift,v.changed,v.bounds,v.glError);
   assert.ok(!v.glError&&!v.lost&&!v.stats.errorCount);if(arm==='B'){
    const baseline=report.shots.find(x=>x.stage===stage&&x.arm==='A');for(const k of ['time','phase','radius','remaining','hp'])assert.equal(v[k],baseline[k]);assert.equal(v.stats.drawCalls,baseline.stats.drawCalls);assert.equal(v.stats.triangles,baseline.stats.triangles);
    if(stage==='warning'){assert.ok(v.shift>=3);assert.ok(v.changed>20);}else assert.equal(v.rawSHA256,baseline.rawSHA256);
   }
  }
  await page.evaluate(()=>fixture.r.dispose());
 }
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.status='failed';report.failure=String(e);process.exitCode=1;}finally{await browser?.close();await save();console.log(report.status,report.failure??out+'/report.json');}
