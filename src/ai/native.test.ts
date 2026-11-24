import {expect,test} from 'bun:test';
import {createHybridAI} from './index';
import type {GameState,Tactic} from '../types';

function deferred<T>() {
  let resolve!:(value:T)=>void;
  const promise=new Promise<T>(r=>{resolve=r;});
  return {promise,resolve};
}

// Execute the actual JavaScript injected by the Swift bridge. Its WebKit message
// receiver is simulated here so the two acknowledgment orders are repeatable.
test('a parked native preparation releases immediately and a late acknowledgment cannot reset its replacement',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  const swift=await Bun.file(new URL('../../ios/Tactician.swift',import.meta.url)).text();
  const script=swift.match(/static let script = """([\s\S]*?)"""/)![1];
  type Message={action:string;owner?:string;lead?:boolean};
  const messages:Message[]=[], firstPrime=deferred<boolean>(), entered=deferred<boolean>(), nextReply=deferred<string>();
  let activeOwner:string|undefined, firstOwner:string|undefined, lateRelease:(()=>void)|undefined;
  const target={webkit:{messageHandlers:{ashenAI:{postMessage:async(message:Message)=>{
    messages.push(message);
    if(message.action==='availability')return true;
    if(message.action==='acquire'){activeOwner=message.owner;firstOwner??=activeOwner;return true;}
    if(message.action==='release'){
      const release=()=>{if(activeOwner===message.owner)activeOwner=undefined;};
      if(message.owner===firstOwner)lateRelease=release;else release();
      return true;
    }
    if(!activeOwner||message.owner!==activeOwner)throw Error('Native session replaced');
    if(message.action==='prime'&&message.owner===firstOwner){entered.resolve(true);return firstPrime.promise;}
    return message.action==='tactic'?nextReply.promise:true;
  }}}}};
  new Function('window',script)(target);
  Object.defineProperty(globalThis,'window',{configurable:true,value:target});
  const seen:Tactic[]=[],ai=createHybridAI(t=>seen.push(t));
  try {
    const old=ai.prepare();await entered.promise;ai.setSuspended(true);
    expect(messages.at(-1)).toEqual({action:'release',owner:firstOwner});
    ai.setSuspended(false);await ai.prepare();const newer=activeOwner;
    expect(newer).toMatch(/^[a-f0-9]{32}$/);expect(newer).not.toBe(firstOwner);
    const state={phase:'combat',run:1,time:0,trace:{attacks:1,parryAttempts:0,blocks:0,dodges:0,greedyChains:0}} as GameState;
    ai.tick(state); state.time=1;ai.tick(state);expect(messages.at(-1)?.action).toBe('tactic');expect(messages.at(-1)?.owner).toBe(newer);
    const before=messages.length;lateRelease!();firstPrime.resolve(true);await old;
    expect(messages.length).toBe(before);expect(activeOwner).toBe(newer);expect(ai.telemetry.modelReady).toBe(true);
    nextReply.resolve('feint');await Bun.sleep(0);expect(seen[0].source).toBe('native-model');
    ai.dispose();expect(activeOwner).toBeUndefined();
  } finally {ai.dispose();if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});

test('legacy bridge abort posts its only reset before the next native prime',async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  const entered=deferred<boolean>(),ack=deferred<boolean>();let primes=0;const events:string[]=[];
  const native={availability:async()=>true,prime:async()=>{events.push('prime');if(++primes===1){entered.resolve(true);return ack.promise;}return true;},reset:async()=>{events.push('reset');},tactic:async()=>'wait'};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{HamonNativeAI:native}});
  const ai=createHybridAI(()=>{});
  try {const old=ai.prepare();await entered.promise;ai.setSuspended(true);ai.setSuspended(false);await ai.prepare();ack.resolve(true);await old;
    expect(events).toEqual(['prime','reset','prime']);expect(ai.telemetry.modelReady).toBe(true);
  } finally {ai.dispose();if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});
