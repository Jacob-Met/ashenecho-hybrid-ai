import type {ArenaState} from '../game/pulse';

export const BELL_PIVOT_Y=3.62;

export function bellRecoil(state:ArenaState){
  const pulse=state.arenaPulse;
  if(state.phase!=='combat'||pulse?.phase!=='warning')return 0;
  const remaining=Math.min(1,Math.max(0,pulse.time/1.15));
  const age=1.15*(1-remaining);
  return .34*remaining*remaining*Math.sin(age*9.4);
}

/** Rotate the original courtyard transform in world XY around the suspension point. */
export function swingBellPart(data:Float32Array,d:number,rest:Float32Array,s:number,cos:number,sin:number){
  for(let axis=0;axis<3;axis++){
    const k=axis*4,x=rest[s+k]!,y=rest[s+k+1]!;
    data[d+k]=x*cos-y*sin;data[d+k+1]=x*sin+y*cos;
  }
  const x=rest[s+3]!,y=rest[s+7]!-BELL_PIVOT_Y;
  data[d+3]=x*cos-y*sin;data[d+7]=BELL_PIVOT_Y+x*sin+y*cos;
}
