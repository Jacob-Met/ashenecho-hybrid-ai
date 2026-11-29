import { describe, expect, test } from 'bun:test';
import { createGame } from '../src/game';
import { localDoctrine, parseDoctrine, snapshotTrace } from '../src/ai/doctrine';
import type { GameInput } from '../src/types';

function controls(): GameInput {
  return {moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
}
const step=1/60;

describe('temple duel',()=>{
  test('a missed defense ends a run; retry clears trace and restores vitality',()=>{
    const g=createGame(), input=controls();
    expect(g.state.phase).toBe('title');g.start();
    for(let i=0;i<3600&&g.state.phase==='combat';i++)g.step(step,input);
    expect(g.state.phase).toBe('dead');
    const trace=snapshotTrace(g.state.trace);
    expect(trace.hitsTaken).toBeGreaterThan(0);
    const doctrine=localDoctrine(trace);g.applyDoctrine(doctrine);g.retry();
    expect(g.state.phase).toBe('combat');expect(g.state.run).toBe(2);
    expect(g.state.player.hp).toBe(g.state.player.maxHp);expect(g.state.trace.hitsTaken).toBe(0);
    expect(g.state.doctrine.id).toBe(doctrine.id);
    expect(trace.hitsTaken).toBeGreaterThan(0);
  });
  test('timed deflections fill posture and allow an input-driven deathblow',()=>{
    const g=createGame(), input=controls();
    g.start();
    for(let i=0;i<3600&&g.state.phase==='combat';i++){
      input.parry=g.state.boss.action==='windup' && g.state.boss.windup<.11 && g.state.player.action==='idle';
      input.deathblow=g.state.boss.action==='stagger';
      g.step(step,input);
    }
    expect(g.state.phase).toBe('victory');
    expect(g.state.trace.parries).toBeGreaterThan(0);
    expect(g.state.trace.parryHistogram.reduce((n,x)=>n+x,0)).toBe(g.state.trace.parries);
    expect(g.state.trace.hitsTaken).toBe(0);expect(g.state.boss.hp).toBe(0);
  });
  test('an early deflection leaves the player exposed',()=>{
    const g=createGame(), input=controls();g.start();
    for(let i=0;i<240&&g.state.boss.action!=='windup';i++)g.step(step,input);
    input.parry=true;g.step(step,input);
    expect(input.parry).toBe(false);
    for(let i=0;i<120&&!g.state.trace.hitsTaken;i++)g.step(step,input);
    expect(g.state.trace.parries).toBe(0);expect(g.state.trace.hitsTaken).toBe(1);
  });
  test('director validates names, clamps extreme values, snapshots histograms',()=>{
    const g=createGame();g.start();
    const doctrine=localDoctrine(g.state.trace);
    const parsed=parseDoctrine(JSON.stringify({...doctrine,aggression:400,weather:-100}),3,'cloud');
    expect(parsed.source).toBe('cloud');expect(parsed.aggression).toBeLessThanOrEqual(1);expect(parsed.weather).toBe(0);
    expect(()=>parseDoctrine(JSON.stringify({...doctrine,name:'<invalid>'}),3,'cloud')).toThrow();
    const trace=snapshotTrace(g.state.trace);trace.parryHistogram[0]=8;
    expect(g.state.trace.parryHistogram[0]).toBe(0);
  });
});

test('dodge is an edge trigger and a held guard persists across fixed ticks',()=>{
  const g=createGame(), input=controls();
  g.start();
  input.dodge=true;input.moveX=-1;
  g.step(step,input);
  expect(input.dodge).toBe(false);
  expect(g.state.player.invulnerable).toBeCloseTo(.25-step);
  expect(g.state.trace.dodgeLeft).toBe(1);
  input.moveX=0;input.block=true;
  for(let i=0;i<480&&g.state.trace.blocks===0;i++)g.step(step,input);
  expect(input.block).toBe(true);
  expect(g.state.trace.dodges).toBe(1);
  expect(g.state.trace.blocks).toBe(1);
  expect(g.state.trace.parries).toBe(0);
  expect(g.state.player.hp).toBe(g.state.player.maxHp);
});
