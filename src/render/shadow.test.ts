import {expect,test} from 'bun:test';
import {createGame} from '../game';
import {createRenderer} from './index';

// Record the real renderer's shadow pass submissions without a browser or GPU.
function recordShadowFrames(rendererName:string,size:number,period:number,force:boolean) {
  const frames:number[]=[],depthDraws:number[]=[];
  let frame=0,shadow=false;
  const noop=()=>{},resource=()=>({});
  const constants=new Map<string,number>();
  const commands:Record<string,unknown>={
    getShaderParameter:()=>true,
    getProgramParameter:()=>true,
    getParameter:()=>rendererName,
    getExtension:()=>null,
    getError:()=>0,
    NO_ERROR:0,
    checkFramebufferStatus:()=>context.FRAMEBUFFER_COMPLETE,
    viewport:(_x:number,_y:number,w:number,h:number)=>{
      shadow=w===size&&h===size;
      if(shadow)frames.push(frame);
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
  const canvas={clientWidth:704,clientHeight:396,getContext:()=>context} as unknown as HTMLCanvasElement;
  const renderer=createRenderer(canvas),game=createGame();
  try{
    for(frame=1;frame<=period*2+1;frame++){
      // Frame 2 is off cadence. Frame period+1 already refreshes naturally.
      if(force&&(frame===2||frame===period+1))renderer.render(game.state,0,true);
      else renderer.render(game.state,1/60);
    }
  }finally{renderer.dispose();}
  return {frames,depthDraws};
}
test('forcing one shadow submission preserves the ordinary cadence on both renderer tiers',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'devicePixelRatio');
  Object.defineProperty(globalThis,'devicePixelRatio',{configurable:true,value:1});
  try{
    for(const [name,size,period] of [['SwiftShader',384,6],['recording GPU',768,3]] as const){
      const normal=recordShadowFrames(name,size,period,false);
      const forced=recordShadowFrames(name,size,period,true);
      expect(normal.frames).toEqual([1,period+1,2*period+1]);
      expect(forced.frames).toEqual([1,2,period+1,2*period+1]);
      const drawsPerPass=normal.depthDraws.filter(f=>f===1).length;
      expect(drawsPerPass).toBeGreaterThan(0);
      expect(forced.depthDraws.filter(f=>f===2)).toHaveLength(drawsPerPass);
      expect(forced.depthDraws.filter(f=>f!==2)).toEqual(normal.depthDraws);
    }
  }finally{
    if(descriptor)Object.defineProperty(globalThis,'devicePixelRatio',descriptor);
    else Reflect.deleteProperty(globalThis,'devicePixelRatio');
  }
});
