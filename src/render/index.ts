import type {GameState, Renderer} from '../types';
import type {ArenaState} from "../game/pulse";
import {bellRecoil,swingBellPart} from './gate-bell';
import {Shape as S,geometry} from './mesh';
import {actors,courtyard,type Place} from './scene';
import {RAIN_INDEX_SCALE,RAIN_SEEDS} from "./rain";
import {vert,frag,skyVert,skyFrag,glowFrag,compositeFrag} from './shaders';

function view(out:Float32Array, ex:number,ey:number,ez:number,tx:number,ty:number,tz:number,aspect:number,ortho=false) {
  let zx=ex-tx,zy=ey-ty,zz=ez-tz;
  const len=Math.hypot(zx,zy,zz);zx/=len;zy/=len;zz/=len;
  const mag=Math.hypot(zz,zx),xx=zz/mag,xz=-zx/mag;
  const yx=zy*xz, yy=zz*xx-zx*xz,yz=-zy*xx;
  const a=ortho?1/17:1.95/aspect,b=ortho?1/17:1.95;
  const c=ortho?-2/75:-1.002,d=ortho?-1:-.20;
  out[0]=a*xx;out[4]=0;out[8]=a*xz;out[12]=-a*(xx*ex+xz*ez);
  out[1]=b*yx;out[5]=b*yy;out[9]=b*yz;out[13]=-b*(yx*ex+yy*ey+yz*ez);
  out[2]=c*zx;out[6]=c*zy;out[10]=c*zz;out[14]=d-c*(zx*ex+zy*ey+zz*ez);
  out[3]=ortho?0:-zx;out[7]=ortho?0:-zy;out[11]=ortho?0:-zz;out[15]=ortho?1:zx*ex+zy*ey+zz*ez;
}
export function createRenderer(canvas:HTMLCanvasElement) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
  if(!gl) throw new Error('WebGL 2 is required to enter the courtyard.');
  const gpu=gl;
  function program(v:string,f:string){
    const pr=gpu.createProgram()!;
    for(const [type,source] of [[gpu.VERTEX_SHADER,v],[gpu.FRAGMENT_SHADER,f]] as const){
      const sh=gpu.createShader(type)!;gpu.shaderSource(sh,source);gpu.compileShader(sh);
      if(!gpu.getShaderParameter(sh,gpu.COMPILE_STATUS))throw new Error(gpu.getShaderInfoLog(sh)??'Shader compilation failed');
      gpu.attachShader(pr,sh);gpu.deleteShader(sh);
    }
    gpu.linkProgram(pr);if(!gpu.getProgramParameter(pr,gpu.LINK_STATUS))throw new Error(gpu.getProgramInfoLog(pr)??'Shader link failed');
    return pr;
  }
  const scene=program(vert,frag),sky=program(skyVert,skyFrag),depth=program(vert,`#version 300 es
precision highp float;void main(){}`);
  const glowProgram=program(skyVert,glowFrag),composite=program(skyVert,compositeFrag);
  // Texture units 0, 1 and 2 always hold shadow depth, scene color and bloom.
  const vp=gl.getUniformLocation(scene,'vp'),light=gl.getUniformLocation(scene,'light'),eye=gl.getUniformLocation(scene,'eye'),clock=gl.getUniformLocation(scene,'clock');
  const weather=gl.getUniformLocation(scene,'weather');
  const bell=gl.getUniformLocation(scene,'bell'),fighters=gl.getUniformLocation(scene,'fighters');
  const depthVP=gl.getUniformLocation(depth,'vp'),skyAspect=gl.getUniformLocation(sky,'aspect');
  const camera=new Float32Array(16),lightMat=new Float32Array(16);
  view(lightMat,-17,25,-16,0,0,-4,1,true);
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  const renderer=String(debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));
  const software=/swiftshader|llvmpipe/i.test(renderer);
  const queries:WebGLQuery[]=[];
  if(software){
    for(let i=0;i<2;i++){
      const query=gl.createQuery();
      if(!query){
        for(const handle of queries)gl.deleteQuery(handle);
        throw new Error("Unable to allocate software renderer submission queries");
      }
      queries.push(query);
    }
  }
  let queryHead=0,shadowRequested=false;
  const shadowSize=software?384:768, shadowPeriod=software?6:3;
  gl.useProgram(scene);gl.uniformMatrix4fv(light,false,lightMat);gl.uniform1f(gl.getUniformLocation(scene,"shadowTexel"),1/shadowSize);
  gl.useProgram(glowProgram);gl.uniform1i(gl.getUniformLocation(glowProgram,"sceneTex"),1);
  gl.useProgram(composite);gl.uniform1i(gl.getUniformLocation(composite,"sceneTex"),1);gl.uniform1i(gl.getUniformLocation(composite,"glowTex"),2);
  gl.useProgram(depth);gl.uniformMatrix4fv(depthVP,false,lightMat);
  const strikeLoc=gl.getUniformLocation(composite,"strike");
  const stats={drawCalls:0,triangles:0,renderer,width:0,height:0,errorCount:0,submissionLimit:queries.length,pendingQueries:0,deferredFrames:0};
  function batch(shape:S){
    const geom=geometry(shape),mesh=gpu.createBuffer()!,index=gpu.createBuffer()!;
    const data=new Float32Array(16*2048);
    gpu.bindVertexArray(null);
    gpu.bindBuffer(gpu.ARRAY_BUFFER,mesh);gpu.bufferData(gpu.ARRAY_BUFFER,geom.vertices,gpu.STATIC_DRAW);
    gpu.bindBuffer(gpu.ELEMENT_ARRAY_BUFFER,index);gpu.bufferData(gpu.ELEMENT_ARRAY_BUFFER,geom.indices,gpu.STATIC_DRAW);
    const staticOnly=shape===S.Box||shape===S.Peak||shape===S.Foliage||shape===S.Roof;
    const vaos:WebGLVertexArrayObject[]=[],streams:WebGLBuffer[]=[];
    // Updating a region still referenced by queued draws can stall the driver.
    // Keep static mesh data shared and rotate instance storage for moving geometry.
    for(let j=0;j<(staticOnly?1:3);j++){
      const vao=gpu.createVertexArray()!,instances=gpu.createBuffer()!;
      gpu.bindVertexArray(vao);gpu.bindBuffer(gpu.ARRAY_BUFFER,mesh);gpu.bindBuffer(gpu.ELEMENT_ARRAY_BUFFER,index);
      for(let i=0;i<2;i++){gpu.enableVertexAttribArray(i);gpu.vertexAttribPointer(i,3,gpu.FLOAT,false,24,i*12);}
      gpu.bindBuffer(gpu.ARRAY_BUFFER,instances);
      for(let i=0;i<4;i++){gpu.enableVertexAttribArray(i+2);gpu.vertexAttribPointer(i+2,4,gpu.FLOAT,false,64,i*16);gpu.vertexAttribDivisor(i+2,1);}
      vaos.push(vao);streams.push(instances);
    }
    return {vaos,streams,mesh,index,data,count:0,fixed:0,vertices:geom.indices.length};
  }
  const batches=Array.from({length:S.Count},(_,i)=>batch(i));
  let previousYaw=NaN,cy=1,sy=0;
  const place:Place=(s,x,y,z,w,h,d,color,m=0,yaw=0,lean=0,pitch=0)=>{
    const mesh=batches[s]!,a=mesh.data,i=mesh.count++*16;
    if(yaw!==previousYaw){cy=Math.cos(yaw);sy=Math.sin(yaw);previousYaw=yaw;}
    const cl=lean===0?1:Math.cos(lean),sl=lean===0?0:Math.sin(lean);
    const cp=pitch===0?1:Math.cos(pitch),sp=pitch===0?0:Math.sin(pitch);
    a[i]=cy*cl*w;a[i+1]=sl*w;a[i+2]=-sy*cl*w;a[i+3]=x;
    a[i+4]=(-cy*sl*cp+sy*sp)*h;a[i+5]=cl*cp*h;a[i+6]=(sy*sl*cp+cy*sp)*h;a[i+7]=y;
    a[i+8]=(cy*sl*sp+sy*cp)*d;a[i+9]=-cl*sp*d;a[i+10]=(-sy*sl*sp+cy*cp)*d;a[i+11]=z;
    a[i+12]=(color>>>16)/255;a[i+13]=(color>>8&255)/255;a[i+14]=(color&255)/255;a[i+15]=m;
  };
  const bellStarts=new Int32Array(S.Count),bellCounts=new Int32Array(S.Count);
  courtyard(place,(...part)=>{
    const shape=part[0];
    if(!bellCounts[shape])bellStarts[shape]=batches[shape]!.count;
    bellCounts[shape]!++;
    place(...part);
  });
  // Within each of these three batches the bell's original records are adjacent.
  const bellRanges:{shape:S;batch:ReturnType<typeof batch>;start:number;rest:Float32Array}[]=[];
  for(let shape=0;shape<S.Count;shape++){
    if(!bellCounts[shape])continue;
    const batch=batches[shape]!,start=bellStarts[shape]!*16;
    bellRanges.push({shape,batch,start,rest:batch.data.slice(start,start+bellCounts[shape]!*16)});
  }
  // Weather seeds share the fixed instance region. The vertex shader animates them.
  for(let i=0;i<RAIN_SEEDS;i++)place(S.Drop,(i*.618033)%1,(i*.43735)%1,(i*.38113%1)*24-17,.009,.13,.009,0xadb9b8,-1-i/RAIN_INDEX_SCALE);
  for(let i=0;i<22;i++)place(S.Drop,i*4.32,i*.427,Math.cos(i*7.16)*8,.018,.032,.015,0xff9b53,-3);
  for(const b of batches){
    b.fixed=b.count;
    const dynamic=b.streams.length>1,bytes=(b.fixed+(dynamic?256:0))*64;
    for(const stream of b.streams){
      gl.bindBuffer(gl.ARRAY_BUFFER,stream);gl.bufferData(gl.ARRAY_BUFFER,bytes,dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
      if(b.fixed)gl.bufferSubData(gl.ARRAY_BUFFER,0,b.data,0,b.fixed*16);
    }
  }
  const drawActors=actors(place);
  const shadow=gl.createTexture()!,fb=gl.createFramebuffer()!;
  gl.bindTexture(gl.TEXTURE_2D,shadow);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,shadowSize,shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('Shadow framebuffer incomplete');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  function target(depthBuffer:boolean) {
    const tex=gpu.createTexture()!,buffer=gpu.createFramebuffer()!;
    gpu.bindTexture(gpu.TEXTURE_2D,tex);
    gpu.texParameteri(gpu.TEXTURE_2D,gpu.TEXTURE_MIN_FILTER,gpu.LINEAR);gpu.texParameteri(gpu.TEXTURE_2D,gpu.TEXTURE_MAG_FILTER,gpu.LINEAR);
    gpu.texParameteri(gpu.TEXTURE_2D,gpu.TEXTURE_WRAP_S,gpu.CLAMP_TO_EDGE);gpu.texParameteri(gpu.TEXTURE_2D,gpu.TEXTURE_WRAP_T,gpu.CLAMP_TO_EDGE);
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,buffer);gpu.framebufferTexture2D(gpu.FRAMEBUFFER,gpu.COLOR_ATTACHMENT0,gpu.TEXTURE_2D,tex,0);
    const z=depthBuffer?gpu.createRenderbuffer():null;
    if(z){gpu.bindRenderbuffer(gpu.RENDERBUFFER,z);gpu.framebufferRenderbuffer(gpu.FRAMEBUFFER,gpu.DEPTH_ATTACHMENT,gpu.RENDERBUFFER,z);}
    return {tex,buffer,z,width:0,height:0};
  }
  const image=target(true),bloom=target(false);
  function dimensions(rt:typeof image,w:number,h:number){
    rt.width=w;rt.height=h;
    gpu.bindTexture(gpu.TEXTURE_2D,rt.tex);gpu.texImage2D(gpu.TEXTURE_2D,0,gpu.RGBA8,w,h,0,gpu.RGBA,gpu.UNSIGNED_BYTE,null);
    if(rt.z){gpu.bindRenderbuffer(gpu.RENDERBUFFER,rt.z);gpu.renderbufferStorage(gpu.RENDERBUFFER,gpu.DEPTH_COMPONENT24,w,h);}
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,rt.buffer);
    if(gpu.checkFramebufferStatus(gpu.FRAMEBUFFER)!==gpu.FRAMEBUFFER_COMPLETE)throw new Error('Color framebuffer incomplete');
  }
  let cameraDirty=true,sizeDirty=true;
  // Changing the drawing buffer clears its pixels. Keep the prior composite
  // available to the compositor until we can submit the replacement scene.
  function resize(){sizeDirty=true;}
  function applySize(){
    sizeDirty=false;
    const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
    const ratio=Math.min(devicePixelRatio||1,1.65,(software?704:1920)/Math.max(w,h));
    const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
    if(width===stats.width && height===stats.height)return;
    canvas.width=width;canvas.height=height;
    stats.width=canvas.width;stats.height=canvas.height;
    dimensions(image,canvas.width,canvas.height);dimensions(bloom,Math.max(1,Math.ceil(canvas.width/6)),Math.max(1,Math.ceil(canvas.height/6)));
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,null);
    gpu.activeTexture(gpu.TEXTURE2);gpu.bindTexture(gpu.TEXTURE_2D,bloom.tex);
    gpu.activeTexture(gpu.TEXTURE1);gpu.bindTexture(gpu.TEXTURE_2D,image.tex);
    gpu.activeTexture(gpu.TEXTURE0);gpu.bindTexture(gpu.TEXTURE_2D,shadow);
    gpu.useProgram(sky);gpu.uniform1f(skyAspect,width/height);cameraDirty=true;shadowRequested=true;
  }
  applySize();
  let streamIndex=0,phaseFlashAge=0;
  const streamBellAngles=new Float64Array(3);
  function updateBell(angle:number){
    if(streamBellAngles[streamIndex]===angle)return;
    streamBellAngles[streamIndex]=angle;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const clapperCos=Math.cos(-.45*angle),clapperSin=Math.sin(-.45*angle);
    for(let i=0;i<bellRanges.length;i++){
      const range=bellRanges[i]!,data=range.batch.data;
      if(angle===0)data.set(range.rest,range.start);
      else for(let j=0;j<range.rest.length;j+=16){
        // The two Ball records are the bronze crown followed by the wooden clapper.
        const clapper=range.shape===S.Ball&&j===16;
        swingBellPart(data,range.start+j,range.rest,j,clapper?clapperCos:cos,clapper?clapperSin:sin);
      }
      gpu.bindBuffer(gpu.ARRAY_BUFFER,range.batch.streams[streamIndex]!);
      gpu.bufferSubData(gpu.ARRAY_BUFFER,range.start*4,data,range.start,range.rest.length);
    }
  }
  function draw(isDepth:boolean){
    for(let i=0;i<batches.length;i++){const b=batches[i]!;
      if(!b.count||isDepth&&(i===S.Drop||i===S.Peak||i===S.Foliage))continue;
      gpu.bindVertexArray(b.vaos[b.vaos.length===1?0:streamIndex]!);gpu.drawElementsInstanced(gpu.TRIANGLES,b.vertices,gpu.UNSIGNED_SHORT,0,b.count);stats.drawCalls++;stats.triangles+=b.vertices*b.count/3;
    }
  }
  let elapsed=0,frame=0;
  let eyeX=NaN,eyeY=NaN,eyeZ=NaN,targetX=NaN,targetY=NaN,targetZ=NaN;
  let playerX=NaN,playerZ=NaN,bossX=NaN,bossZ=NaN,lastWeather=NaN,hadBell=false;
  // Keep at most one unseen parry contact on the software tier.
  let feedbackRun=-1,seenParries=0,contactX=NaN,contactZ=0;
  function clearTransientFeedback(st:GameState){
    feedbackRun=st.run;seenParries=st.trace.parries;contactX=NaN;
  }
  function render(st:GameState,dt:number,forceShadow=false){
    const delta=Math.min(.1,Math.max(0,dt));
    elapsed+=delta;
    if(forceShadow)shadowRequested=true;
    // Poll only the oldest final-composite marker. Driver command order makes
    // later markers ineligible for reuse while the oldest is still pending.
    if(software){
      while(stats.pendingQueries && gpu.getQueryParameter(queries[queryHead]!,gpu.QUERY_RESULT_AVAILABLE)){
        queryHead=(queryHead+1)%2;
        stats.pendingQueries--;
      }
      if(st.run!==feedbackRun || st.phase!=='combat')clearTransientFeedback(st);
      if(st.trace.parries!==seenParries){
        seenParries=st.trace.parries;
        if(stats.pendingQueries===2){
          contactX=st.player.x*.55+st.boss.x*.45;
          contactZ=st.player.z*.55+st.boss.z*.45;
        }else contactX=NaN; // A newly visible parry supersedes an older unseen one.
      }
      if(stats.pendingQueries===2){
        drawActors(st,delta,false);
        stats.deferredFrames++;
        return false;
      }
    }
    if(sizeDirty)applySize();
    phaseFlashAge=st.phase==='victory'?phaseFlashAge+delta:0;
    frame++;streamIndex=frame%3;
    updateBell(bellRecoil(st));
    const aspect=canvas.width/canvas.height,title=st.phase==='title',mobile=aspect<.95;
    const mx=(st.boss.x+st.player.x)*.5,mz=(st.boss.z+st.player.z)*.5;
    const orbit=title?Math.sin(elapsed*.10)*.62:0;
    const wide=mobile?Math.max(1,.84/aspect):1;
    const offset=title&&!mobile?-2.75:0;
    const shake=st.shake*.043*Math.sin(elapsed*103);
    const ex=mx+(title?4.65:3.85)*wide+orbit+shake,ey=(title?2.55:2.60)*wide,ez=mz+(title?8.8:6.65)*wide;
    const tx=mx+offset,ty=title?2.65:1.53,tz=mz-.95;
    if(ex!==eyeX||ey!==eyeY||ez!==eyeZ||tx!==targetX||ty!==targetY||tz!==targetZ){
      cameraDirty=true;eyeX=ex;eyeY=ey;eyeZ=ez;targetX=tx;targetY=ty;targetZ=tz;
    }
    for(let i=0;i<batches.length;i++){const b=batches[i]!;b.count=b.fixed;}
    drawActors(st,delta);
    const retained=software&&!Number.isNaN(contactX);
    const spark=retained?Math.max(.8,st.flash):st.flash;
    if(spark>.01){
      const x=retained?contactX:st.player.x*.55+st.boss.x*.45;
      const z=retained?contactZ:st.player.z*.55+st.boss.z*.45;
      const radius=(1-spark)*2+.1;
      for(let i=0;i<38;i++){
        const theta=i*2.4;
        place(S.Drop,x+Math.sin(theta)*radius,1.68+Math.sin(i*4.353)*radius,z+Math.cos(theta)*radius,.012,.19*spark+.02,.012,0xffba65,3,theta,0,i*2);
      }
    }
    for(let i=0;i<batches.length;i++){const b=batches[i]!;if(b.count<=b.fixed)continue;gpu.bindBuffer(gpu.ARRAY_BUFFER,b.streams[streamIndex]!);gpu.bufferSubData(gpu.ARRAY_BUFFER,b.fixed*64,b.data,b.fixed*16,(b.count-b.fixed)*16);}
    stats.drawCalls=0;stats.triangles=0;
    gpu.enable(gpu.DEPTH_TEST);
    if(shadowRequested||frame%shadowPeriod===1){
      shadowRequested=false;
      gpu.bindFramebuffer(gpu.FRAMEBUFFER,fb);gpu.viewport(0,0,shadowSize,shadowSize);gpu.clear(gpu.DEPTH_BUFFER_BIT);
      gpu.useProgram(depth);draw(true);
    }
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,image.buffer);gpu.viewport(0,0,canvas.width,canvas.height);
    gpu.clear(gpu.DEPTH_BUFFER_BIT);gpu.disable(gpu.DEPTH_TEST);gpu.useProgram(sky);
    gpu.bindVertexArray(null);gpu.drawArrays(gpu.TRIANGLES,0,3);stats.drawCalls++;
    gpu.enable(gpu.DEPTH_TEST);gpu.useProgram(scene);
    if(cameraDirty){
      view(camera,ex,ey,ez,tx,ty,tz,aspect);
      gpu.uniformMatrix4fv(vp,false,camera);gpu.uniform3f(eye,ex,ey,ez);cameraDirty=false;
    }
    if(st.doctrine.weather!==lastWeather){lastWeather=st.doctrine.weather;gpu.uniform1f(weather,lastWeather);}
    if(st.player.x!==playerX||st.player.z!==playerZ||st.boss.x!==bossX||st.boss.z!==bossZ){
      playerX=st.player.x;playerZ=st.player.z;bossX=st.boss.x;bossZ=st.boss.z;
      gpu.uniform4f(fighters,playerX,playerZ,bossX,bossZ);
    }
    gpu.uniform1f(clock,elapsed);
    const pulse=(st as ArenaState).arenaPulse, warning=pulse?.phase==="warning";
    if(st.phase==="combat" && pulse && pulse.phase!=="quiet"){
      gpu.uniform4f(bell,pulse.x,pulse.z,warning?.55+(1.15-pulse.time)*1.6:pulse.radius,
        warning?.58+.35*Math.sin(elapsed*20):1);hadBell=true;
    }else if(hadBell){gpu.uniform4f(bell,0,0,0,0);hadBell=false;}
    draw(false);
    gpu.disable(gpu.DEPTH_TEST);gpu.bindVertexArray(null);
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,bloom.buffer);gpu.viewport(0,0,bloom.width,bloom.height);
    gpu.useProgram(glowProgram);gpu.drawArrays(gpu.TRIANGLES,0,3);
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,null);gpu.viewport(0,0,canvas.width,canvas.height);gpu.useProgram(composite);
    gpu.uniform1f(strikeLoc,st.phase==='victory'?Math.max(0,1-phaseFlashAge*6):Math.pow(spark,5));
    if(software)gpu.beginQuery(gpu.ANY_SAMPLES_PASSED_CONSERVATIVE,queries[(queryHead+stats.pendingQueries)%2]!);
    gpu.drawArrays(gpu.TRIANGLES,0,3);
    if(software){gpu.endQuery(gpu.ANY_SAMPLES_PASSED_CONSERVATIVE);stats.pendingQueries++;}
    if(retained)contactX=NaN;
    stats.drawCalls+=2;stats.triangles+=3;
    if(frame===1 || frame%180===0)if(gpu.getError()!==gpu.NO_ERROR)stats.errorCount++;
    return true;
  }
  const api={stats,render,resize,clearTransientFeedback,dispose(){
    for(const query of queries)gpu.deleteQuery(query);
    stats.pendingQueries=0;
    for(const b of batches){
      for(const stream of b.streams)gpu.deleteBuffer(stream);
      for(const vao of b.vaos)gpu.deleteVertexArray(vao);
      gpu.deleteBuffer(b.mesh);gpu.deleteBuffer(b.index);
    }
    for(const rt of [image,bloom]){gpu.deleteFramebuffer(rt.buffer);gpu.deleteTexture(rt.tex);gpu.deleteRenderbuffer(rt.z);}
    gpu.deleteProgram(glowProgram);gpu.deleteProgram(composite);gpu.deleteTexture(shadow);gpu.deleteFramebuffer(fb);gpu.deleteProgram(scene);gpu.deleteProgram(depth);gpu.deleteProgram(sky);
  }};
  return api satisfies Renderer;
}
