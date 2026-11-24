import type { AITelemetry, CombatTrace, Doctrine, GameState, HybridAI, Tactic } from '../types';
import { configured } from '../firebase/config';
import { localDoctrine, snapshotTrace } from './doctrine';
import { prepareDevice, type Device } from './device';
import { callouts, readTactic, tacticPrompt } from './tactic';

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const errorText = (e:unknown) => e instanceof Error ? e.name === 'FirebaseError' ? 'Firebase service unavailable' : e.message.slice(0,100) : 'Service unavailable';

export function createHybridAI(onTactic:(t:Tactic)=>void):HybridAI {
  const telemetry:AITelemetry = {airplane:false,deviceStatus:'Local heuristic',deviceBackend:'heuristic',cloudStatus:'Local director',cloudConfigured:configured,lastLatencyMs:0,tacticCount:0,cloudCalls:0,lastCallout:'',doctrineName:'',lastError:'',modelReady:false};
  const recentRuns:CombatTrace[] = [];
  let device:Device | undefined, preparation:AbortController | undefined, inference:AbortController | undefined, cloud:AbortController | undefined;
  let modelBusy = false, disposed = false, currentRun = -1, nextDecision = 0;
  let attacks = 0, parries = 0, blocks = 0, dodges = 0, greedy = 0;
  const status = () => telemetry.airplane ? 'Airplane · local director' : offline() ? 'Offline · local director' : configured ? 'Cloud director ready' : 'Local director · no Firebase config';
  const cancelCloud = () => {if (cloud) {cloud.abort(); cloud = undefined; telemetry.cloudStatus = status();}};
  const cancelInference = () => {inference?.abort(); inference = undefined;};
  const emit = (kind:Tactic['kind'],source:Tactic['source'],start:number) => {
    const tactic:Tactic = {kind,source,callout:callouts[kind],latencyMs:performance.now()-start};
    telemetry.deviceBackend = source; telemetry.lastLatencyMs = tactic.latencyMs;
    telemetry.lastCallout = tactic.callout; telemetry.tacticCount++; onTactic(tactic);
  };
  function tick(state:GameState) {
    if (disposed || state.phase !== 'combat') return;
    cancelCloud();
    if (state.run !== currentRun) {
      cancelInference(); currentRun = state.run; nextDecision = state.time + 1;
      attacks = parries = blocks = dodges = greedy = 0;
    }
    if (state.time < nextDecision || inference) return;
    nextDecision = state.time + 1.75;
    const started = performance.now();
    const t = state.trace;
    const a = t.attacks-attacks, p = t.parryAttempts-parries, b = t.blocks-blocks, d = t.dodges-dodges, g = t.greedyChains-greedy;
    attacks = t.attacks; parries = t.parryAttempts; blocks = t.blocks; dodges = t.dodges; greedy = t.greedyChains;
    const heuristic = ():Tactic['kind'] => b >= 2 ? 'break-guard' : g > 0 || a >= 3 ? 'punish' : d >= 2 || p >= 2 ? 'feint' : 'wait';
    if (!device || modelBusy) {emit(heuristic(),'heuristic',started); return;}
    const active = device;
    const controller = new AbortController(); inference = controller; modelBusy = true;
    const timeout = setTimeout(() => {if (inference === controller) {
      cancelInference();
      telemetry.deviceStatus = `${active.label} · deadline missed`;
      if (state.phase === 'combat') {const ruleStart = performance.now(); emit(heuristic(),'heuristic',ruleStart);}
    }},120);
    void active.prompt(tacticPrompt(a,p,b,d,g),controller.signal).then(text=>{
      if (controller.signal.aborted || state.phase !== 'combat') return;
      if (performance.now() - started > 120) {
        telemetry.deviceStatus = `${active.label} · deadline missed`;
        const ruleStart = performance.now(); emit(heuristic(),'heuristic',ruleStart); return;
      }
      emit(readTactic(text),active.source,started); telemetry.deviceStatus = active.label;
    }).catch(e=>{
      if (controller.signal.aborted || state.phase !== 'combat') return;
      telemetry.lastError = errorText(e);
      const ruleStart = performance.now(); emit(heuristic(),'heuristic',ruleStart);
    }).finally(()=>{modelBusy = false; clearTimeout(timeout); if (inference === controller) inference = undefined;});
  }
  async function prepare() {
    if (disposed || device || preparation) return;
    const controller = new AbortController(); preparation = controller;
    telemetry.deviceStatus = 'Checking device model';
    try {
      const next = await prepareDevice(()=>telemetry.airplane || offline(),controller.signal);
      if (controller.signal.aborted) {next.dispose(); return;}
      device = next; telemetry.modelReady = true; telemetry.deviceStatus = next.label;
    } catch (e) {if (!controller.signal.aborted) telemetry.deviceStatus = `Local heuristic · ${errorText(e)}`;}
    finally {if (preparation === controller) preparation = undefined;}
  }
  async function endRun(original:CombatTrace):Promise<Doctrine> {
    cancelInference(); cancelCloud();
    const trace = snapshotTrace(original), fallback = localDoctrine(trace), previous = recentRuns.slice();
    recentRuns.push(trace); if (recentRuns.length > 3) recentRuns.shift();
    telemetry.doctrineName = fallback.name;
    if (disposed || telemetry.airplane || offline() || !configured) {telemetry.cloudStatus = status(); return fallback;}
    const controller = new AbortController(); cloud = controller;
    telemetry.cloudStatus = 'Reading run history';
    const timeout = setTimeout(()=>controller.abort('timeout'),9500);
    const aborted = new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error('Director interrupted')),{once:true}));
    try {
      const result = await Promise.race([aborted,import('../firebase/director').then(({requestDoctrine})=>requestDoctrine(trace,previous,controller.signal,()=>{
        telemetry.cloudCalls++; telemetry.cloudStatus = 'Cloud director thinking';
      },message=>{telemetry.lastError = message;}))]);
      telemetry.doctrineName = result.name; telemetry.cloudStatus = 'Cloud doctrine received';
      return result;
    } catch (e) {
      if (cloud === controller) {
        telemetry.cloudStatus = 'Local doctrine · cloud unavailable';
        telemetry.lastError = controller.signal.reason === 'timeout' ? 'Cloud director timed out' : errorText(e);
      }
      return fallback;
    } finally {clearTimeout(timeout); if (cloud === controller) cloud = undefined;}
  }
  function setAirplane(enabled:boolean) {
    telemetry.airplane = enabled;
    if (enabled) {cancelCloud(); if (preparation) {preparation.abort(); preparation = undefined; telemetry.deviceStatus = 'Local heuristic';}}
    telemetry.cloudStatus = status();
  }
  return {telemetry,tick,endRun,setAirplane,prepare,initialize:async()=>{telemetry.cloudStatus = status();},dispose:()=>{
    disposed = true; preparation?.abort(); cancelCloud(); cancelInference(); device?.dispose(); device = undefined;
  }};
}
