import {expect,test} from 'bun:test';
import {createGame} from '../game';
import type {GameInput} from '../types';
import {localDoctrine,snapshotTrace} from './doctrine';

const step=1/60;

function duelAfterChains(chains:1|2) {
  const game=createGame(),state=game.state;
  const input:GameInput={moveX:0,moveZ:0,attack:false,block:false,dodge:false,parry:false,deathblow:false};
  game.start();
  for(let frame=0;frame<1800 && state.phase==='combat';frame++) {
    input.attack=state.trace.attacks<chains*3;
    game.step(step,input);
  }
  expect(state.phase).toBe('dead');
  const trace=snapshotTrace(state.trace),doctrine=localDoctrine(trace);
  expect([trace.attacks,trace.greedyChains,trace.outcome]).toEqual([chains*3,chains,'death']);
  game.applyDoctrine(doctrine);
  game.retry();
  const gaps:number[]=[];
  let recoveredAt:number|undefined;
  for(let frame=0;frame<900 && state.phase==='combat' && gaps.length<2;frame++) {
    const before=state.boss.action;
    game.step(step,input);
    if(before==='recover' && state.boss.action==='idle')recoveredAt=frame;
    if(before!=='windup' && state.boss.action==='windup' && recoveredAt!==undefined) {
      gaps.push((frame-recoveredAt)*step);
      recoveredAt=undefined;
    }
  }
  expect(gaps).toHaveLength(2);
  return {trace,doctrine,gaps};
}

test('repeated three-attack chains earn a short third windup on the next duel',()=>{
  const once=duelAfterChains(1),twice=duelAfterChains(2);
  expect([once.doctrine.name,twice.doctrine.name]).toEqual(['Third-Stroke Vigil','Third-Stroke Vigil']);
  expect([once.doctrine.source,twice.doctrine.source]).toEqual(['local','local']);
  expect([once.doctrine.comboLength,twice.doctrine.comboLength]).toEqual([2,3]);
  expect(twice.doctrine.lore).toContain('answers with three');
  expect(once.doctrine.lore).toBe('On the third stroke, the courtyard remembers your hand.');
  // Each interval starts when the preceding recovery ends, independent of attack type and windup.
  for(const gap of [once.gaps[0],twice.gaps[0],twice.gaps[1]]) {
    expect(gap).toBeGreaterThanOrEqual(.18);
    expect(gap).toBeLessThan(.18+step);
  }
  const betweenCombos=.65/once.doctrine.aggression;
  expect(once.gaps[1]).toBeGreaterThanOrEqual(betweenCombos);
  expect(once.gaps[1]).toBeLessThan(betweenCombos+step);

  // Repeated chains cannot displace a higher-priority doctrine or change its combo.
  for(const evidence of [{dodges:5},{blocks:5},{parries:3,parryAttempts:3,parryHistogram:[0,0,3,0,0]}]) {
    const base={...twice.trace,...evidence};
    expect(localDoctrine(base)).toEqual(localDoctrine({...base,greedyChains:1}));
  }
});
