import type { Tactic } from '../types';

export const callouts:Record<Tactic['kind'],string> = {feint:'Strike the empty air',punish:'Greed leaves you open','break-guard':'Even stone must yield',wait:'Hear the still bell'};
export function readTactic(text:string):Tactic['kind'] {
  const value = text.trim().toLowerCase();
  if (value === 'feint' || value === 'punish' || value === 'break-guard' || value === 'wait') return value;
  throw new Error('Unrecognized device tactic');
}
export const tacticPrompt = (attacks:number, parries:number, blocks:number, dodges:number, greedy:number,candidate:Tactic['kind']) => `Choose a counter in a fictional sword duel. Frequent parries or dodges: feint. Frequent blocks: break-guard. Greedy attacks: punish. Otherwise wait. Reply with exactly one token: feint, punish, break-guard, or wait. The rolling action window suggests ${candidate}. Recent actions: attacks=${attacks}, parries=${parries}, blocks=${blocks}, dodges=${dodges}, greedy=${greedy}.`;
