import { test, expect } from 'bun:test';
import { createAudio } from '../src/audio';
import { createGame } from '../src/game';

class Parameter {
  value=0;
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
  setTargetAtTime() {}
}
class NodeStub {
  gain=new Parameter();
  frequency=new Parameter();
  connect(target:NodeStub) {return target;}
  disconnect() {}
}
class Source extends NodeStub {
  loop=false;
  stoppedAt:number|undefined;
  start() {}
  stop(time=0) {this.stoppedAt=time;}
}

async function withAudio(failFirstBuffer:boolean, exercise:(contexts:Context[])=>Promise<void>) {
  const contexts:Context[]=[];
  class AudioMock extends Context {
    constructor(){super();contexts.push(this);}
    override createBuffer() {
      if(failFirstBuffer&&contexts.length===1)throw new Error('Audio buffer unavailable');
      return super.createBuffer();
    }
  }
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{AudioContext:AudioMock}});
  try {await exercise(contexts);}
  finally {
    if(original)Object.defineProperty(globalThis,'window',original);
    else Reflect.deleteProperty(globalThis,'window');
  }
}

class Context {
  state='running';
  currentTime=0;
  sampleRate=80;
  destination=new NodeStub();
  sources:Source[]=[];
  closeCalls=0;
  createGain(){return new NodeStub();}
  createDynamicsCompressor(){return new NodeStub();}
  createBiquadFilter(){return new NodeStub();}
  createBuffer(){return {getChannelData:()=>new Float32Array(160)};}
  createBufferSource(){const s=new Source();this.sources.push(s);return s;}
  createOscillator(){return this.createBufferSource();}
  async resume(){this.state="running";}
  async close(){this.state='closed';this.closeCalls++;}
}

test('retry ends the old bell, keeps one rain loop, and scores only advancing combat time',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio(),g=createGame();
    try {
      await audio.unlock();
      const ctx=contexts[0],rain=ctx.sources.find(source=>source.loop)!;
      audio.event('victory',0,0,1);
      const bell=ctx.sources.filter(source=>!source.loop);
      expect(bell.length).toBeGreaterThan(0);
      expect(bell.every(source=>(source.stoppedAt??0)>0)).toBe(true);
      await audio.unlock();g.retry();audio.event('start',0,0,1);
      expect(contexts.length).toBe(1);
      expect(bell.every(source=>source.stoppedAt===0)).toBe(true);
      expect(rain.stoppedAt).toBeUndefined();
      g.state.time=2;
      audio.update(g.state);
      const initial=ctx.sources.length;
      ctx.currentTime=60;
      audio.update(g.state);
      expect(ctx.sources.length).toBe(initial);
      g.state.time=6;
      audio.update(g.state);
      expect(ctx.sources.length).toBeGreaterThan(initial);
    } finally {audio.dispose();}
    expect(contexts[0].sources.every(source=>source.stoppedAt===0)).toBe(true);
    await audio.unlock();
    expect(contexts.length).toBe(1);
  });
});

test('failed cold initialization closes its context and the next gesture can retry',async()=>{
  await withAudio(true,async contexts=>{
    const audio=createAudio();
    try {
      await expect(audio.unlock()).rejects.toThrow('Audio buffer unavailable');
      expect(contexts[0].closeCalls).toBe(1);
      await audio.unlock();
      expect(contexts.length).toBe(2);
      expect(contexts[1].sources.some(source=>source.loop)).toBe(true);
    } finally {audio.dispose();audio.dispose();}
    expect(contexts[1].closeCalls).toBe(1);
  });
});

test('recovery reuses an unlocked graph, honors mute, and retries rejection only on an explicit call',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio(),g=createGame();
    try {
      await audio.resumeIfUnlocked();
      expect(contexts.length).toBe(0);
      await audio.unlock();
      const ctx=contexts[0],gate=Promise.withResolvers<void>();
      let calls=0;
      ctx.state='interrupted';
      ctx.resume=()=>{calls++;return gate.promise;};
      audio.setMuted(true);
      await audio.resumeIfUnlocked();
      expect(calls).toBe(0);
      audio.setMuted(false);
      const first=audio.resumeIfUnlocked(),second=audio.resumeIfUnlocked();
      expect(calls).toBe(1);
      gate.reject(new Error('Gesture required'));
      await Promise.all([first,second]);
      g.start();audio.update(g.state);
      audio.event('bell',0,0,1);
      expect(calls).toBe(1);
      ctx.resume=async()=>{calls++;ctx.state='running';};
      await audio.resumeIfUnlocked();
      await audio.resumeIfUnlocked();
      expect(calls).toBe(2);
      expect(contexts.length).toBe(1);
    } finally {audio.dispose();}
  });
});

test('disposal settles pending audio recovery even when the platform resume remains pending',async()=>{
  await withAudio(false,async contexts=>{
    const audio=createAudio();
    await audio.unlock();
    const ctx=contexts[0],gate=Promise.withResolvers<void>();
    ctx.state='suspended';
    ctx.resume=()=>gate.promise;
    const recovery=audio.resumeIfUnlocked();
    audio.dispose();
    await recovery;
    gate.reject(new Error('Context has closed'));
    await audio.resumeIfUnlocked();
    expect(ctx.closeCalls).toBe(1);
    expect(contexts.length).toBe(1);
  });
});
