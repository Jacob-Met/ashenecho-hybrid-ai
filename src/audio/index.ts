import type { GameAudio, GameEvent, GameState } from '../types';

export function createAudio(): GameAudio {
  let ctx: AudioContext | undefined;
  let master: GainNode, rainLevel: GainNode, rain: AudioBufferSourceNode, noise: AudioBuffer;
  let muted = false, nextDrum = 0, lastWeather = -1;

  function level(value: number) {
    if (ctx && master) master.gain.setTargetAtTime(value, ctx.currentTime, 0.045);
  }

  async function unlock() {
    if (!ctx) {
      const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.43;
      const limiter = ctx.createDynamicsCompressor();
      master.connect(limiter).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < samples.length; i++) {
        previous = 0.32 * previous + 0.68 * (Math.random() * 2 - 1);
        samples[i] = previous;
      }
      rain = ctx.createBufferSource();
      rain.buffer = noise;
      rain.loop = true;
      rainLevel = ctx.createGain();
      rainLevel.gain.value = 0.075;
      const canopy = ctx.createBiquadFilter();
      canopy.type = 'highpass';
      canopy.frequency.value = 1500;
      rain.connect(canopy).connect(rainLevel).connect(master);
      rain.start();
    }
    if (ctx.state === 'suspended') await ctx.resume();
  }

  function tone(freq: number, endFreq: number, span: number, gain: number, delay = 0, type: OscillatorType = 'sine') {
    if (!ctx) return;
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
    source.onended = () => { source.disconnect(); env.disconnect(); };
  }
  function scrape(freq: number, span: number, strength: number) {
    if (!ctx) return;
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
    src.onended = () => { src.disconnect(); f.disconnect(); env.disconnect(); };
  }
  function drum(strength: number) {
    tone(124, 42, 0.58, strength);
    tone(198, 83, 0.19, strength * 0.35);
    scrape(620, 0.09, strength * 0.5);
  }

  function event(e: GameEvent) {
    if (!ctx || muted || ctx.state !== 'running') return;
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
    if (!ctx || ctx.state !== 'running' || muted) return;
    if (lastWeather !== s.doctrine.weather) {
      lastWeather = s.doctrine.weather;
      rainLevel.gain.setTargetAtTime(0.055 + Math.min(1, Math.max(0, lastWeather)) * 0.085, ctx.currentTime, 0.9);
    }
    if (s.phase === 'combat' && ctx.currentTime >= nextDrum) {
      const tension = Math.max(1 - s.player.hp / s.player.maxHp, s.boss.posture / s.boss.maxPosture);
      drum(0.12 + tension * 0.09);
      nextDrum = ctx.currentTime + 2.9 - 1.45 * tension;
    }
  }
  return {
    unlock, event, update,
    setMuted(value) { muted = value; level(value ? 0 : 0.43); },
    dispose() { if (ctx) { rain.stop(); void ctx.close(); ctx = undefined; } },
  };
}
