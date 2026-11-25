import {createGame} from './game';
import {createRenderer} from './render';
import {createHybridAI} from './ai';
import {createUI} from './ui';
import {createAudio} from './audio';
import {percentile95,PresentationTiming} from './metrics';
import {prepareNextDuel} from './next-duel';
import './ui/style.css';
import type {GameInput,PerformanceStats,GameEvent} from './types';

const canvas=document.querySelector<HTMLCanvasElement>('#arena')!;
const root=document.querySelector<HTMLElement>('#ui')!;
const game=createGame();
const audio=createAudio();
const ai=createHybridAI(tactic=>game.applyTactic(tactic));
let paused=false;
let muted=false;
let initialized=false;
let completeRun=0;
let parked=false;
let disposed=false;
let runtimeSuspended=false;
let lifecycleEpoch=0;
const perf:PerformanceStats={fps:0,frameMs:0,cpuMs:0,cpuP95:0,frameP95:0,drawCalls:0,renderer:'initializing',samples:0};
const frameSamples=new Float64Array(600);
const cpuSamples=new Float64Array(600);
const simSamples=new Float64Array(600), renderSamples=new Float64Array(600), uiSamples=new Float64Array(600);
const cpuStages={simulationP95:0,renderP95:0,uiAudioP95:0};
const sortScratch=new Float64Array(600);
let ring=0;
let count=0;
let totalCpu=0;
let totalFrame=0;
let frameCount=0;
let windowSamples=0;
const presentationTiming=new PresentationTiming();
let presentations=0;
let reportedTriangles=0;
let lastReport=0;
let frameHandle=0;
let contextLost=false;
let contextRestorePending=false;
let presentationDirty=true;
let presentationPaused=false;
let presentedDoctrine=game.state.doctrine;
let uiDoctrine=game.state.doctrine;

function unlockAudio(){const epoch=lifecycleEpoch;void audio.unlock().catch(()=>{if(epoch===lifecycleEpoch&&!runtimeSuspended&&!muted&&!disposed)ui.notice('Tap sound to enable audio.');});}
function syncActivity(){
 const suspended=paused||document.hidden||contextLost||parked||disposed;
 audio.setMuted(muted||suspended);
 if(runtimeSuspended!==suspended){
  runtimeSuspended=suspended;
  if(suspended){lifecycleEpoch++;renderer.clearTransientFeedback(game.state);}
  ai.setSuspended(suspended);
  // Rebase before the first resumed input advances the combat trace.
  if(!suspended&&game.state.phase==='combat')ai.tick(game.state);
 }
 if(!suspended&&!muted)void audio.resumeIfUnlocked();
}
function start(){if(parked||disposed||contextLost)return;paused=false;syncActivity();unlockAudio();game.start();renderer.clearTransientFeedback(game.state);presentationDirty=true;ai.tick(game.state);}
function retry(){if(parked||disposed||contextLost)return;paused=false;syncActivity();unlockAudio();game.retry();renderer.clearTransientFeedback(game.state);presentationDirty=true;ai.tick(game.state);}
function setAirplane(enabled:boolean){ai.setAirplane(enabled);ui.notice(enabled?'Airplane mode · the duel stays local.':'Online mode · cloud requires project setup.');}
function toggleAudio(){muted=!muted;syncActivity();if(!muted&&!paused&&!document.hidden)unlockAudio();ui.notice(muted?'Sound muted.':'Sound on.');}
const ui=createUI(root,{
 onStart:start,onRetry:retry,
 onToggleAirplane:()=>setAirplane(!ai.telemetry.airplane),
 onToggleAudio:toggleAudio,
 onEnableAI:()=>{void ai.prepare().catch(()=>ui.notice('Device model unavailable. Local tactics stay active.'));},
 onPause:()=>{paused=!paused;resetTiming();syncActivity();ui.notice(paused?'Paused · press Esc to return.':'');},
});

let renderer:ReturnType<typeof createRenderer>;
try{renderer=createRenderer(canvas)}catch(error){
 root.innerHTML='<section class="compatibility"><h1>AshenEcho</h1><p>This duel needs WebGL 2. Enable graphics acceleration, then reload.</p><button onclick="location.reload()">Try again</button></section>';
 throw error;
}
perf.renderer=renderer.stats.renderer;
function onEvent(event:GameEvent,x:number,z:number,power:number){audio.event(event,x,z,power);}
game.setEventHandler(onEvent);

function percentile(source:Float64Array):number{return percentile95(source,count,sortScratch);
}
function report(now:number){
 const elapsed=now-lastReport;
 perf.fps=elapsed>0?frameCount*1000/elapsed:0;
 // Paused callbacks do not replace the last active rendering measurements.
 if(windowSamples){
  perf.frameMs=totalFrame/windowSamples;
  perf.cpuMs=totalCpu/windowSamples;
  perf.cpuP95=percentile(cpuSamples);
  cpuStages.simulationP95=percentile(simSamples);cpuStages.renderP95=percentile(renderSamples);cpuStages.uiAudioP95=percentile(uiSamples);
  perf.frameP95=percentile(frameSamples);
  perf.samples=count;
 }
 perf.drawCalls=frameCount?renderer.stats.drawCalls:0;
 reportedTriangles=frameCount?renderer.stats.triangles:0;
 totalCpu=0;totalFrame=0;frameCount=0;windowSamples=0;lastReport=now;
}
function finishRun(){
 if(game.state.run===completeRun)return;
 completeRun=game.state.run;
 const endedRun=game.state.run;
 const epoch=lifecycleEpoch;
 const trace=structuredClone(game.state.trace);
 void prepareNextDuel(game,trace,ai.endRun,()=>epoch===lifecycleEpoch&&!disposed).catch(()=>{
  if(epoch===lifecycleEpoch&&!disposed&&game.state.run===endedRun&&(game.state.phase==='dead'||game.state.phase==='victory')){
   ui.notice('The local director is ready for your next duel.');
  }
 });
}
const STEP=1/60;
let last=performance.now();
let accumulator=0;
let uiClock=0;
lastReport=last;
function frame(now:number){
 frameHandle=0;
 if(contextLost||parked||disposed||document.hidden)return;
 const begin=performance.now();
 const elapsed=Math.max(0,now-last);
 last=now;
 const dt=Math.min(.0667,elapsed/1000);
 const active=!paused&&!document.hidden;
 if(active){
  accumulator+=dt;
  let steps=0;
  while(accumulator>=STEP&&steps<4){game.step(STEP,ui.input);ai.tick(game.state);accumulator-=STEP;steps++;}
  if(steps===4)accumulator=0;
  if(game.state.phase==='dead'||game.state.phase==='victory')finishRun();
 }
 const afterSim=performance.now();
 // Present a frozen scene once, then retain its composited pixels until invalidated.
 const frozen=!active,doctrineChanged=presentedDoctrine!==game.state.doctrine;
 const needsPresentation=active||presentationDirty||!presentationPaused||doctrineChanged;
 let didPresent=false;
 if(needsPresentation){
  didPresent=renderer.render(game.state,active?dt:0,frozen);
  presentationDirty=!didPresent;
  if(didPresent){presentedDoctrine=game.state.doctrine;presentations++;}
 }
 presentationPaused=frozen;
 const afterRender=performance.now();
 uiClock+=elapsed/1000;
 if(uiClock>=.1||uiDoctrine!==game.state.doctrine){uiClock=0;uiDoctrine=game.state.doctrine;ui.update(game.state,ai.telemetry,perf);audio.update(game.state);}
 const afterUI=performance.now();
 if(now-lastReport>=1000)report(now);
 const cpu=performance.now()-begin;
 if(didPresent)frameCount++;
 if(presentationTiming.record(now,active,didPresent,cpu,afterSim-begin,afterRender-afterSim,afterUI-afterRender)){
  simSamples[ring]=presentationTiming.simulation;renderSamples[ring]=presentationTiming.render;uiSamples[ring]=presentationTiming.uiAudio;
  frameSamples[ring]=presentationTiming.interval;cpuSamples[ring]=presentationTiming.cpu;ring=(ring+1)%600;count=Math.min(600,count+1);
  totalCpu+=presentationTiming.cpu;totalFrame+=presentationTiming.interval;windowSamples++;
 }
 scheduleFrame();
}
function clearInput(){
 ui.input.attack=false;ui.input.parry=false;ui.input.dodge=false;ui.input.deathblow=false;
 ui.input.block=false;ui.input.moveX=0;ui.input.moveZ=0;
}
function resetTiming(){
 last=performance.now();accumulator=0;uiClock=0;
 lastReport=last;totalCpu=0;totalFrame=0;frameCount=0;windowSamples=0;presentationTiming.reset();
}
function stopFrame(){cancelAnimationFrame(frameHandle);frameHandle=0;}
function scheduleFrame(){if(!frameHandle&&!parked&&!disposed&&!contextLost&&!document.hidden)frameHandle=requestAnimationFrame(frame);}
function resize(){if(!disposed&&!contextLost){renderer.resize();presentationDirty=true;}}
function reloadRestoredContext(){if(contextRestorePending&&!parked&&!document.hidden&&!disposed){location.reload();return true;}return false;}
function resumeSound(event:Event){if(event.isTrusted&&!runtimeSuspended&&!muted)void audio.resumeIfUnlocked();}
window.addEventListener('resize',resize,{passive:true});
window.addEventListener('pointerdown',resumeSound,{capture:true,passive:true});
window.addEventListener('keydown',resumeSound,{capture:true});
canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();contextRestorePending=false;contextLost=true;syncActivity();stopFrame();ui.notice('Graphics paused. Restoring the courtyard…');});
canvas.addEventListener('webglcontextrestored',()=>{if(!disposed){contextRestorePending=true;reloadRestoredContext();}});
document.addEventListener('visibilitychange',()=>{
 if(disposed||reloadRestoredContext())return;
 if(document.hidden){clearInput();stopFrame();}else presentationDirty=true;
 resetTiming();syncActivity();scheduleFrame();
});
window.addEventListener('pagehide',event=>{
 if(disposed)return;
 stopFrame();clearInput();resetTiming();
 if(event.persisted){parked=true;syncActivity();return;}
 disposed=true;initialized=false;syncActivity();
 window.removeEventListener('pointerdown',resumeSound,true);
 window.removeEventListener('keydown',resumeSound,true);
 audio.dispose();ai.dispose();renderer.dispose();ui.destroy();
});
window.addEventListener('pageshow',event=>{
 if(!event.persisted||!parked||disposed)return;
 parked=false;resetTiming();if(reloadRestoredContext())return;resize();syncActivity();scheduleFrame();
});

// This surface uses real combat input. Snapshots cannot mutate the live simulation.
const testSurface={
 cue:Object.freeze({
  get phase(){return game.state.phase},
  get parries(){return game.state.trace.parries},
  get action(){return game.state.boss.action},
  get windup(){return game.state.boss.windup},
  get stagger(){return game.state.boss.stagger},
 }),
 snapshot:()=>structuredClone(game.state),
 performance:()=>({...perf,sampleScope:'consecutive active renderer submissions; CPU includes deferred callbacks; frozen redraws excluded',cpuStages:{...cpuStages},errors:renderer.stats.errorCount,triangles:reportedTriangles,width:renderer.stats.width,height:renderer.stats.height,
  gpuQueue:{limit:renderer.stats.submissionLimit??0,pendingQueries:renderer.stats.pendingQueries??0,deferredFrames:renderer.stats.deferredFrames??0}}),
 telemetry:()=>({...ai.telemetry}),
 input:(action:keyof GameInput,value:boolean|number=true)=>{
  if(action==='moveX'||action==='moveZ')ui.input[action]=Math.max(-1,Math.min(1,Number(value)));
  else ui.input[action]=Boolean(value);
 },
 start,retry,setAirplane,
 get ready(){return initialized},
 get paused(){return paused},
 get parked(){return parked},
 get suspended(){return runtimeSuspended},
 get presentations(){return presentations},
 get presentationPending(){return presentationDirty||presentationPaused!==paused||presentedDoctrine!==game.state.doctrine},
};
Object.defineProperty(window,'__ASHENECHO__',{value:Object.freeze(testSurface),writable:false});
void ai.initialize().catch(()=>ui.notice('Offline tactics ready.')).finally(()=>{if(!disposed)initialized=true;});
ui.update(game.state,ai.telemetry,perf);
resize();
syncActivity();
scheduleFrame();
if('serviceWorker' in navigator&&location.protocol!=='file:'){
 window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{/* Private browsing may disable offline installation. */});},{once:true});
}
