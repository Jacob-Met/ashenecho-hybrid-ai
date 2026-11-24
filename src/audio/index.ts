import type { GameAudio, GameEvent, GameState } from '../types';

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
  return {ctx,master,noise,rain,rainLevel};
}

export function createAudio(): GameAudio & {resumeIfUnlocked():Promise<void>} {
  let graph:ReturnType<typeof createGraph>|undefined;
  let muted=false, disposed=false, nextDrum=1, lastWeather=-1;
  const voices=new Set<AudioScheduledSourceNode>();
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

  function stopVoices() {
    for(const source of voices)source.stop();
    voices.clear();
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

  function tone(freq: number, endFreq: number, span: number, gain: number, delay = 0, type: OscillatorType = 'sine') {
    if (!graph) return;
    const {ctx,master}=graph;
    const at = ctx.currentTime + delay;
    const source = ctx.createOscillator(), env = ctx.createGain();
    source.type = type;
    source.frequency.setValueAtTime(freq, at);
    source.frequency.exponentialRampToValueAtTime(endFreq, at + span * 0.8);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, at + span);
    source.connect(env).connect(master);
    source.start(at);
    source.stop(at + span + 0.01);
    voices.add(source);
    source.onended = () => { voices.delete(source); source.disconnect(); env.disconnect(); };
  }
  function scrape(freq: number, span: number, strength: number) {
    if (!graph) return;
    const {ctx,noise,master}=graph;
    const at = ctx.currentTime;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), env = ctx.createGain();
    src.buffer = noise;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.35), at + span);
    env.gain.setValueAtTime(strength, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + span);
    src.connect(f).connect(env).connect(master);
    src.start(at, Math.random());
    src.stop(at + span);
    voices.add(src);
    src.onended = () => { voices.delete(src); src.disconnect(); f.disconnect(); env.disconnect(); };
  }
  function drum(strength: number) {
    tone(124, 42, 0.58, strength);
    tone(198, 83, 0.19, strength * 0.35);
    scrape(620, 0.09, strength * 0.5);
  }

  function event(e: GameEvent) {
    if(e==='start'){stopVoices();nextDrum=1;}
    if (!graph || muted || graph.ctx.state !== 'running') return;
    switch (e) {
      case 'parry':
        scrape(5600, 0.09, 0.85);
        tone(1286, 1268, 0.62, 0.32);
        tone(2173, 2146, 0.43, 0.24);
        tone(3527, 3470, 0.23, 0.13);
        break;
      case 'attack': case 'dodge': scrape(e === 'attack' ? 2400 : 1000, 0.18, 0.38); break;
      case 'block': case 'boss-hit': scrape(1720, 0.13, 0.55); tone(347, 185, 0.16, 0.24, 0, 'triangle'); break;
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
    if (lastWeather !== s.doctrine.weather) {
      lastWeather = s.doctrine.weather;
      rainLevel.gain.setTargetAtTime(0.055 + Math.min(1, Math.max(0, lastWeather)) * 0.085, ctx.currentTime, 0.9);
    }
    if (s.phase === 'combat' && s.time >= nextDrum) {
      const tension = Math.max(1 - s.player.hp / s.player.maxHp, s.boss.posture / s.boss.maxPosture);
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
      graph.master.disconnect();
      void graph.ctx.close().catch(()=>{});
      graph=undefined;
    },
  };
}
