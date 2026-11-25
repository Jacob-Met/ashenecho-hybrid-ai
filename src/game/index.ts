import type { Boss, CombatTrace, Doctrine, EventHandler, Fighter, Game, GameInput, Tactic } from '../types';

import {newPulse,stepPulse,type ArenaState} from "./pulse";

const EPSILON=1e-9;
const ATTACK=1, PARRY=2, DODGE=4, DEATHBLOW=8;
const firstDoctrine: Doctrine = {
  id: 'first-bell', name: 'The First Bell', lore: 'Listen to the space between the bells.',
  aggression: 1, feintChance: 0, comboLength: 2, weather: .6, hazard: 0,
  weights: { slash: .5, thrust: .3, sweep: .2 }, source: 'local'
};
function fighter(z: number, hp: number): Fighter {
  return { x: 0, z, angle: z > 0 ? Math.PI : 0, hp, maxHp: hp, posture: 0, maxPosture: 100,
    action: 'idle', actionTime: 0, invulnerable: 0 };
}
function trace(run: number): CombatTrace {
  return { run, duration: 0, outcome: 'death', attacks: 0, parries: 0, parryAttempts: 0, dodges: 0,
    blocks: 0, hitsTaken: 0, damageDealt: 0, dodgeLeft: 0, dodgeRight: 0, greedyChains: 0,
    parryHistogram: [0,0,0,0,0] };
}
export function createGame(): Game {
  const player = fighter(1.3,100);
  const boss: Boss = { ...fighter(-1.1,140), windup: 0, attackType: 'slash', phase: 1, stagger: 0 };
  const arenaPulse=newPulse();
  const state: ArenaState = { arenaPulse, phase:'title', time:0, run:0, player, boss, trace:trace(0),
    doctrine:firstDoctrine, hitstop:0, shake:0, flash:0, callout:'', calloutTime:0, combo:0, kills:0 };
  let bufferedActions=0;
  let emit: EventHandler = () => {};
  let timer = 1, chain = 0, seed = 1, dodgeX = 0, dodgeZ = 0, tactic = '', hit = false, lastAttack = -1;
  function random() { seed = (Math.imul(seed,1664525) + 1013904223) >>> 0; return seed / 4294967296; }
  function start() {
    state.run++;
    bufferedActions=0;
    Object.assign(arenaPulse,newPulse());
    Object.assign(player, fighter(1.3,100));
    Object.assign(boss, fighter(-1.1,140), { windup:0, attackType:'slash', phase:1, stagger:0 });
    Object.assign(state.trace, trace(state.run));
    Object.assign(state,{phase:'combat', feinting:false, time:0, hitstop:0, shake:0, flash:0, callout:'', calloutTime:0, combo:0});
    timer=.8; chain=0; seed=state.run; tactic=''; lastAttack=-1; hit=false;
    emit('start',0,0,1);
  }
  function stagger() {
    boss.stagger=3.4; boss.action='stagger'; boss.actionTime=0; boss.windup=0; timer=0;
    state.callout='Deathblow'; state.calloutTime=3.4; emit('posture-break',boss.x,boss.z,1);
  }
  function impact(block: boolean) {
    if (Math.hypot(player.x-boss.x,player.z-boss.z)>3.7 || (player.invulnerable>EPSILON || (player.action==='dodge' && player.actionTime<=.25+EPSILON))) return;
    if (player.action==='parry' && player.actionTime <= .15 + EPSILON) {
      const tr=state.trace;
      tr.parries++; const bin=Math.min(4,Math.floor(player.actionTime/.03));
      tr.parryHistogram[bin]=(tr.parryHistogram[bin] ?? 0)+1;
      boss.posture=Math.min(100,boss.posture+28); player.posture=Math.max(0,player.posture-18);
      state.flash=1; state.shake=.85; state.hitstop=.06;
      emit('parry',player.x,player.z,1);
      if(boss.posture>=100) stagger();
      return;
    }
    if(block && player.posture<75 && boss.attackType!=='break-guard') {
      state.trace.blocks++; player.posture+=25; state.shake=.3; emit('block',player.x,player.z,.6); return;
    }
    player.hp=Math.max(0,player.hp-(boss.attackType==='sweep'?32:26));
    state.trace.hitsTaken++; state.shake=1; player.posture=0; player.action='hurt'; player.actionTime=0;
    emit('hit',player.x,player.z,1);
    if(!player.hp) { state.phase='dead'; state.trace.outcome='death'; emit('death',player.x,player.z,1); }
  }
  function step(dt:number, input:GameInput) {
    const edges=(input.attack?ATTACK:0)|(input.parry?PARRY:0)|(input.dodge?DODGE:0)|(input.deathblow?DEATHBLOW:0);
    input.attack=input.parry=input.dodge=input.deathblow=false;
    state.time+=dt; state.shake=Math.max(0,state.shake-dt*5); state.flash=Math.max(0,state.flash-dt*3);
    state.calloutTime=Math.max(0,state.calloutTime-dt);
    if(state.phase!=='combat')return;
    state.trace.duration+=dt;
    bufferedActions|=edges;
    let remaining=dt;
    // Resolve the strike at its precise simulation timestamp. A strike inside
    // this tick can freeze the remainder. Inputs received during the freeze
    // survive until the first unfrozen slice, including a fractional one.
    while(remaining>EPSILON && state.phase==='combat'){
      if(state.hitstop>0){
        const frozen=Math.min(state.hitstop,remaining);
        state.hitstop-=frozen;remaining-=frozen;
        continue;
      }
      const slice=boss.action==='windup' && boss.windup>EPSILON?Math.min(remaining,boss.windup):remaining;
      const actions=bufferedActions;bufferedActions=0;
      advance(slice,input,actions);
      remaining-=slice;
    }
    if(state.phase==='combat'){
      if(boss.action==='stagger')state.calloutTime=boss.stagger;
      else if(arenaPulse.phase==='warning')state.calloutTime=arenaPulse.time;
    }
  }
  function advance(dt:number,input:GameInput,actions:number){
    const block=input.block;
    let dx=boss.x-player.x, dz=boss.z-player.z, dist=Math.max(.001,Math.hypot(dx,dz));
    const nx=dx/dist,nz=dz/dist;
    player.angle=Math.atan2(dx,dz); boss.angle=Math.atan2(-dx,-dz);
    player.actionTime+=dt; boss.actionTime+=dt;
    player.invulnerable=Math.max(0,player.invulnerable-dt); player.posture=Math.max(0,player.posture-dt*4);
    if (boss.action==='stagger' && (actions&DEATHBLOW) && dist<=4.1) {
      state.phase='victory'; state.trace.outcome='victory'; state.trace.damageDealt+=boss.hp; boss.hp=0;
      player.action='deathblow'; player.actionTime=0; boss.action='fallen'; state.kills++; state.shake=1; state.flash=1;
      emit('deathblow',boss.x,boss.z,1); emit('victory',boss.x,boss.z,1); return;
    }
    if(player.action==='attack' && !hit && player.actionTime>=.12) {
      hit=true; if(dist<=3.6 && boss.action!=='stagger') {
        const dmg=Math.min(boss.hp, boss.action==='recover'?16:8);
        boss.hp-=dmg; state.trace.damageDealt+=dmg; boss.posture=Math.min(100,boss.posture+12);
        state.shake=.28; emit('boss-hit',boss.x,boss.z,.7); if(boss.posture>=100 || boss.hp<=0) stagger();
      }
    }
    if(player.actionTime>=(player.action==='attack'?.39:player.action==='dodge'?.38:player.action==='parry'?.28:.3)) player.action='idle';
    const free=player.action==='idle';
    const scale=Math.max(1,Math.hypot(input.moveX,input.moveZ));
    let mx=input.moveX/scale, mz=input.moveZ/scale;
    if(free && (actions&PARRY)) {player.action='parry';player.actionTime=dt;state.trace.parryAttempts++;}
    else if(free && (actions&DODGE)) {
      if(!mx && !mz) {mx=-nz; mz=nx;}
      dodgeX=mx; dodgeZ=mz; player.action='dodge'; player.actionTime=dt; player.invulnerable=Math.max(0,.25-dt);
      state.trace.dodges++;
      if(mx<0) state.trace.dodgeLeft++;
      else if(mx>0) state.trace.dodgeRight++;
      emit('dodge',player.x,player.z,.6);
    } else if(free && (actions&ATTACK)) {
      player.action='attack';player.actionTime=dt;hit=false;state.trace.attacks++;
      state.combo=state.time-lastAttack<.75 ? state.combo+1 : 1;lastAttack=state.time;
      if(state.combo%3===0) state.trace.greedyChains++;
      emit('attack',player.x,player.z,.7);
    }
    if(player.action==='dodge') {
      const travelTime=Math.max(0,Math.min(dt,.25-player.actionTime+dt));
      player.x+=dodgeX*travelTime*7;player.z+=dodgeZ*travelTime*7;
    }
    else if(free) { player.x+=mx*dt*3.6; player.z+=mz*dt*3.6;}
    player.x=Math.max(-6,Math.min(6,player.x)); player.z=Math.max(-4.8,Math.min(5,player.z));
    if(dist<1.15) {player.x-=nx*dt*3;player.z-=nz*dt*3;}
    stepPulse(state,arenaPulse,dt,block,emit);
    if(state.phase!=='combat')return;
    if(boss.action==='stagger') {
      boss.stagger-=dt; if(boss.stagger<=0) {boss.action='idle';boss.posture=45;boss.hp=Math.max(1,boss.hp);timer=.6;} return;
    }
    boss.phase=boss.hp<70?2:1;
    if(boss.action==='windup') {
      boss.windup=Math.max(0,boss.windup-dt);
      if(boss.windup<=EPSILON) { boss.action='active';boss.actionTime=0;impact(block); } return;
    }
    if(boss.action==='active') {if(boss.actionTime>=.14){boss.action='recover';boss.actionTime=0;}return;}
    if(boss.action==='recover') {if(boss.actionTime>=.54){boss.action='idle';boss.actionTime=0;
      timer=chain>0?.18:.65/Math.max(.5,state.doctrine.aggression); }return;}
    if(dist>2.3) {boss.x-=nx*dt*2.8;boss.z-=nz*dt*2.8;}
    timer-=dt;
    if(timer<=0 && dist<3.5) {
      const w=state.doctrine.weights, roll=random()*(w.slash+w.thrust+w.sweep);
      boss.attackType=tactic==='break-guard'?'break-guard':roll<w.slash?'slash':roll<w.slash+w.thrust?'thrust':'sweep';
      state.feinting=tactic==='feint' || random()<state.doctrine.feintChance;
      boss.windup=(boss.attackType==='thrust'?.56:boss.attackType==='sweep'?.95:.76)+(state.feinting?.32:0);
      if(tactic==='punish') boss.windup=Math.max(.45,boss.windup-.12);
      boss.action='windup'; boss.actionTime=0;tactic='';
      chain=chain>0?chain-1:Math.min(3,Math.max(0,state.doctrine.comboLength-1));
      emit('bell',boss.x,boss.z,.4);
    }
  }
  return {state,step,start,retry:start,applyDoctrine(d){state.doctrine=d;},
    applyTactic(t:Tactic){
      if(state.phase!=='combat')return;
      tactic=t.kind;
      if(arenaPulse.phase==='warning' || boss.action==='stagger')return;
      state.callout=t.callout;state.calloutTime=2;
    },
    setEventHandler(handler){emit=handler;}};
}
