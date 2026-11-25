import {expect} from 'bun:test';
import {createGame} from '../../game';
import {createRenderer} from '../index';

export function recordRenderer(rendererName:string,size:number,captureSparks=false,onUpload?:(buffer:object,data:Float32Array,start:number,count:number)=>void){
  const frames:number[]=[],depthDraws:number[]=[],queryOrder:number[]=[],deleted:number[]=[],clocks:number[]=[];
  const ready=new Set<number>(),polls:number[]=[];
  const textures:number[][]=[],depthSizes:number[][]=[],aspects:number[]=[],cameraFrames:number[]=[];
  let frame=0,shadow=false,created=0,openQuery=0,composites=0,uploads=0;
  let boundBuffer:object={};
  const noop=()=>{},resource=()=>({});
  const sparks:number[][]=[];
  const constants=new Map<string,number>();
  const commands:Record<string,unknown>={
    getShaderParameter:()=>true,getProgramParameter:()=>true,getParameter:()=>rendererName,getExtension:()=>null,
    getError:()=>0,NO_ERROR:0,checkFramebufferStatus:()=>context.FRAMEBUFFER_COMPLETE,
    getUniformLocation:(_p:unknown,key:string)=>key,
    uniform1f:(key:string,n:number)=>{if(key==='clock')clocks.push(n);else if(key==='aspect')aspects.push(n);},
    uniformMatrix4fv:(key:string)=>{if(key==='vp')cameraFrames.push(frame);},
    texImage2D:(_target:number,_level:number,_format:number,w:number,h:number)=>textures.push([w,h]),
    renderbufferStorage:(_target:number,_format:number,w:number,h:number)=>depthSizes.push([w,h]),
    createQuery:()=>++created,
    deleteQuery:(id:number)=>deleted.push(id),
    getQueryParameter:(id:number,key:number)=>{
      expect(key).toBe(context.QUERY_RESULT_AVAILABLE);polls.push(id);return ready.has(id);
    },
    beginQuery:(target:number,id:number)=>{
      expect(target).toBe(context.ANY_SAMPLES_PASSED_CONSERVATIVE);
      expect(openQuery).toBe(0);ready.delete(id);openQuery=id;queryOrder.push(id);
    },
    endQuery:(target:number)=>{
      expect(target).toBe(context.ANY_SAMPLES_PASSED_CONSERVATIVE);expect(openQuery).toBeGreaterThan(0);openQuery=0;
    },
    drawArrays:()=>{if(openQuery)composites++;},
    bindBuffer:(target:number,buffer:object)=>{if(target===context.ARRAY_BUFFER)boundBuffer=buffer;},
    bufferSubData:(_target:number,_bytes:number,data:Float32Array,start:number,count:number)=>{
      uploads++;onUpload?.(boundBuffer,data,start,count);
      if(!captureSparks)return;
      for(let i=start;i<start+count;i+=16){
        if(data[i+15]===3 && data[i+12]===1 && data[i+13]===Math.fround(0xba/255) && data[i+14]===Math.fround(0x65/255))
          sparks.push([data[i+3]!,data[i+7]!,data[i+11]!]);
      }
    },
    viewport:(_x:number,_y:number,w:number,h:number)=>{
      shadow=w===size&&h===size;if(shadow)frames.push(frame);
    },
    drawElementsInstanced:()=>{if(shadow)depthDraws.push(frame);},
  };
  const context:WebGL2RenderingContext=new Proxy(commands,{get(target,key:string){
    if(key in target)return target[key];
    if(key.startsWith('create'))return resource;
    if(key.toUpperCase()===key){
      if(!constants.has(key))constants.set(key,constants.size+1);
      return constants.get(key);
    }
    return noop;
  }}) as unknown as WebGL2RenderingContext;
  const canvas={clientWidth:704,clientHeight:396,width:0,height:0,getContext:()=>context};
  const renderer=createRenderer(canvas as unknown as HTMLCanvasElement),game=createGame();
  return {game,sparks,frames,depthDraws,queryOrder,deleted,polls,ready,clocks,renderer,canvas,textures,depthSizes,aspects,cameraFrames,
    get created(){return created;},get composites(){return composites;},get uploads(){return uploads;},
    step(force=false,dt=1/60){frame++;sparks.length=0;return renderer.render(game.state,dt,force);}};
}
export function desktop(testBody:()=>void){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio');
  Object.defineProperty(globalThis,'devicePixelRatio',{configurable:true,value:1});
  try{testBody();}finally{
    if(descriptor)Object.defineProperty(globalThis,'devicePixelRatio',descriptor);
    else Reflect.deleteProperty(globalThis,'devicePixelRatio');
  }
}
