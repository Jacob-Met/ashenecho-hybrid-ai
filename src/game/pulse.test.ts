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
