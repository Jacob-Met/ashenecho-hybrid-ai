import type { CombatTrace, Doctrine } from '../types';

const clamp = (value:number, min:number, max:number) => Math.max(min, Math.min(max, value));
const numeric = (value:unknown):value is number => typeof value === 'number' && Number.isFinite(value);
const prose = (value:unknown, max:number):value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[<>\u0000-\u001f]/.test(value);

// The game records elapsed time from parry input to successful impact in five 30 ms bins.
function parryTiming(trace:CombatTrace):'early-commitment'|'last-moment'|undefined {
  const bins=trace.parryHistogram;
  if (!Array.isArray(bins) || bins.length!==5 || trace.parries<3 || trace.parries>trace.parryAttempts) return;
  let recorded=0;
  for (const count of bins) {
    if (!Number.isSafeInteger(count) || count<0) return;
    recorded+=count;
  }
  if (recorded!==trace.parries) return;
  const threshold=recorded*.75;
  if (bins[3]+bins[4]>=threshold) return 'early-commitment'; // 90–150 ms before impact.
  if (bins[0]+bins[1]>=threshold) return 'last-moment'; // Less than 60 ms before impact.
}

export function localDoctrine(t: CombatTrace): Doctrine {
  const guarded = t.blocks > t.parries + 1;
  const evasive = t.dodges > Math.max(2, t.parryAttempts);
  const precise = t.parries >= 2 && t.parries / Math.max(1, t.parryAttempts) >= 0.5;
  const style = evasive ? 0 : guarded ? 1 : precise ? 2 : t.greedyChains ? 3 : 4;
  const names = ['Reed Cutter','Hollow Bell','Broken Cadence','Third-Stroke Vigil','Cinder Watch'];
  const echoes = ['The reed bends twice. The blade waits at its roots.','Each shield is a bell awaiting its hammer.','The temple keeps the silence between your perfect strokes.','On the third stroke, the courtyard remembers your hand.','The first ash settles where your guard was open.'];
  const doctrine:Doctrine = { id:`local-${t.run + 1}-${style}`, name:names[style], lore:echoes[style],
    aggression:clamp(0.4 + Math.min(8,t.run)*0.035 + (t.greedyChains ? 0.09 : 0),0.32,0.84),
    feintChance:precise ? 0.48 : guarded ? 0.34 : 0.18, comboLength:t.outcome === 'victory' || guarded ? 3 : 2,
    weather:clamp(0.24 + (t.run%4)*0.16,0,1), hazard:clamp(0.12 + style*0.06,0,1),
    weights:{ slash:evasive ? 0.25 : 0.46, thrust:guarded ? 0.58 : 0.26, sweep:evasive ? 0.75 : 0.25 }, source:'local' };
  if (style===3 && t.greedyChains>=2) {
    doctrine.comboLength=3;
    doctrine.lore='You pressed for the third stroke. Now the Warden answers with three.';
  }
  if (style===2) {
    const timing=parryTiming(t);
    if (timing==='early-commitment') {
      doctrine.feintChance=0.54;
      doctrine.lore='You raised your blade before the bell. The Warden holds his stroke a beat longer.';
    } else if (timing==='last-moment') {
      doctrine.weights.slash=0.38;
      doctrine.weights.thrust=0.34;
      doctrine.lore='You waited for the edge. Next time, the Warden leads with the point.';
    }
  }
  return doctrine;
}

export const doctrineSchema = {
  type:'object', required:['name','lore','aggression','feintChance','comboLength','weather','hazard','weights'],
  properties:{ name:{type:'string'}, lore:{type:'string'}, aggression:{type:'number'},feintChance:{type:'number'},comboLength:{type:'integer'},weather:{type:'number'},hazard:{type:'number'},
    weights:{type:'object',required:['slash','thrust','sweep'],properties:{slash:{type:'number'},thrust:{type:'number'},sweep:{type:'number'}}} }
};

export function parseDoctrine(text:string, run:number, source:Exclude<Doctrine['source'],'local'>):Doctrine {
  const d = JSON.parse(text.trim().replace(/^```(?:json)?\s*([\s\S]+?)\s*```$/i,'$1'));
  if (!d || !prose(d.name,48) || !prose(d.lore,160) || !d.weights ||
    ![d.aggression,d.feintChance,d.comboLength,d.weather,d.hazard,d.weights.slash,d.weights.thrust,d.weights.sweep].every(numeric) || !Number.isInteger(d.comboLength)) throw new Error('Invalid director response');
  return {id:`${source}-${run + 1}`,name:d.name.trim(),lore:d.lore.trim(), aggression:clamp(d.aggression,0.2,0.9), feintChance:clamp(d.feintChance,0.05,0.55),comboLength:clamp(d.comboLength,1,4),weather:clamp(d.weather,0,1), hazard:clamp(d.hazard,0,0.8),
    weights:{slash:clamp(d.weights.slash,0.05,1),thrust:clamp(d.weights.thrust,0.05,1),sweep:clamp(d.weights.sweep,0.05,1)},source};
}

export function snapshotTrace(t: CombatTrace):CombatTrace {
  const count = (v:number) => numeric(v) ? clamp(Math.floor(v),0,1_000_000) : 0;
  return {run:count(t.run),duration:count(t.duration),outcome:t.outcome === 'victory' ? 'victory' : 'death',attacks:count(t.attacks),parries:count(t.parries),parryAttempts:count(t.parryAttempts),dodges:count(t.dodges),blocks:count(t.blocks),hitsTaken:count(t.hitsTaken),damageDealt:count(t.damageDealt),dodgeLeft:count(t.dodgeLeft),dodgeRight:count(t.dodgeRight),greedyChains:count(t.greedyChains),parryHistogram:t.parryHistogram.slice(0,32).map(count)};
}
