import type { CombatTrace, Tactic } from '../types';

type Habit = Exclude<Tactic['kind'], 'wait'>;
interface Observation {
  attacks:number;
  parries:number;
  blocks:number;
  dodges:number;
  greedyChains:number;
  kind:Tactic['kind'];
  observedAt:number;
  active:boolean;
}
const historySeconds = 1.6;
// A chained feinted sweep includes active, recovery, the combo gap, and windup.
const blockPairSeconds = 2.2;
const minDecisionGap = 1.25;
const repeatGap = 2.5;
const heartbeatSeconds = 4;

/** One per AI instance. Polling an unchanged simulation step allocates nothing. */
export class CombatObserver {
  private attacks = 0;
  private parries = 0;
  private blocks = 0;
  private dodges = 0;
  private greedy = 0;
  private attackCount = 0;
  private parryCount = 0;
  private blockCount = 0;
  private dodgeCount = 0;
  private greedyCount = 0;
  private lastAttack = -Infinity;
  private priorAttack = -Infinity;
  private lastParry = -Infinity;
  private lastBlock = -Infinity;
  private lastDodge = -Infinity;
  private lastDecision = -Infinity;
  private heartbeat = 0;
  private lastKind:Tactic['kind'] = 'wait';
  private pending:Habit|undefined;
  private evidenceTime = 0;
  private observedAt = 0;

  reset(trace:CombatTrace, time:number, includeCurrent:boolean) {
    this.attacks = trace.attacks;
    this.parries = trace.parryAttempts;
    this.blocks = trace.blocks;
    this.dodges = trace.dodges;
    this.greedy = trace.greedyChains;
    this.attackCount = includeCurrent ? this.attacks : 0;
    this.parryCount = includeCurrent ? this.parries : 0;
    this.blockCount = includeCurrent ? this.blocks : 0;
    this.dodgeCount = includeCurrent ? this.dodges : 0;
    this.greedyCount = includeCurrent ? this.greedy : 0;
    this.lastAttack = this.priorAttack = this.lastParry = this.lastBlock = this.lastDodge = this.lastDecision = -Infinity;
    this.pending = undefined;
    this.lastKind = 'wait';
    this.heartbeat = time + 1;
  }

  poll(trace:CombatTrace, time:number):boolean {
    if (trace.attacks !== this.attacks || trace.parryAttempts !== this.parries || trace.blocks !== this.blocks ||
        trace.dodges !== this.dodges || trace.greedyChains !== this.greedy) {
      const attacks = trace.attacks - this.attacks;
      const parries = trace.parryAttempts - this.parries;
      const blocks = trace.blocks - this.blocks;
      const dodges = trace.dodges - this.dodges;
      const greedy = trace.greedyChains - this.greedy;
      const blockPair = blocks > 0 && (blocks >= 2 || time - this.lastBlock <= blockPairSeconds);
      const thirdAttack = attacks > 0 && (attacks >= 3 || (attacks === 2 && time - this.lastAttack <= historySeconds) || time - this.priorAttack <= historySeconds);
      const parryPair = parries > 0 && (parries >= 2 || time - this.lastParry <= historySeconds);
      const dodgePair = dodges > 0 && (dodges >= 2 || time - this.lastDodge <= historySeconds);
      let kind:Habit|undefined;
      if (blockPair) kind = 'break-guard';
      else if (greedy > 0 || thirdAttack) kind = 'punish';
      else if (parryPair || dodgePair) kind = 'feint';

      if (attacks > 0) {
        this.priorAttack = attacks >= 2 ? time : this.lastAttack;
        this.lastAttack = time;
      }
      if (parries > 0) this.lastParry = time;
      if (blocks > 0) this.lastBlock = time;
      if (dodges > 0) this.lastDodge = time;
      this.attackCount += attacks; this.attacks = trace.attacks;
      this.parryCount += parries; this.parries = trace.parryAttempts;
      this.blockCount += blocks; this.blocks = trace.blocks;
      this.dodgeCount += dodges; this.dodges = trace.dodges;
      this.greedyCount += greedy; this.greedy = trace.greedyChains;
      if (kind) {
        if (this.pending !== kind || time - this.evidenceTime > historySeconds) this.observedAt = performance.now();
        this.pending = kind;
        this.evidenceTime = time;
      }
    }
    if (this.pending && time - this.evidenceTime > historySeconds) this.pending = undefined;
    const since = time - this.lastDecision;
    if (this.pending && since >= (this.pending === this.lastKind ? repeatGap : minDecisionGap)) return true;
    return time >= this.heartbeat && since >= minDecisionGap;
  }

  take(time:number):Observation {
    const kind = this.pending ?? 'wait';
    const sample:Observation = {
      attacks:this.attackCount, parries:this.parryCount, blocks:this.blockCount, dodges:this.dodgeCount, greedyChains:this.greedyCount,
      kind, observedAt:this.pending ? this.observedAt : performance.now(),
      active:Boolean(this.attackCount || this.parryCount || this.blockCount || this.dodgeCount || this.greedyCount || this.pending)
    };
    this.lastDecision = time;
    this.lastKind = kind;
    this.heartbeat = time + heartbeatSeconds;
    this.pending = undefined;
    this.attackCount = this.parryCount = this.blockCount = this.dodgeCount = this.greedyCount = 0;
    return sample;
  }
}
