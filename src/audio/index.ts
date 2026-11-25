import type { GameAudio, GameEvent, GameState } from '../types';

// Ambient drum uses priority zero. An effect can replace only an older voice
// of equal or lower priority, never a partial in the chord being scheduled.
const cuePriority:Record<GameEvent,number>={
  start:2,attack:1,parry:3,block:2,dodge:1,hit:2,'boss-hit':2,
  'posture-break':2,deathblow:3,death:3,victory:3,bell:2,
};

interface Output {
  outlet:GainNode;
  connected:boolean;
  end:number;
}
interface Slot {
  end:number;
  priority:number;
  batch:number;
}

function holdAtCurrentValue(param:AudioParam,now:number) {
  if(typeof param.cancelAndHoldAtTime==='function'){param.cancelAndHoldAtTime(now);return;}
  const current=param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(current,now);
}

function resetFrequency(param:AudioParam,now:number,readyAt:number) {
  // Dropping a future ramp endpoint also removes its in-progress glide.
  // Keep the outgoing pitch during the fade before scheduling the new attack.
  if(readyAt>now)holdAtCurrentValue(param,now);
  else param.cancelScheduledValues(now);
}

function createOutput(ctx:AudioContext):Output {
  const outlet=ctx.createGain();
  outlet.gain.value=0;
  return {outlet,connected:false,end:0};
}

function createGraph(ctx:AudioContext, muted:boolean) {
  const master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.43;
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter).connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  let previous = 0;
  for (let i = 0; i < samples.length; i++) {
    previous = 0.32 * previous + 0.68 * (Math.random() * 2 - 1);
    samples[i] = previous;
  }
  const rain = ctx.createBufferSource();
  rain.buffer = noise;
  rain.loop = true;
  const rainLevel = ctx.createGain();
  rainLevel.gain.value = 0.075;
  const canopy = ctx.createBiquadFilter();
  canopy.type = 'highpass';
  canopy.frequency.value = 1500;
  rain.connect(canopy).connect(rainLevel).connect(master);
  rain.start();
  function toneLane(type:'sine'|'triangle'){
    const output=createOutput(ctx),source=ctx.createOscillator();
    source.type=type;source.connect(output.outlet);source.start();
    return {...output,source};
  }
  const tones=Array.from({length:8},()=>{
    const sine=toneLane('sine'),triangle=toneLane('triangle');
    return {sine,triangle,active:sine,end:0,priority:0,batch:0};
  });
  const toneLanes=tones.flatMap(slot=>[slot.sine,slot.triangle]);
  const scrapes=Array.from({length:2},()=>{
    const voice=createOutput(ctx),source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
    source.buffer=noise;source.loop=true;filter.type='bandpass';
    source.connect(filter).connect(voice.outlet);source.start(0,Math.random()*noise.duration);
    return {...voice,source,filter,priority:0,batch:0};
  });
  return {ctx,master,rain,rainLevel,tones,toneLanes,scrapes};
}

export function createAudio(): GameAudio {
  let graph:ReturnType<typeof createGraph>|undefined;
  let muted=false, disposed=false, nextDrum=1, lastWeather=-1;
  let priority=0,batch=0;
  let previouslyUnlocked=false;
  let pendingResume:Promise<void>|undefined, cancelResume:(()=>void)|undefined;
  function resumeContext(ctx:AudioContext) {
    if(pendingResume)return pendingResume;
    const platformResume=ctx.resume();
    const cancelled=new Promise<void>(resolve=>{cancelResume=resolve;});
    pendingResume=Promise.race([platformResume,cancelled]).finally(()=>{
      pendingResume=undefined;
      cancelResume=undefined;
    });
    return pendingResume;
  }

  async function resumeIfUnlocked() {
    if(!graph||!previouslyUnlocked||muted||disposed)return;
    const ctx=graph.ctx;
    if(ctx.state==='running'||ctx.state==='closed')return;
    try {await resumeContext(ctx);}
    catch {/* A later foreground transition or gesture can retry. */}
  }

  function detach(bank:Output[],now:number,all:boolean) {
    for(let i=0;i<bank.length;i++){
      const voice=bank[i];
      if(!voice.connected||(!all&&voice.end>now))continue;
      voice.outlet.disconnect();
      voice.outlet.gain.cancelScheduledValues(now);
      voice.outlet.gain.setValueAtTime(0,now);
      voice.connected=false;voice.end=0;
    }
  }
  function stopVoices() {
    if(!graph)return;
    detach(graph.toneLanes,graph.ctx.currentTime,true);
    for(const slot of graph.tones)slot.end=0;
    detach(graph.scrapes,graph.ctx.currentTime,true);
  }
  function acquire<T extends Slot>(bank:T[],now:number):T|undefined {
    let candidate:T|undefined;
    for(let i=0;i<bank.length;i++){
      const voice=bank[i];
      if(voice.end<=now){candidate=voice;break;}
      if(voice.batch===batch||voice.priority>priority)continue;
      if(!candidate||voice.priority<candidate.priority||(voice.priority===candidate.priority&&voice.end<candidate.end))candidate=voice;
    }
    if(!candidate)return;
    candidate.priority=priority;candidate.batch=batch;
    return candidate;
  }
  function fade(output:Output,now:number){
    holdAtCurrentValue(output.outlet.gain,now);
    output.end=now+.004;
    output.outlet.gain.linearRampToValueAtTime(0,output.end);
    return output.end;
  }
  function connect(output:Output,master:GainNode,now:number){
    if(output.end<=now){
      output.outlet.gain.cancelScheduledValues(now);
      output.outlet.gain.setValueAtTime(0,now);
    }
    if(!output.connected){output.outlet.connect(master);output.connected=true;}
  }

  async function unlock() {
    if(disposed||muted)return;
    if(!graph) {
      const Audio=window.AudioContext ?? (window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if(!Audio)return;
      const ctx=new Audio();
      try {graph=createGraph(ctx,muted);}
      catch(error) {await ctx.close().catch(()=>{});throw error;}
    }
    const ctx=graph.ctx;
    if(ctx.state!=='running'&&ctx.state!=='closed') {
      try {await resumeContext(ctx);}
      catch(error){if(!disposed)throw error;}
    }
    if(!disposed&&ctx.state==='running')previouslyUnlocked=true;
  }

  function tone(freq:number,endFreq:number,span:number,gain:number,delay=0,type:'sine'|'triangle'='sine') {
    if(!graph)return;
    const now=graph.ctx.currentTime,slot=acquire(graph.tones,now);
    if(!slot)return;
    let readyAt=now;
    if(slot.end>now){
      readyAt=fade(slot.active,now);
      holdAtCurrentValue(slot.active.source.frequency,now);
    }
    // Each logical slot has two fixed waveforms. A retiring lane keeps its
    // original waveform until silent, even if the next note uses its sibling.
    const voice=slot[type],osc=voice.source,env=voice.outlet.gain,at=readyAt+delay;
    if(voice.end<=now)osc.frequency.cancelScheduledValues(now);
    connect(voice,graph.master,now);
    osc.frequency.setValueAtTime(freq,at);
    osc.frequency.exponentialRampToValueAtTime(endFreq,at+span*0.8);
    env.setValueAtTime(0.0001,at);
    env.exponentialRampToValueAtTime(gain,at+0.005);
    env.exponentialRampToValueAtTime(0.0001,at+span);
    slot.active=voice;
    slot.end=voice.end=at+span+0.01;
    env.setValueAtTime(0,voice.end);
  }
  function scrape(freq:number,span:number,strength:number) {
    if(!graph)return;
    const now=graph.ctx.currentTime,voice=acquire(graph.scrapes,now);
    if(!voice)return;
    const at=voice.end>now?fade(voice,now):now,f=voice.filter.frequency,env=voice.outlet.gain;
    connect(voice,graph.master,now);
    resetFrequency(f,now,at);
    f.setValueAtTime(freq,at);
    f.exponentialRampToValueAtTime(Math.max(80,freq*0.35),at+span);
    env.setValueAtTime(strength,at);
    env.exponentialRampToValueAtTime(0.0001,at+span);
    voice.end=at+span+0.002;
    env.setValueAtTime(0,voice.end);
  }
  function drum(strength: number) {
    tone(124, 42, 0.58, strength);
    tone(198, 83, 0.19, strength * 0.35);
    scrape(620, 0.09, strength * 0.5);
  }

  function event(e: GameEvent) {
    if(e==='start'){stopVoices();nextDrum=1;}
    if (!graph || muted || graph.ctx.state !== 'running') return;
    batch++;
    priority=cuePriority[e];
    switch (e) {
      case 'parry':
        scrape(5600, 0.09, 0.85);
        tone(1286, 1268, 0.62, 0.32);
        tone(2173, 2146, 0.43, 0.24);
        tone(3527, 3470, 0.23, 0.13);
        break;
      case 'attack': case 'dodge': scrape(e === 'attack' ? 2400 : 1000, 0.18, 0.38); break;
      case 'block': scrape(1720, 0.13, 0.55); tone(347, 185, 0.16, 0.24, 0, 'triangle'); break;
      case 'boss-hit': scrape(1060, 0.055, 0.40); tone(208, 108, 0.085, 0.20, 0, 'triangle'); break;
      case 'start': case 'hit': case 'posture-break': case 'deathblow': drum(e === 'hit' ? 0.57 : 0.75); break;
      case 'bell': case 'death': case 'victory':
        tone(146.8, 146.2, 2.8, 0.4);
        tone(397, 395, 1.9, 0.22);
        if (e === 'victory') tone(440, 439, 2.1, 0.18, 0.25);
        break;
    }
  }
  function update(s: GameState) {
    if (!graph || graph.ctx.state !== 'running' || muted) return;
    const {ctx,rainLevel}=graph;
    detach(graph.toneLanes,ctx.currentTime,false);
    detach(graph.scrapes,ctx.currentTime,false);
    if (lastWeather !== s.doctrine.weather) {
      lastWeather = s.doctrine.weather;
      rainLevel.gain.setTargetAtTime(0.055 + Math.min(1, Math.max(0, lastWeather)) * 0.085, ctx.currentTime, 0.9);
    }
    if (s.phase === 'combat' && s.time >= nextDrum) {
      const tension = Math.max(1 - s.player.hp / s.player.maxHp, s.boss.posture / s.boss.maxPosture);
      batch++;priority=0;
      drum(0.12 + tension * 0.09);
      nextDrum = s.time + 2.9 - 1.45 * tension;
    }
  }
  return {
    unlock, resumeIfUnlocked, event, update,
    setMuted(value) {
      if(muted===value)return;
      muted=value;
      if(value)stopVoices();
      if(graph)graph.master.gain.setTargetAtTime(value?0:0.43,graph.ctx.currentTime,0.045);
    },
    dispose() {
      disposed=true;
      cancelResume?.();
      stopVoices();
      if(!graph)return;
      graph.rain.stop();
      for(const v of graph.toneLanes)v.source.stop();
      for(const v of graph.scrapes)v.source.stop();
      graph.master.disconnect();
      void graph.ctx.close().catch(()=>{});
      graph=undefined;
    },
  };
}
