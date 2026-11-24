import type {GameState, Renderer} from '../types';
import type {ArenaState} from "../game/pulse";
import {Shape as S,geometry} from './mesh';
import {actors,courtyard,type Place} from './scene';
import {vert,frag,skyVert,skyFrag} from './shaders';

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
export function createRenderer(canvas:HTMLCanvasElement):Renderer {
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
  const vp=gl.getUniformLocation(scene,'vp'),light=gl.getUniformLocation(scene,'light'),eye=gl.getUniformLocation(scene,'eye'),clock=gl.getUniformLocation(scene,'clock');
  const bell=gl.getUniformLocation(scene,'bell');
  const depthVP=gl.getUniformLocation(depth,'vp'),skyAspect=gl.getUniformLocation(sky,'aspect');
  const camera=new Float32Array(16),lightMat=new Float32Array(16);
  view(lightMat,-17,25,-16,0,0,-4,1,true);
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  const renderer=String(debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER));
  const software=/swiftshader|llvmpipe/i.test(renderer);
  const stats={drawCalls:0,triangles:0,renderer,width:0,height:0,errorCount:0};
  function batch(shape:S){
    const geom=geometry(shape),vao=gpu.createVertexArray()!,mesh=gpu.createBuffer()!,instances=gpu.createBuffer()!;
    gpu.bindVertexArray(vao);gpu.bindBuffer(gpu.ARRAY_BUFFER,mesh);gpu.bufferData(gpu.ARRAY_BUFFER,geom,gpu.STATIC_DRAW);
    for(let i=0;i<2;i++){gpu.enableVertexAttribArray(i);gpu.vertexAttribPointer(i,3,gpu.FLOAT,false,24,i*12);}
    const data=new Float32Array(16*2048);
    gpu.bindBuffer(gpu.ARRAY_BUFFER,instances);gpu.bufferData(gpu.ARRAY_BUFFER,data.byteLength,gpu.DYNAMIC_DRAW);
    for(let i=0;i<4;i++){gpu.enableVertexAttribArray(i+2);gpu.vertexAttribPointer(i+2,4,gpu.FLOAT,false,64,i*16);gpu.vertexAttribDivisor(i+2,1);}
    return {vao,mesh,instances,data,count:0,fixed:0,vertices:geom.length/6};
  }
  const batches=Array.from({length:S.Count},(_,i)=>batch(i));
  const place:Place=(s,x,y,z,w,h,d,color,m=0,yaw=0,lean=0,pitch=0)=>{
    const mesh=batches[s]!,a=mesh.data,i=mesh.count++*16;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cl=Math.cos(lean),sl=Math.sin(lean),cp=Math.cos(pitch),sp=Math.sin(pitch);
    a[i]=cy*cl*w;a[i+1]=sl*w;a[i+2]=-sy*cl*w;a[i+3]=x;
    a[i+4]=(-cy*sl*cp+sy*sp)*h;a[i+5]=cl*cp*h;a[i+6]=(sy*sl*cp+cy*sp)*h;a[i+7]=y;
    a[i+8]=(cy*sl*sp+sy*cp)*d;a[i+9]=-cl*sp*d;a[i+10]=(-sy*sl*sp+cy*cp)*d;a[i+11]=z;
    a[i+12]=(color>>>16)/255;a[i+13]=(color>>8&255)/255;a[i+14]=(color&255)/255;a[i+15]=m;
  };
  courtyard(place);
  for(const b of batches){b.fixed=b.count;gl.bindBuffer(gl.ARRAY_BUFFER,b.instances);if(b.count)gl.bufferSubData(gl.ARRAY_BUFFER,0,b.data,0,b.count*16);}
  const drawActors=actors(place);
  const shadow=gl.createTexture()!,fb=gl.createFramebuffer()!;
  gl.bindTexture(gl.TEXTURE_2D,shadow);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,768,768,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('Shadow framebuffer incomplete');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  function resize(){
    const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
    const ratio=Math.min(devicePixelRatio||1,1.65,(software?1050:1920)/Math.max(w,h));
    canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
    stats.width=canvas.width;stats.height=canvas.height;
  }
  resize();
  function draw(isDepth:boolean){
    for(let i=0;i<batches.length;i++){const b=batches[i]!;
      if(!b.count||isDepth&&(i===S.Drop||i===S.Peak))continue;
      gpu.bindVertexArray(b.vao);gpu.drawArraysInstanced(gpu.TRIANGLES,0,b.vertices,b.count);stats.drawCalls++;stats.triangles+=b.vertices*b.count/3;
    }
  }
  let elapsed=0,frame=0;
  function render(st:GameState,dt:number){
    elapsed+=Math.min(.1,dt);frame++;
    const aspect=canvas.width/canvas.height,title=st.phase==='title',mobile=aspect<.95;
    const mx=(st.boss.x+st.player.x)*.5,mz=(st.boss.z+st.player.z)*.5;
    const orbit=title?Math.sin(elapsed*.10)*.62:0;
    const wide=mobile?Math.max(1,.84/aspect):1;
    const offset=title&&!mobile?-2.75:0;
    const shake=st.shake*.043*Math.sin(elapsed*103);
    const ex=mx+offset+3.5*wide+orbit+shake,ey=(title?3.22:2.72)*wide,ez=mz+(title?7.65:6.0)*wide;
    view(camera,ex,ey,ez,mx+offset, title?2.43:1.53,mz-.95,aspect);
    for(const b of batches)b.count=b.fixed;
    drawActors(st);
    for(let i=0;i<90+st.doctrine.weather*34;i++){
      const x=((i*.618033+elapsed*.014)%1)*22-11,z=((i*.38113)%1)*24-17;
      const y=(1-((i*.43735+elapsed*.86)%1))*11;
      place(S.Drop,x,y,z,.009,.13,.009,0xadb9b8,0,0,-.19);
    }
    for(let i=0;i<22;i++)place(S.Drop,Math.sin(i*4.32+elapsed*.21)*7,(i*.427+elapsed*.29)%3.7,Math.cos(i*7.16)*8,.018,.032,.015,0xff9b53,3);
    if(st.flash>.01)for(let i=0;i<38;i++){
      const r=(1-st.flash)*2+.1,theta=i*2.4,ex2=Math.sin(theta)*r,ez2=Math.cos(theta)*r;
      place(S.Drop,st.player.x*.55+st.boss.x*.45+ex2,1.68+Math.sin(i*4.353)*r,st.player.z*.55+st.boss.z*.45+ez2,.02,.12*st.flash+.02,.02,0xffba65,3,theta,0,i*2);
    }
    for(const b of batches)if(b.count>b.fixed){gpu.bindBuffer(gpu.ARRAY_BUFFER,b.instances);gpu.bufferSubData(gpu.ARRAY_BUFFER,b.fixed*64,b.data,b.fixed*16,(b.count-b.fixed)*16);}
    stats.drawCalls=0;stats.triangles=0;
    gpu.enable(gpu.DEPTH_TEST);
    if(frame%3===1 || st.flash>.8){
      gpu.bindFramebuffer(gpu.FRAMEBUFFER,fb);gpu.viewport(0,0,768,768);gpu.clear(gpu.DEPTH_BUFFER_BIT);
      gpu.useProgram(depth);gpu.uniformMatrix4fv(depthVP,false,lightMat);draw(true);
    }
    gpu.bindFramebuffer(gpu.FRAMEBUFFER,null);gpu.viewport(0,0,canvas.width,canvas.height);
    gpu.clear(gpu.DEPTH_BUFFER_BIT);gpu.disable(gpu.DEPTH_TEST);gpu.useProgram(sky);gpu.uniform1f(skyAspect,aspect);
    gpu.bindVertexArray(null);gpu.drawArrays(gpu.TRIANGLES,0,3);stats.drawCalls++;
    gpu.enable(gpu.DEPTH_TEST);gpu.useProgram(scene);gpu.uniformMatrix4fv(vp,false,camera);gpu.uniformMatrix4fv(light,false,lightMat);
    gpu.uniform3f(eye,ex,ey,ez);gpu.uniform1f(clock,elapsed);
    const pulse=(st as ArenaState).arenaPulse, warning=pulse?.phase==="warning";
    gpu.uniform4f(bell,pulse?.x??0,pulse?.z??0,warning?.55+(1.15-pulse.time)*1.6:pulse?.radius??0,
      st.phase==="combat" && pulse?.phase!=="quiet" && pulse?(warning?.58+.35*Math.sin(elapsed*20):1):0);
    gpu.bindTexture(gpu.TEXTURE_2D,shadow);draw(false);
    if(frame===1 || frame%180===0)if(gpu.getError()!==gpu.NO_ERROR)stats.errorCount++;
  }
  return {stats,render,resize,dispose(){
    for(const b of batches){gpu.deleteBuffer(b.instances);gpu.deleteBuffer(b.mesh);gpu.deleteVertexArray(b.vao);}
    gpu.deleteTexture(shadow);gpu.deleteFramebuffer(fb);gpu.deleteProgram(scene);gpu.deleteProgram(depth);gpu.deleteProgram(sky);
  }};
}
