import {createAudio} from '../../src/audio';

const rate=48000,stealFrame=1536,releaseFrames=192;
async function render(mode:'reference'|'steal'|'double'){
  const ctx=new OfflineAudioContext(2,stealFrame+2048,rate);
  const unusedMasterBus=ctx.createGain(),tap=ctx.createChannelMerger(2);
  tap.connect(ctx.destination);
  const nodes={createOscillator:0,createBufferSource:0,createGain:0,createBiquadFilter:0,createDynamicsCompressor:0};
  const tones:{osc:OscillatorNode,out?:GainNode,lastHz:number}[]=[];
  const adapter=new Proxy(ctx,{get(target,key){
    // Rendering is paused at sample-exact scheduling boundaries by this fixture.
    if(key==='state')return 'running';
    if(key==='close')return ()=>Promise.resolve();
    if(key==='destination')return unusedMasterBus;
    if(key==='createOscillator')return ()=>{
      nodes.createOscillator++;
      const osc=target.createOscillator(),tone={osc,out:undefined as GainNode|undefined,lastHz:0};
      tones.push(tone);
      const connect=osc.connect.bind(osc),schedule=osc.frequency.setValueAtTime.bind(osc.frequency);
      Object.defineProperty(osc,'connect',{value:(node:GainNode)=>{tone.out=node;return connect(node);}});
      Object.defineProperty(osc.frequency,'setValueAtTime',{value:(hz:number,at:number)=>{tone.lastHz=hz;return schedule(hz,at);}});
      return osc;
    };
    const v=Reflect.get(target,key,target);
    if(typeof key==='string'&&Object.hasOwn(nodes,key))return (...args:unknown[])=>{
      nodes[key as keyof typeof nodes]++;return v.apply(target,args);
    };
    return typeof v==='function'?v.bind(target):v;
  }});
  const old=Object.getOwnPropertyDescriptor(window,'AudioContext')!;
  Object.defineProperty(window,'AudioContext',{configurable:true,value:function(){return adapter;}});
  const audio=createAudio();
  try{
    await audio.unlock();
    const atUnlock={...nodes};
    const cues=mode==='double'?['parry','death','death','block'] as const:['block','bell','parry','death'] as const;
    for(const cue of cues)audio.event(cue,0,0,1);
    const original=tones.find(t=>t.lastHz===347)!;
    original.out!.connect(tap,0,0);
    const first=ctx.suspend(stealFrame/rate);
    const second=mode==='double'?ctx.suspend((stealFrame+128)/rate):undefined;
    const rendering=ctx.startRendering();await first;
    const now=ctx.currentTime,env=original.out!.gain;
    const before={type:original.osc.type,gain:env.value,hz:original.osc.frequency.value};
    if(mode==='reference'){
      original.osc.frequency.cancelAndHoldAtTime(now);
      env.cancelAndHoldAtTime(now);env.linearRampToValueAtTime(0,now+releaseFrames/rate);
    }else if(mode==='steal')audio.event('parry',0,0,1);
    else audio.event('hit',0,0,1);
    const afterType=original.osc.type;
    let distinctLane:null|boolean=null,secondFrame:null|number=null;
    if(second){
      const intermediate=tones.find(t=>t.lastHz===124)!;
      distinctLane=intermediate!==original;
      intermediate.out!.connect(tap,0,1);
      await ctx.resume();await second;
      secondFrame=Math.round(ctx.currentTime*rate);
      audio.event('block',0,0,1);
    }
    await ctx.resume();
    const buffer=await rendering;
    return {now,before,afterType,atUnlock,afterEvents:{...nodes},distinctLane,secondFrame,
      pcm:buffer.getChannelData(0),intermediate:buffer.getChannelData(1)};
  }finally{audio.dispose();Object.defineProperty(window,'AudioContext',old);}
}
function maxAbs(pcm:Float32Array,start:number,end:number){
  let peak=0;for(let i=start;i<end;i++)peak=Math.max(peak,Math.abs(pcm[i]));return peak;
}
export async function audit(){
  const reference=await render('reference'),actual=await render('steal'),twice=await render('double');
  const start=Math.round(actual.now*rate),end=start+releaseFrames;
  function delta(lo:number,hi:number){let max=0,squares=0,peakActualStep=0,peakReferenceStep=0;
    for(let i=lo;i<hi;i++){const e=actual.pcm[i]-reference.pcm[i];max=Math.max(max,Math.abs(e));squares+=e*e;
      if(i){peakActualStep=Math.max(peakActualStep,Math.abs(actual.pcm[i]-actual.pcm[i-1]));peakReferenceStep=Math.max(peakReferenceStep,Math.abs(reference.pcm[i]-reference.pcm[i-1]));}}
    return {maxAbsoluteSampleDifference:max,rmsDifference:Math.sqrt(squares/(hi-lo)),peakActualStep,peakReferenceStep};}
  const pcm={firstFrame:start-8,actual:Array.from(actual.pcm.slice(start-8,end+8)),reference:Array.from(reference.pcm.slice(start-8,end+8)),
    rapidOriginal:Array.from(twice.pcm.slice(start-8,start+850)),rapidIntermediate:Array.from(twice.intermediate.slice(start-8,start+850))};
  return {sampleRate:rate,stealFrame:start,releaseFrames,before:actual.before,afterType:actual.afterType,referenceType:reference.afterType,preSteal:delta(0,start),release:delta(start,end),
    atUnlock:actual.atUnlock,afterEvents:actual.afterEvents,afterRapidEvents:twice.afterEvents,
    rapid:{secondFrame:twice.secondFrame,distinctLane:twice.distinctLane,intermediatePeakAfterCanceledOnset:maxAbs(twice.intermediate,end,start+850),
      finalTrianglePeak:maxAbs(twice.pcm,twice.secondFrame!+releaseFrames,start+850)},pcm,
    note:'48kHz native offline rendering of isolated production cue lanes. Reference holds original pitch and gain through the 4ms fade. Rapid case fills seven protected parry/terminal slots plus one block, steals the block for a hit, then steals back before the hit starts.'};
}
