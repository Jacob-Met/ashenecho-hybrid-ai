import {expect,test} from 'bun:test';
import {createGame} from './game';
import {localDoctrine} from './ai/doctrine';
import {prepareNextDuel} from './next-duel';
import type {Doctrine} from './types';

test('quick retry gets an immediate doctrine and an older response cannot replace a newer earned encounter',async()=>{
  const game=createGame();game.start();game.state.phase='dead';
  const first=structuredClone(game.state.trace);
  let resolveOld!:(value:Doctrine)=>void;
  const old=new Promise<Doctrine>(resolve=>{resolveOld=resolve;});
  const firstCompletion=prepareNextDuel(game,first,()=>old);
  expect(game.state.doctrine.id).toBe(localDoctrine(first).id);
  game.retry();
  expect(game.state.run).toBe(2);
  expect(game.state.doctrine.id).toBe(localDoctrine(first).id);
  game.state.phase='victory';game.state.trace.outcome='victory';
  const second=structuredClone(game.state.trace);
  const fresh:Doctrine={...localDoctrine(second),id:'cloud-3',name:'The third bell',source:'cloud'};
  await prepareNextDuel(game,second,async()=>fresh);
  resolveOld({...localDoctrine(first),id:'cloud-2',name:'The old bell',source:'cloud'});
  await firstCompletion;
  expect(game.state.doctrine.id).toBe('cloud-3');
  game.retry();
  expect(game.state.run).toBe(3);
  expect(game.state.doctrine.id).toBe('cloud-3');
});

test('a late cloud result cannot alter live combat, and rejection preserves the immediate fallback',async()=>{
  const game=createGame();game.start();game.state.phase='dead';
  const trace=structuredClone(game.state.trace);
  let resolve!:(value:Doctrine)=>void;
  const pending=prepareNextDuel(game,trace,()=>new Promise<Doctrine>(done=>{resolve=done;}));
  game.retry();
  resolve({...localDoctrine(trace),id:'cloud-2',weather:1,source:'cloud'});
  await pending;
  expect(game.state).toMatchObject({phase:'combat'});
  expect(game.state.doctrine.id).toBe(localDoctrine(trace).id);
  game.state.phase='dead';
  const next=structuredClone(game.state.trace);
  await expect(prepareNextDuel(game,next,async()=>{throw new Error('Unavailable');})).rejects.toThrow('Unavailable');
  expect(game.state.doctrine.id).toBe(localDoctrine(next).id);
});


test('a restored ended duel rejects the director result from its earlier lifecycle',async()=>{
  const game=createGame();game.start();game.state.phase='dead';
  const trace=structuredClone(game.state.trace);let epoch=0;
  const started=epoch;let resolve!:(value:Doctrine)=>void;
  const pending=prepareNextDuel(game,trace,()=>new Promise<Doctrine>(done=>{resolve=done;}),()=>epoch===started);
  epoch++; // Page parked and later restored without changing run or outcome.
  resolve({...localDoctrine(trace),id:'cloud-stale',weather:1,source:'cloud'});
  await pending;
  expect(game.state.run).toBe(1);
  expect(game.state.phase).toBe('dead');
  expect(game.state.doctrine.id).toBe(localDoctrine(trace).id);
});
