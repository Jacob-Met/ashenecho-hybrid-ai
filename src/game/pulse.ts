import type {EventHandler,GameState} from '../types';

export interface ArenaPulse {
  phase: 'quiet'|'warning'|'wave';
  time: number;
  radius: number;
  x: number;
  z: number;
  resolved: boolean;
}
export interface ArenaState extends GameState {arenaPulse?:ArenaPulse; feinting?:boolean}
export function newPulse():ArenaPulse {
  return {phase:'quiet',time:4.5,radius:0,x:0,z:-6.45,resolved:false};
}
export function stepPulse(s:GameState,p:ArenaPulse,dt:number,block:boolean,emit:EventHandler) {
  const strength=Math.max(0,Math.min(1,s.doctrine.hazard||0));
  if(!strength || s.boss.action==='stagger') {p.phase='quiet';p.time=4.5;return;}
  p.time-=dt;
  if(p.phase==='quiet') {
    if(p.time>0)return;
    p.phase='warning';p.time=1.15;p.radius=.55;p.resolved=false;
    s.callout='The gate bell tolls';s.calloutTime=p.time;
    emit('bell',p.x,p.z,1);
  }else if(p.phase==='warning') {
    if(p.time>0)return;
    p.phase='wave';p.time=3;p.radius=0;
  }else{
    const distance=Math.hypot(s.player.x-p.x,s.player.z-p.z);
    const last=p.radius;
    p.radius+=dt*(5.6+strength*.9);
    if(!p.resolved && distance>=last-.19 && distance<=p.radius+.19) {
      p.resolved=true;
      if(s.player.invulnerable<=0) {
        if(block) {s.player.posture=Math.min(100,s.player.posture+10);emit('block',s.player.x,s.player.z,.4);}
        else {
          s.player.hp=Math.max(0,s.player.hp-(6+Math.round(strength*6)));
          s.trace.hitsTaken++;s.shake=.42;emit('hit',s.player.x,s.player.z,.52);
          if(s.player.hp===0){s.phase='dead';s.trace.outcome='death';emit('death',s.player.x,s.player.z,1);}
        }
      }
    }
    if(p.time<=0){p.phase='quiet';p.time=10-4*strength;p.radius=0;}
  }
}
