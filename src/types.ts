/** Stable cross-module contract. Mutable records are allocated once, never per frame. */
export type Phase = 'title' | 'combat' | 'dead' | 'victory';
export interface GameInput { moveX:number; moveZ:number; attack:boolean; parry:boolean; dodge:boolean; deathblow:boolean; block:boolean }
export interface Fighter { x:number; z:number; angle:number; hp:number; maxHp:number; posture:number; maxPosture:number; action:string; actionTime:number; invulnerable:number }
export interface Boss extends Fighter { windup:number; attackType:string; phase:number; stagger:number }
/** bossPostureGained is actual capped Warden posture gained from landed player attacks and blade parries; legacy traces omit it. */
export interface CombatTrace { run:number; duration:number; outcome:'death'|'victory'; attacks:number; parries:number; parryAttempts:number; dodges:number; blocks:number; hitsTaken:number; damageDealt:number; dodgeLeft:number; dodgeRight:number; greedyChains:number; parryHistogram:number[]; bossPostureGained?:number }
export interface Doctrine { id:string; name:string; lore:string; aggression:number; feintChance:number; comboLength:number; weather:number; hazard:number; weights:{slash:number;thrust:number;sweep:number}; source:'local'|'cloud' }
export interface Tactic { kind:'feint'|'punish'|'break-guard'|'wait'; callout:string; source:'heuristic'|'browser-model'|'native-model'; latencyMs:number }
export interface GameState { phase:Phase; time:number; run:number; player:Fighter; boss:Boss; trace:CombatTrace; doctrine:Doctrine; hitstop:number; shake:number; flash:number; callout:string; calloutTime:number; combo:number; kills:number }
export type GameEvent = 'start'|'attack'|'parry'|'block'|'dodge'|'hit'|'boss-hit'|'posture-break'|'deathblow'|'death'|'victory'|'bell';
export type EventHandler = (event:GameEvent,x:number,z:number,power:number)=>void;
export interface Game { state:GameState; step:(dt:number,input:GameInput)=>void; start:()=>void; retry:()=>void; applyDoctrine:(d:Doctrine)=>void; applyTactic:(t:Tactic)=>void; setEventHandler:(handler:EventHandler)=>void }
export interface RenderStats { drawCalls:number; triangles:number; renderer:string; width:number; height:number; errorCount:number; submissionLimit?:number; pendingQueries?:number; deferredFrames?:number }
export interface Renderer { stats:RenderStats; render:(state:GameState,dt:number,forceShadow?:boolean)=>boolean; clearTransientFeedback:(state:GameState)=>void; resize:()=>void; dispose:()=>void }
export interface PerformanceStats { fps:number; frameMs:number; cpuMs:number; cpuP95:number; frameP95:number; drawCalls:number; renderer:string; samples:number }
export interface AITelemetry { airplane:boolean; deviceStatus:string; deviceBackend:'heuristic'|'browser-model'|'native-model'; cloudStatus:string; cloudConfigured:boolean; lastLatencyMs:number; lastQueueDelayMs?:number; lastRequestLatencyMs?:number|null; tacticCount:number; cloudCalls:number; lastCallout:string; doctrineName:string; lastError:string; modelReady:boolean }
export interface HybridAI { telemetry:AITelemetry; initialize:()=>Promise<void>; prepare:()=>Promise<void>; tick:(state:GameState)=>void; endRun:(trace:CombatTrace)=>Promise<Doctrine>; setAirplane:(enabled:boolean)=>void; setSuspended:(enabled:boolean)=>void; dispose:()=>void }
export interface UIActions { onStart:()=>void; onRetry:()=>void; onToggleAirplane:()=>void; onToggleAudio:()=>void; onEnableAI:()=>void; onPause:()=>void }
export interface GameUI { input:GameInput; update:(state:GameState,ai:AITelemetry,perf:PerformanceStats)=>void; notice:(text:string)=>void; destroy:()=>void }
export interface GameAudio { unlock:()=>Promise<void>; resumeIfUnlocked:()=>Promise<void>; event:EventHandler; update:(state:GameState)=>void; setMuted:(muted:boolean)=>void; dispose:()=>void }
