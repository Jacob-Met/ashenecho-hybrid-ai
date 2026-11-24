import {createGame} from './game';
import {createRenderer} from './render';
import {createHybridAI} from './ai';
import {createUI} from './ui';
import {createAudio} from './audio';
import {percentile95} from './metrics';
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
let lastReport=0;
let frameHandle=0;
let contextLost=false;

function unlockAudio(){void audio.unlock().catch(()=>ui.notice('Tap sound to enable audio.'));}
function syncAudio(){audio.setMuted(muted||paused||document.hidden||contextLost);}
function start(){paused=false;syncAudio();unlockAudio();game.start();ai.tick(game.state);}
function retry(){paused=false;syncAudio();unlockAudio();game.retry();ai.tick(game.state);}
function setAirplane(enabled:boolean){ai.setAirplane(enabled);ui.notice(enabled?'Airplane mode · the duel stays local.':'Online mode · cloud requires project setup.');}
function toggleAudio(){muted=!muted;syncAudio();if(!muted&&!paused&&!document.hidden)unlockAudio();ui.notice(muted?'Sound muted.':'Sound on.');}
const ui=createUI(root,{
 onStart:start,onRetry:retry,
 onToggleAirplane:()=>setAirplane(!ai.telemetry.airplane),
 onToggleAudio:toggleAudio,
 onEnableAI:()=>{void ai.prepare().catch(()=>ui.notice('Device model unavailable. Local tactics stay active.'));},
 onPause:()=>{paused=!paused;syncAudio();ui.notice(paused?'Paused · press Esc to return.':'');},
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
 perf.frameMs=frameCount?totalFrame/frameCount:0;
 perf.cpuMs=frameCount?totalCpu/frameCount:0;
 perf.cpuP95=percentile(cpuSamples);
 cpuStages.simulationP95=percentile(simSamples);cpuStages.renderP95=percentile(renderSamples);cpuStages.uiAudioP95=percentile(uiSamples);
 perf.frameP95=percentile(frameSamples);
 perf.samples=count;
 perf.drawCalls=renderer.stats.drawCalls;
 totalCpu=0;totalFrame=0;frameCount=0;lastReport=now;
}
function finishRun(){
 if(game.state.run===completeRun)return;
 completeRun=game.state.run;
 const endedRun=game.state.run;
 const trace=structuredClone(game.state.trace);
 void prepareNextDuel(game,trace,ai.endRun).catch(()=>{
  if(game.state.run===endedRun&&(game.state.phase==='dead'||game.state.phase==='victory')){
   ui.notice('The local director is ready for your next duel.');
  }
 });
}
const STEP=1/60;
let last=performance.now();
let accumulator=0;
let uiClock=0;
let aiClock=0;
lastReport=last;
function frame(now:number){
 if(contextLost)return;
 const begin=performance.now();
 const elapsed=Math.max(0,now-last);
 last=now;
 const dt=Math.min(.0667,elapsed/1000);
 const active=!paused&&!document.hidden;
 if(active){
  accumulator+=dt;
  let steps=0;
  while(accumulator>=STEP&&steps<4){game.step(STEP,ui.input);accumulator-=STEP;steps++;}
  if(steps===4)accumulator=0;
  if(game.state.phase==='dead'||game.state.phase==='victory')finishRun();
  aiClock+=dt;
  if(aiClock>=.25){aiClock=0;if(game.state.phase==='combat')ai.tick(game.state);}
 }
 const afterSim=performance.now();
 renderer.render(game.state,active?dt:0);
 const afterRender=performance.now();
 uiClock+=dt;
 if(uiClock>=.1){uiClock=0;ui.update(game.state,ai.telemetry,perf);audio.update(game.state);}
 const afterUI=performance.now();
 if(now-lastReport>=1000)report(now);
 const cpu=performance.now()-begin;
 simSamples[ring]=afterSim-begin;renderSamples[ring]=afterRender-afterSim;uiSamples[ring]=afterUI-afterRender;
 frameSamples[ring]=elapsed;cpuSamples[ring]=cpu;ring=(ring+1)%600;count=Math.min(600,count+1);
 totalCpu+=cpu;totalFrame+=elapsed;frameCount++;
 frameHandle=requestAnimationFrame(frame);
}
function resize(){renderer.resize()}
window.addEventListener('resize',resize,{passive:true});
canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;syncAudio();cancelAnimationFrame(frameHandle);ui.notice('Graphics paused. Restoring the courtyard…');});
canvas.addEventListener('webglcontextrestored',()=>location.reload());
document.addEventListener('visibilitychange',()=>{syncAudio();if(document.hidden){ui.input.attack=false;ui.input.parry=false;ui.input.dodge=false;ui.input.deathblow=false;ui.input.block=false;ui.input.moveX=0;ui.input.moveZ=0;}last=performance.now();accumulator=0;});
window.addEventListener('pagehide',()=>{cancelAnimationFrame(frameHandle);audio.dispose();ai.dispose();renderer.dispose();ui.destroy();},{once:true});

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
 performance:()=>({...perf,cpuStages:{...cpuStages},errors:renderer.stats.errorCount,triangles:renderer.stats.triangles,width:renderer.stats.width,height:renderer.stats.height}),
 telemetry:()=>({...ai.telemetry}),
 input:(action:keyof GameInput,value:boolean|number=true)=>{
  if(action==='moveX'||action==='moveZ')ui.input[action]=Math.max(-1,Math.min(1,Number(value)));
  else ui.input[action]=Boolean(value);
 },
 start,retry,setAirplane,
 get ready(){return initialized},
 get paused(){return paused},
};
Object.defineProperty(window,'__ASHENECHO__',{value:Object.freeze(testSurface),writable:false});
void ai.initialize().catch(()=>ui.notice('Offline tactics ready.')).finally(()=>{initialized=true;});
ui.update(game.state,ai.telemetry,perf);
resize();
frameHandle=requestAnimationFrame(frame);
if('serviceWorker' in navigator&&location.protocol!=='file:'){
 window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{/* Private browsing may disable offline installation. */});},{once:true});
}
