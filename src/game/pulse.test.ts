import {expect,test} from 'bun:test';
import {createGame} from './index';
import type {GameEvent,GameInput} from '../types';
import {newPulse,stepPulse,type ArenaState} from './pulse';
const dt=1/60;
function fixture(strength:number){
  const game=createGame();game.start();game.applyDoctrine({...game.state.doctrine,hazard:strength});
  const events:GameEvent[]=[];game.setEventHandler(e=>events.push(e));
  return {game,state:game.state,events};
}
test('one bell warning produces one contact even while the wave overlaps several ticks',()=>{
  const {state,events}=fixture(1),pulse=newPulse();
  for(let i=0;i<620;i++)stepPulse(state,pulse,dt,false,e=>events.push(e));
  expect(events).toEqual(['bell','hit']);expect(state.trace.hitsTaken).toBe(1);expect(state.player.hp).toBe(88);
});
test('a real dodge action absorbs the bell crossing without a delayed damage hit',()=>{
  const {game,state,events}=fixture(1),pulse=(state as ArenaState).arenaPulse!;
  pulse.phase='wave';pulse.time=1.2;pulse.radius=Math.hypot(state.player.x-pulse.x,state.player.z-pulse.z)-.24;
  const input:GameInput={moveX:1,moveZ:0,dodge:true,block:false,attack:false,parry:false,deathblow:false};
  game.step(dt,input);expect(state.player.invulnerable).toBeCloseTo(.25-dt,10);expect(pulse.resolved).toBe(true);
  for(let i=0;i<20;i++)game.step(dt,input);
  expect(state.player.invulnerable).toBe(0);expect(state.player.hp).toBe(100);expect(events).toEqual(['dodge']);
});
test('zero hazard remains quiet across multiple bell cycles',()=>{
  const {state,events}=fixture(0),pulse=newPulse();
  for(let i=0;i<1800;i++)stepPulse(state,pulse,dt,false,e=>events.push(e));
  expect(events).toEqual([]);expect(pulse.phase).toBe('quiet');expect(state.player.hp).toBe(100);
});
test('the 4.800s tactic decision preserves the gate warning and still queues the next counter',()=>{
  const {game,state}=fixture(.24),pulse=(state as ArenaState).arenaPulse!;
  const input:GameInput={moveX:0,moveZ:0,dodge:false,block:false,attack:false,parry:false,deathblow:false};
  while(pulse.phase!=='warning' && state.time<5)game.step(dt,input);
  expect(state.time).toBeCloseTo(271/60,9);
  for(let tick=271;tick<288;tick++)game.step(dt,input);
  expect(state.time).toBeCloseTo(4.8,9);expect(state.boss.action).toBe('windup');
  const remaining=state.boss.windup;
  game.applyTactic({kind:'wait',callout:'Hear the still bell',source:'heuristic',latencyMs:0});
  expect(state.callout).toBe('The gate bell tolls');expect(state.calloutTime).toBeCloseTo(52/60,9);
  game.applyTactic({kind:'break-guard',callout:'Even stone must yield',source:'heuristic',latencyMs:0});
  expect(state.boss.windup).toBe(remaining);expect(state.callout).toBe('The gate bell tolls');
  while(state.boss.attackType!=='break-guard' && state.phase==='combat' && state.time<8)game.step(dt,input);
  expect(state.boss.attackType).toBe('break-guard');
});
