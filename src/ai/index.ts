import type { AITelemetry, CombatTrace, Doctrine, GameState, HybridAI, Tactic } from '../types';
import { CombatObserver } from './observer';
import { loadHistory, rememberRun } from './history';
import { allowBetweenRunRequests } from '../firebase/transport';
import { configured } from '../firebase/config';
import { localDoctrine, snapshotTrace } from './doctrine';
import { prepareDevice, type Device } from './device';
import { callouts, readTactic, tacticPrompt } from './tactic';

const combatDeadlineMs = 120;
const airplanePreferenceKey = 'ashenecho.airplane.v1';
function loadAirplanePreference(): boolean {
  try {return window.localStorage.getItem(airplanePreferenceKey) === '1';} catch {return false;}
}
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const errorText = (e:unknown) => e instanceof Error ? e.name === 'FirebaseError' ? 'Firebase service unavailable' : e.message.slice(0,100) : 'Service unavailable';

type DecisionTelemetry = AITelemetry & {lastQueueDelayMs:number; lastRequestLatencyMs:number|null};

export function createHybridAI(onTactic:(t:Tactic)=>void):HybridAI & {telemetry:DecisionTelemetry} {
  const telemetry:DecisionTelemetry = {airplane:loadAirplanePreference(),deviceStatus:'Local heuristic',deviceBackend:'heuristic',cloudStatus:'Local director',cloudConfigured:configured,lastLatencyMs:0,lastQueueDelayMs:0,lastRequestLatencyMs:null,tacticCount:0,cloudCalls:0,lastCallout:'',doctrineName:'',lastError:'',modelReady:false};
  const recentRuns = loadHistory();
  let device:Device | undefined, deviceLifetime:AbortController | undefined, preparation:AbortController | undefined, inference:AbortController | undefined, cloud:AbortController | undefined;
  let suspended=false, suspensionEpoch=0;
  // A deadline can close result acceptance before the provider's promise settles.
  // Keep that slot until settlement or explicit destruction of its owning device.
  let settling:AbortController|undefined;
  let disposed = false, inCombat = false, currentRun = -1, resetObservation = false;
  const observer = new CombatObserver();
  const status = () => suspended ? 'Director paused' : telemetry.airplane ? 'Airplane · local director' : offline() ? 'Offline · local director' : configured ? (inCombat ? 'Cloud director · between duels only' : 'Cloud director ready') : 'Local director · no Firebase config';
  const cancelCloud = () => {if (cloud) {cloud.abort(); cloud = undefined; telemetry.cloudStatus = status();}};
  const cancelInference = () => {inference?.abort(); inference = undefined;};
  function releaseDevice() {
    deviceLifetime?.abort(); deviceLifetime = undefined;
    device?.dispose(); device = undefined; settling = undefined; telemetry.modelReady = false;
  }
  function tick(state:GameState) {
    if (disposed || suspended || state.phase !== 'combat') return;
    inCombat = true;
    if (preparation) {
      preparation.abort(); preparation=undefined; telemetry.deviceStatus='Local heuristic · prepare between duels';
    }
    cancelCloud();
    if (state.run !== currentRun) {
      cancelInference(); device?.beginRun?.(); currentRun = state.run;
      telemetry.cloudStatus=status();
      observer.reset(state.trace,state.time,true); resetObservation=false;
    } else if (resetObservation) {
      observer.reset(state.trace,state.time,false); resetObservation=false;
    }
    if (!observer.poll(state.trace,state.time) || inference) return;
    dispatch(state);
  }
  function dispatch(state:GameState) {
    const sample=observer.take(state.time);
    const admitted=performance.now();
    function apply(kind:Tactic['kind'], source:Tactic['source'], dispatched:number, requestMs:number|null) {
      const tactic:Tactic={kind,source,callout:callouts[kind],latencyMs:performance.now()-sample.observedAt};
      telemetry.deviceBackend=source; telemetry.lastLatencyMs=tactic.latencyMs;
      telemetry.lastQueueDelayMs=dispatched-sample.observedAt; telemetry.lastRequestLatencyMs=requestMs;
      telemetry.lastCallout=tactic.callout; telemetry.tacticCount++; onTactic(tactic);
    }
    const waiting = device?.fallbackStatus?.();
    if (waiting) telemetry.deviceStatus = waiting;
    if (!sample.active || !device || settling || waiting) {apply(sample.kind,'heuristic',admitted,null); return;}
    const active = device;
    const controller = new AbortController(); inference = controller; settling = controller;
    const prompt=tacticPrompt(sample.attacks,sample.parries,sample.blocks,sample.dodges,sample.greedyChains,sample.kind);
    const started=performance.now();
    const timeout = setTimeout(() => {if (inference === controller) {
      const requestMs=performance.now()-started;
      cancelInference();
      telemetry.deviceStatus = `${active.label} · deadline missed`;
      if (state.phase === 'combat') apply(sample.kind,'heuristic',started,requestMs);
    }},combatDeadlineMs);
    void active.prompt(prompt,controller.signal).then(text=>{
      if (controller.signal.aborted || state.phase !== 'combat') return;
      const kind = readTactic(text);
      const finished = performance.now();
      if (finished - started <= combatDeadlineMs) {
        apply(kind,active.source,started,finished-started); telemetry.deviceStatus = active.label;
      } else {
        telemetry.deviceStatus = `${active.label} · deadline missed`;
        apply(sample.kind,'heuristic',started,finished-started);
      }
    }).catch(e=>{
      if (controller.signal.aborted || state.phase !== 'combat') return;
      const requestMs=performance.now()-started;
      telemetry.lastError = errorText(e);
      releaseDevice(); telemetry.deviceStatus = 'Local heuristic · enable device to retry';
      apply(sample.kind,'heuristic',started,requestMs);
    }).finally(()=>{
      clearTimeout(timeout);
      if (settling === controller) settling = undefined;
      if (inference === controller) inference = undefined;
    });
  }
  async function prepare() {
    if (disposed || suspended || preparation || (device && telemetry.modelReady)) return;
    if (inCombat) {telemetry.deviceStatus='Local heuristic · prepare between duels'; return;}
    // Explicitly recover a failed browser replacement only in a preparation window.
    if (device) releaseDevice();
    const controller = new AbortController(); preparation = controller;
    telemetry.deviceStatus = 'Checking device model';
    try {
      const next = await prepareDevice(()=>telemetry.airplane || offline(),controller.signal,ready=>{
        if (deviceLifetime!==controller || controller.signal.aborted || !device) return;
        telemetry.modelReady=ready;
        telemetry.deviceStatus=ready ? device.label : 'Local heuristic · browser context unavailable';
      });
      if (controller.signal.aborted) {next.dispose(); return;}
      device = next; deviceLifetime = controller; telemetry.modelReady = true; telemetry.deviceStatus = next.label;
    } catch (e) {if (!controller.signal.aborted) telemetry.deviceStatus = `Local heuristic · ${errorText(e)}`;}
    finally {if (preparation === controller) preparation = undefined;}
  }
  async function endRun(original:CombatTrace):Promise<Doctrine> {
    if (suspended) throw new DOMException('Director suspended','AbortError');
    const epoch = suspensionEpoch;
    inCombat = false; cancelInference(); device?.endRun?.(); cancelCloud();
    const trace = snapshotTrace(original), fallback = localDoctrine(trace), previous = recentRuns.slice();
    if (disposed) return fallback;
    rememberRun(recentRuns,trace);
    telemetry.doctrineName = fallback.name;
    telemetry.lastError = '';
    if (telemetry.airplane || offline() || !configured) {telemetry.cloudStatus = status(); return fallback;}
    const controller = new AbortController(); cloud = controller;
    telemetry.cloudStatus = 'Preparing director · local doctrine ready';
    const timeout = setTimeout(()=>controller.abort('timeout'),45000);
    const aborted = new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error('Director interrupted')),{once:true}));
    try {
      allowBetweenRunRequests(controller.signal,()=>{
        telemetry.cloudCalls++; telemetry.cloudStatus = 'Cloud director thinking';
      });
      const result = await Promise.race([aborted,import('../firebase/director').then(({requestDoctrine})=>requestDoctrine(trace,previous,controller.signal,
        message=>{if(epoch===suspensionEpoch && !controller.signal.aborted) telemetry.lastError = message;}))]);
      if(epoch!==suspensionEpoch || disposed) throw new DOMException('Director interrupted','AbortError');
      telemetry.doctrineName = result.name; telemetry.cloudStatus = result.source==='device' ? 'On-device doctrine received' : 'Cloud doctrine received';
      return result;
    } catch (e) {
      if(epoch!==suspensionEpoch || disposed) throw new DOMException('Director interrupted','AbortError');
      if (cloud === controller) {
        telemetry.cloudStatus = 'Local doctrine · model unavailable';
        telemetry.lastError = controller.signal.reason === 'timeout' ? 'Cloud director timed out' : errorText(e);
      }
      return fallback;
    } finally {
      clearTimeout(timeout);
      // Keep completed-run background writes inside this boundary until retry, airplane, or disposal.
      if (controller.signal.aborted && cloud === controller) cloud = undefined;
    }
  }
  function setSuspended(enabled:boolean) {
    if (disposed || suspended===enabled) return;
    suspended=enabled;
    if (enabled) {
      suspensionEpoch++; resetObservation=true;
      preparation?.abort(); preparation=undefined;
      const hadActivePrompt=settling!==undefined;
      cancelCloud(); cancelInference();
      if (device?.park && !device.park(hadActivePrompt)) releaseDevice();
    }
    telemetry.cloudStatus=status();
    telemetry.deviceStatus=enabled ? 'Tactician paused' : device?.label ?? 'Local heuristic';
  }
  function setAirplane(enabled:boolean) {
    telemetry.airplane = enabled;
    if (enabled) {cancelCloud(); if (preparation) {preparation.abort(); preparation = undefined; telemetry.deviceStatus = 'Local heuristic';}}
    telemetry.cloudStatus = status();
    try {window.localStorage.setItem(airplanePreferenceKey, enabled ? '1' : '0');} catch { /* The switch still applies for this session. */ }
  }
  return {telemetry,tick,endRun,setAirplane,setSuspended,prepare,initialize:async()=>{telemetry.cloudStatus = status();},dispose:()=>{
    disposed = true; preparation?.abort(); cancelCloud(); cancelInference(); releaseDevice(); telemetry.deviceStatus = 'Local heuristic';
  }};
}
