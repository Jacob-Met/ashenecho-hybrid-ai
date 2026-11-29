import type { AITelemetry, CombatTrace, GameInput, GameState, GameUI, PerformanceStats, UIActions } from '../types';
import { preparationLabels, preparationState } from './device-prepare';
import './style.css';

const crest = '<svg class="crest" viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="17" stroke="currentColor" stroke-width="1.4"/><path fill="currentColor" d="M20 5 8 25l7-2 5-9 6 12 7 2-12-23h-1ZM9 29l11-5 11 7-11-3-11 3z"/></svg>';
const arrow = '<svg viewBox="0 0 24 16" fill="none" aria-hidden="true"><path d="M1 8h20m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.4"/></svg>';
const sound = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="waves" d="M15 8c3 2 3 6 0 8m3-11c5 4 5 10 0 14"/><path class="mute" d="m16 9 5 6m0-6-5 6"/></svg>';
const keys = [
  ['W A S D / Arrows', 'Move'], ['J / Left click', 'Strike'], ['K / Right click', 'Deflect · hold to guard'],
  ['Space', 'Dodge'], ['E', 'Deathblow'], ['I / Tab', 'Director telemetry'],
];
const timingBands = ['0–29','30–59','60–89','90–119','120–150'];
type DirectorTelemetry=AITelemetry&{lastQueueDelayMs?:number|null;lastRequestLatencyMs?:number|null};
const fields = [
  ['backend','Hybrid Tactician · device'],['latency','Last decision','From observation to applied decision.'],
  ['queue','Observation wait','Time from observation to model dispatch or local processing.'],
  ['request','Request elapsed','From model dispatch to validated response, failure, or deadline.'],
  ['tactics','Tactical decisions'],['cloud','Director activity'],['calls','Cloud inference calls'],
  ['doctrine','Encounter doctrine'],
  ['cpu','Frame CPU · p95','JavaScript work accumulated between consecutive active scene submissions, including work from deferred callbacks.'],
  ['interval','Frame interval · p95','Elapsed time between consecutive active scene submissions.'],
];
function elapsed(value:number|null|undefined) {
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?value.toFixed(1)+' ms':'—';
}
const actKeys: Record<string, 'attack'|'parry'|'dodge'|'deathblow'> = { KeyJ:'attack', KeyK:'parry', Space:'dodge', KeyE:'deathblow' };
function meter(id: string, label: string) {
  return '<div class="meter '+id+'" role="meter" aria-label="'+label+'" aria-valuemin="0" aria-valuemax="100"><i></i></div>';
}
export function createUI(root: HTMLElement, a: UIActions): GameUI {
  root.dataset.phase = 'title';
  root.innerHTML = `
    <header class="rail"><div class="location">${crest}<span>RAIN TEMPLE</span></div><nav aria-label="Game settings">
      <button id="pause" aria-label="Pause duel">Pause</button><button id="sound" aria-label="Mute sound" aria-pressed="false">${sound}</button>
      <button id="guide" aria-expanded="false" aria-controls="guide-sheet">Controls <kbd>?</kbd></button></nav></header>
    <section class="title-view"><div class="duel-label"><i></i> A duel of echoes</div>
      <h1>Ashen<br><em>Echo</em><span class="title-seal" aria-hidden="true">${crest}</span></h1>
      <p>Face the warden of the rain temple.<br>He reads your habits in combat.<br>Between duels, he rewrites his doctrine.</p>
      <button class="blade-button" id="start">Enter the courtyard ${arrow}</button></section>
    <section class="fight-hud" aria-label="Combat status">
      <div class="boss-hud"><div class="boss-name">The Bell Warden</div>${meter('boss-hp','Boss vitality')}${meter('boss-posture','Boss posture')}<small class="posture-legend">Posture · break to finish</small></div>
      <div class="player-hud"><span class="player-name">The Wanderer</span>${meter('player-hp','Player vitality')}${meter('player-posture','Player posture')}<span class="deflection-cue" hidden>Deflected</span></div>
      <div class="callout" id="callout"></div><div id="finish" hidden><kbd>E</kbd> Deathblow</div>
      <div class="combat-keys"><kbd>J</kbd> Strike <kbd>K</kbd> Deflect <kbd>SPACE</kbd> Dodge</div>
    </section>
    <div class="touch-zone"><div id="stick" aria-label="Movement pad"><i></i></div><div class="touch-attacks">
      <button data-act="dodge">Dodge</button><button data-act="parry">Deflect</button><button data-act="attack">Strike</button><button data-act="deathblow" disabled>Finish</button></div></div>
    <section class="pause-view" hidden><h2>Duel paused</h2><button id="resume" class="blade-button">Resume duel ${arrow}</button></section>
    <section class="end-view"><div class="duel-label" id="end-run"></div><h2 id="end-title"></h2>
      <button class="blade-button" id="retry">Duel again ${arrow}</button><p id="end-lore" aria-live="polite"></p></section>
    <footer class="foot"><button id="director" aria-expanded="false" aria-controls="director-sheet"><i></i><span>Director</span><span id="source"></span><kbd>I</kbd></button><span class="edition">ASHEN ECHO <i></i> TEMPLE DUEL</span></footer>
    <aside class="sheet" id="guide-sheet" hidden><div class="sheet-heading"><h2>Controls</h2><button data-close aria-label="Close controls">×</button></div>
      <dl>${keys.map(([k,v])=>'<div><dt>'+v+'</dt><dd>'+k+'</dd></div>').join('')}</dl>
      <p>Deflect as steel falls. Break the warden’s posture, then close in for a deathblow.</p></aside>
    <aside class="sheet" id="director-sheet" hidden><div class="sheet-heading"><h2>Director</h2><span id="trace-run"></span><button data-close aria-label="Close director">×</button></div>
      <section class="nemesis-route" aria-labelledby="nemesis-title"><h3 id="nemesis-title">Nemesis Director</h3><div id="nemesis-policy"></div><output id="nemesis-source"></output><p id="nemesis-hint"></p></section>
      <dl>${fields.map(([k,v,help])=>'<div><dt'+(help?' title="'+help+'"':'')+'>'+v+'</dt><dd id="t-'+k+'">—</dd></div>').join('')}</dl>
      <dl class="trace-readout">
        <div><dt>Parries landed / attempted</dt><dd id="trace-parries">0 / 0</dd></div>
        <div class="trace-timing"><dt>Time from deflect to impact <small>(ms)</small></dt>
          <dd class="timing-bands">${timingBands.map(label=>'<span><small>'+label+'</small><b>0</b></span>').join('')}</dd></div>
        <div><dt>Dodge bias</dt><dd id="trace-dodges">0 left · 0 right</dd></div></dl>
      <p id="ai-status"></p><p id="ai-error"></p><button class="drawer-action" id="airplane" role="switch" aria-checked="false">Airplane mode <strong id="airplane-val">OFF</strong></button>
      <button class="drawer-action" id="enable" disabled><span id="enable-label">Prepare device model</span> ${arrow}</button></aside>
    <div class="notice" role="status" id="notice" hidden></div>`;
  const find = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const controller = new AbortController(), opts = { signal:controller.signal };
  const input: GameInput = { moveX:0, moveZ:0, attack:false, parry:false, dodge:false, deathblow:false, block:false };
  const held = new Set<string>(), guardFingers = new Set<number>(), mob = matchMedia('(pointer: coarse)');
  const meters = ['.boss-hp','.boss-posture','.player-hp','.player-posture'].map(s=>find(s));
  const runLabel=find('#trace-run'), parryLabel=find('#trace-parries'), dodgeLabel=find('#trace-dodges');
  const binLabels=root.querySelectorAll<HTMLElement>('.timing-bands b');
  const shownBins=new Float64Array(timingBands.length).fill(-1);
  const finishTouch=find<HTMLButtonElement>('[data-act="deathblow"]');
  let shownRun=-1, shownAttempts=-1, shownParries=-1, shownLeft=-1, shownRight=-1;
  const deflectionCue=find('.deflection-cue');
  let deflectionRun=-1, previousParries=0, deflectedUntil=0;
  const endLore=find('#end-lore');
  const nemesisPolicy=find('#nemesis-policy'), nemesisSource=find('#nemesis-source'), nemesisHint=find('#nemesis-hint');
  const doctrineLabels = {local:'Local nemesis',device:'On-device nemesis',cloud:'Cloud nemesis'} as const;
  let endedRun=-1, endedDoctrineId='';
  const shownMeters=new Int16Array(meters.length).fill(-1);
  const [backendRow,decisionRow,queueRow,requestRow,tacticsRow,cloudRow,callsRow,doctrineRow,cpuRow,intervalRow]=fields.map(([key])=>find('#t-'+key));
  const callout = find('#callout'), finish = find('#finish'), notice = find('#notice'), stick = find('#stick'), knob = find('#stick i');
  const finishKey=finish.querySelector('kbd')!,finishLabel=finish.lastChild as Text;
  function syncTouchControls() {
    const touch=mob.matches;
    root.classList.toggle('touch',touch);
    finishKey.hidden=touch;
    finishLabel.data=touch?'Tap Finish':' Deathblow';
  }
  syncTouchControls();
  mob.addEventListener('change',syncTouchControls,opts);
  const source = find('#source'), airplane = find('#airplane'), planeVal = find('#airplane-val'), status = find('#ai-status'), error = find('#ai-error'), enable = find<HTMLButtonElement>('#enable');
  const enableLabel=find('#enable-label');
  const guide = find('#guide'), director = find('#director'), guideSheet = find('#guide-sheet'), directorSheet = find('#director-sheet');
  let latestState:GameState|undefined, latestAI:AITelemetry|undefined, latestPerf:PerformanceStats|undefined;
  let phase = 'title', paused=false, muted=false, timer=0, finger:number|null=null, originX=0, originY=0, joyX=0, joyZ=0, mouseGuard:number|null=null;
  function text(el:HTMLElement, value:string) { if(el.textContent!==value) el.textContent=value; }
  function showTrace(trace:CombatTrace) {
    if(shownRun!==trace.run) {
      shownRun=trace.run;
      text(runLabel,trace.run?'Duel '+String(trace.run).padStart(2,'0'):'Before first duel');
    }
    if(shownAttempts!==trace.parryAttempts||shownParries!==trace.parries) {
      shownAttempts=trace.parryAttempts;shownParries=trace.parries;
      text(parryLabel,shownParries+' / '+shownAttempts);
    }
    if(shownLeft!==trace.dodgeLeft||shownRight!==trace.dodgeRight) {
      shownLeft=trace.dodgeLeft;shownRight=trace.dodgeRight;
      text(dodgeLabel,shownLeft+' left · '+shownRight+' right');
    }
    for(let i=0;i<shownBins.length;i++) {
      const n=trace.parryHistogram[i]??0;
      if(shownBins[i]===n)continue;
      shownBins[i]=n;
      text(binLabels[i],String(n));
      binLabels[i].classList.toggle('populated',n>0);
    }
  }
  function paintEndLore(s:GameState) {
    if(endedRun===s.trace.run&&endedDoctrineId===s.doctrine.id)return;
    endedRun=s.trace.run;
    endedDoctrineId=s.doctrine.id;
    const nextRun=endedRun+1;
    const earned=s.run===endedRun&&(s.doctrine.source==='local'
      ? endedDoctrineId.startsWith('local-'+nextRun+'-')
      : endedDoctrineId===s.doctrine.source+'-'+nextRun);
    endLore.tabIndex=earned?0:-1;
    endLore.scrollTop=0;
    text(endLore,earned?doctrineLabels[s.doctrine.source]+'  /  '+s.doctrine.name+' — '+s.doctrine.lore:s.phase==='dead'?'The warden holds the courtyard.':'The warden yields the courtyard.');
  }
  function paintPreparation(s:GameState,ai:AITelemetry){
    const action=preparationState(s.phase,ai);
    text(enableLabel,preparationLabels[action]);
    enable.disabled=action!=='available';
  }
  function paintDirector(s:GameState,ai:DirectorTelemetry,p:PerformanceStats) {
    showTrace(s.trace);
    const ended=s.phase==='dead'||s.phase==='victory';
    const label={local:'Local rules · no model',device:'ON_DEVICE · Firebase AI Logic',cloud:'IN_CLOUD · Firebase AI Logic'} as const;
    text(nemesisPolicy,ai.airplane?'Airplane mode · local rules':!ai.cloudConfigured?'Local rules · Firebase not configured':navigator.onLine===false?'Offline · local rules':'PREFER_ON_DEVICE · device first, cloud if unavailable');
    text(nemesisSource,(ended?'Next duel: ':'Current duel: ')+label[s.doctrine.source]);
    if(nemesisSource.dataset.source!==s.doctrine.source)nemesisSource.dataset.source=s.doctrine.source;
    text(nemesisHint,ended ? (ai.cloudStatus.startsWith('Preparing')||ai.cloudStatus.endsWith('thinking')?'Wait here for a model result, or retry now with local rules.':'Duel again to play this doctrine.') : 'Finish a duel to adapt the next encounter. Cloud inference never runs during combat.');
    text(backendRow,ai.deviceBackend);
    text(decisionRow,elapsed(ai.tacticCount?ai.lastLatencyMs:null));
    text(queueRow,elapsed(ai.tacticCount?ai.lastQueueDelayMs:null));
    text(requestRow,elapsed(ai.tacticCount?ai.lastRequestLatencyMs:null));
    text(tacticsRow,String(ai.tacticCount));text(cloudRow,ai.cloudStatus);text(callsRow,String(ai.cloudCalls));
    text(doctrineRow,s.doctrine.name);text(cpuRow,p.samples?p.cpuP95.toFixed(2)+' ms':'—');
    text(intervalRow,p.samples?p.frameP95.toFixed(2)+' ms':'—');
    text(status,ai.deviceStatus);text(error,ai.lastError);
    airplane.setAttribute('aria-checked',String(ai.airplane));text(planeVal,ai.airplane?'ON':'OFF');paintPreparation(s,ai);
  }
  function sheet(target?: HTMLElement) {
    if(target===directorSheet&&latestState&&latestAI&&latestPerf)paintDirector(latestState,latestAI,latestPerf);
    guideSheet.hidden=target!==guideSheet;
    directorSheet.hidden=target!==directorSheet;
    guide.setAttribute('aria-expanded', String(!guideSheet.hidden));
    director.setAttribute('aria-expanded', String(!directorSheet.hidden));
  }
  function toggle(target:HTMLElement) { sheet(target.hidden ? target : undefined); }
  find('#start').addEventListener('click',a.onStart,opts);
  find('#retry').addEventListener('click',a.onRetry,opts);
  airplane.addEventListener('click',a.onToggleAirplane,opts);
  enable.addEventListener('click',()=>{
    if(!latestState||!latestAI)return;
    if(preparationState(latestState.phase,latestAI)==='available')a.onEnableAI();
    paintPreparation(latestState,latestAI);
  },opts);
  guide.addEventListener('click',()=>toggle(guideSheet),opts);
  director.addEventListener('click',()=>toggle(directorSheet),opts);
  for(const btn of root.querySelectorAll('[data-close]')) btn.addEventListener('click',()=>{const prior=guideSheet.hidden?director:guide;sheet();prior.focus();},opts);
  const soundBtn=find('#sound');
  soundBtn.addEventListener('click',()=>{muted=!muted; soundBtn.setAttribute('aria-label',muted?'Enable sound':'Mute sound');soundBtn.setAttribute('aria-pressed',String(muted));a.onToggleAudio();},opts);
  function axes() {
    input.moveX=Math.max(-1,Math.min(1,joyX+Number(held.has('KeyD')||held.has('ArrowRight'))-Number(held.has('KeyA')||held.has('ArrowLeft'))));
    input.moveZ=Math.max(-1,Math.min(1,joyZ+Number(held.has('KeyS')||held.has('ArrowDown'))-Number(held.has('KeyW')||held.has('ArrowUp'))));
    input.block=held.has('KeyK')||mouseGuard!==null||guardFingers.size>0;
  }
  function reset() { held.clear();guardFingers.clear();joyX=joyZ=0;mouseGuard=finger=null; knob.style.transform=''; input.attack=input.parry=input.dodge=input.deathblow=false; axes(); }
  const pauseView=find('.pause-view');
  function togglePause() {
    if(phase!=='combat')return;
    paused=!paused;reset();sheet();pauseView.hidden=!paused;
    a.onPause();
    if(paused)find('#resume').focus();
    else if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
  }
  find('#pause').addEventListener('click',togglePause,opts);
  find('#resume').addEventListener('click',togglePause,opts);
  window.addEventListener('blur',reset,opts);
  window.addEventListener('pagehide',reset,opts);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();},opts);
  window.addEventListener('keydown',ev=>{
    if(document.hidden)return;
    const k=ev.code;
    if(k==='Escape'){if(ev.repeat)return;if(!guideSheet.hidden||!directorSheet.hidden)sheet();else togglePause();return;}
    if(!paused&&(k==='KeyI'||(k==='Tab'&&phase==='combat'&&!ev.shiftKey&&(ev.target===document.body||ev.target===document.documentElement))||k==='Slash')){
      ev.preventDefault();
      if(!ev.repeat){toggle(k==='Slash'?guideSheet:directorSheet);if(k==='Tab'&&!directorSheet.hidden)directorSheet.querySelector('button')?.focus();}
      return;
    }
    if(k==='Enter'&&phase==='title'&&!(ev.target instanceof HTMLButtonElement)){a.onStart();return;}
    if(k==='KeyR'&&(phase==='dead'||phase==='victory')&&!ev.repeat){a.onRetry();return;}
    if(phase!=='combat'||paused)return;
    if(k in actKeys || k.startsWith('Arrow') || ['KeyW','KeyA','KeyS','KeyD'].includes(k)){
      if(ev.target instanceof HTMLButtonElement && k==='Space')return;
      ev.preventDefault();
      if(ev.repeat&&!held.has(k))return;
      held.add(k);axes();
      if(!ev.repeat && k in actKeys)input[actKeys[k]]=true;
    }
  },opts);
  window.addEventListener('keyup',ev=>{held.delete(ev.code);axes();},opts);
  const canvas=document.querySelector('canvas');
  canvas?.addEventListener('pointerdown',ev=>{
    if(document.hidden||phase!=='combat'||paused||ev.pointerType==='touch')return;
    if(ev.button===0)input.attack=true;
    if(ev.button===2){mouseGuard=ev.pointerId;input.parry=true;axes();}
  },opts);
  function releaseMouse(ev:PointerEvent) {
    if(ev.pointerId===mouseGuard){mouseGuard=null;axes();}
  }
  window.addEventListener('pointerup',ev=>{if(ev.button===2||!(ev.buttons&2))releaseMouse(ev);},opts);
  window.addEventListener('pointercancel',releaseMouse,opts);
  canvas?.addEventListener('contextmenu',ev=>ev.preventDefault(),opts);
  stick.addEventListener('pointerdown',ev=>{
    if(document.hidden||phase!=='combat'||paused||finger!==null)return;
    finger=ev.pointerId;stick.setPointerCapture(finger);originX=ev.clientX;originY=ev.clientY;
  },opts);
  stick.addEventListener('pointermove',ev=>{
    if(document.hidden||phase!=='combat'||paused||ev.pointerId!==finger)return;
    const x=ev.clientX-originX,y=ev.clientY-originY,d=Math.max(24,Math.hypot(x,y));
    joyX=x/d;joyZ=y/d;knob.style.transform='translate('+joyX*18+'px,'+joyZ*18+'px)';axes();
  },opts);
  stick.addEventListener('lostpointercapture',ev=>{
    if(ev.pointerId!==finger)return;
    finger=null;joyX=joyZ=0;knob.style.transform='';axes();
  },opts);
  for(const btn of root.querySelectorAll<HTMLButtonElement>('[data-act]')){
    const action=btn.dataset.act as 'attack'|'parry'|'dodge'|'deathblow';
    btn.addEventListener('pointerdown',ev=>{
      if(document.hidden||phase!=='combat'||paused)return;
      ev.preventDefault();input[action]=true;
      if(action==='parry'){btn.setPointerCapture(ev.pointerId);guardFingers.add(ev.pointerId);axes();}
    },opts);
    if(action==='parry')btn.addEventListener('lostpointercapture',ev=>{if(guardFingers.delete(ev.pointerId))axes();},opts);
  }
  function showDeflection(s:GameState) {
    if(s.run!==deflectionRun||s.phase!=='combat') {
      deflectionRun=s.run;previousParries=0;deflectedUntil=0;
    }
    if(s.phase==='combat'&&s.trace.parries>previousParries)deflectedUntil=s.time+.75;
    previousParries=s.trace.parries;
    const visible=s.phase==='combat'&&s.time<deflectedUntil;
    if(deflectionCue.hidden===visible)deflectionCue.hidden=!visible;
  }
  function setMeter(index:number,n:number,max:number) {
    const percent=Math.round(Math.min(1,Math.max(0,n/Math.max(1,max)))*100);
    if(shownMeters[index]===percent)return;
    shownMeters[index]=percent;
    const value=String(percent);
    meters[index].setAttribute('aria-valuenow',value);
    meters[index].style.setProperty('--fill',value+'%');
  }
  return {input,
    update(s,ai,p){
      latestState=s;latestAI=ai;latestPerf=p;
      if(phase!==s.phase){
        phase=s.phase;root.dataset.phase=phase;paused=false;pauseView.hidden=true;sheet();reset();
        if(phase==='combat'&&document.activeElement instanceof HTMLElement)document.activeElement.blur();
        if(phase==='dead'||phase==='victory'){
          text(find('#end-run'),'Duel '+String(s.run).padStart(2,'0')+' / '+(phase==='dead'?'Fallen':'Complete'));
          text(find('#end-title'),phase==='dead'?'Steel remembers.':'The bell falls silent.');
        }
      }
      showDeflection(s);
      if(phase==='dead'||phase==='victory')paintEndLore(s);
      if(phase==='combat'){
        setMeter(0,s.boss.hp,s.boss.maxHp);setMeter(1,s.boss.posture,s.boss.maxPosture);
        setMeter(2,s.player.hp,s.player.maxHp);setMeter(3,s.player.posture,s.player.maxPosture);
        text(callout,s.calloutTime>0?s.callout:'');
        const staggered=s.boss.action==='stagger'&&s.boss.stagger>0;
        if(finish.hidden===staggered)finish.hidden=!staggered;
        if(finishTouch.disabled===staggered)finishTouch.disabled=!staggered;
      }
      text(source,ai.deviceBackend==='heuristic'?'Heuristic':ai.deviceBackend==='browser-model'?'Browser model':'Native model');
      if(!directorSheet.hidden)paintDirector(s,ai,p);
    },
    notice(value){text(notice,value);notice.hidden=!value;clearTimeout(timer);if(value)timer=window.setTimeout(()=>notice.hidden=true,2800);},
    destroy(){controller.abort();clearTimeout(timer);root.replaceChildren();},
  };
}
