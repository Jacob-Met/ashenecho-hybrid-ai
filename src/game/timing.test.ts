import {expect,test} from 'bun:test';
import {createGame} from './index';
import type {GameInput} from '../types';

const dt=1/60;
function input():GameInput{return {moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};}
function strike(seconds:number,action:'parry'|'dodge',posture=0){
  const game=createGame();game.start();
  const {boss}=game.state;boss.action='windup';boss.windup=seconds;boss.posture=posture;
  const held=input();held[action]=true;
  for(let tick=0;tick<Math.ceil(seconds/dt-1e-9);tick++)game.step(dt,held);
  return game;
}
test('a parry protects through impact at 150ms, expiring before the next fixed tick',()=>{
  expect(strike(.15,'parry').state.trace.parries).toBe(1);
  expect(strike(.1501,'parry').state.trace.hitsTaken).toBe(1);
  expect(strike(10/60,'parry').state.trace.hitsTaken).toBe(1);
});
test('dodge protection covers 250ms, including fractional impact timestamps',()=>{
  expect(strike(.25,'dodge').state.trace.hitsTaken).toBe(0);
  expect(strike(.2501,'dodge').state.trace.hitsTaken).toBe(1);
  expect(strike(16/60,'dodge').state.trace.hitsTaken).toBe(1);
});
test('60ms of hitstop leaves the unused portion of the fourth 60Hz tick playable',()=>{
  const game=strike(dt,'parry'),held=input();
  expect(game.state.hitstop).toBeCloseTo(.06,10);
  for(let i=0;i<3;i++)game.step(dt,held);
  expect(game.state.boss.actionTime).toBe(0);expect(game.state.hitstop).toBeCloseTo(.01,10);
  game.step(dt,held);
  expect(game.state.hitstop).toBe(0);expect(game.state.boss.actionTime).toBeCloseTo(4*dt-.06,10);
});
test('an impact inside a tick starts hitstop at that instant',()=>{
  const game=strike(.006,'parry');
  expect(game.state.hitstop).toBeCloseTo(.06-(dt-.006),10);
});
test('deathblow pressed during the posture-break freeze fires on the first playable slice',()=>{
  const game=strike(dt,'parry',84),edge=input();edge.deathblow=true;
  expect(game.state.boss.action).toBe('stagger');game.step(dt,edge);
  expect(edge.deathblow).toBe(false);expect(game.state.phase).toBe('combat');
  for(let i=0;i<3;i++)game.step(dt,input());
  expect(game.state.phase).toBe('victory');expect(game.state.kills).toBe(1);
});
test('a new tactic during posture-break hitstop preserves the actionable deathblow cue',()=>{
  const game=strike(dt,'parry',84),state=game.state;
  game.applyTactic({kind:'feint',callout:'Strike the empty air',source:'heuristic',latencyMs:1});
  game.step(dt,input());expect(state.hitstop).toBeGreaterThan(0);
  expect(state.callout).toBe('Deathblow');expect(state.calloutTime).toBe(state.boss.stagger);
  const edge=input();edge.deathblow=true;
  for(let i=0;i<3;i++)game.step(dt,edge);
  expect(state.phase).toBe('victory');
});
