import type { CombatTrace } from '../types';
import { snapshotTrace } from './doctrine';

const key = 'ashenecho.trace-history.v1';
export const runHistoryLimit = 3;

export function loadHistory(): CombatTrace[] {
  try {
    const saved = window.localStorage.getItem(key);
    if (!saved || saved.length > 16_384) return [];
    const value:unknown = JSON.parse(saved);
    if (!Array.isArray(value)) return [];
    return value.slice(-runHistoryLimit).filter(t=>t && typeof t.run === 'number' && Array.isArray(t.parryHistogram)).map(snapshotTrace);
  } catch {return [];}
}

export function rememberRun(runs:CombatTrace[], trace:CombatTrace) {
  runs.push(trace);
  if (runs.length > runHistoryLimit) runs.shift();
  try {window.localStorage.setItem(key,JSON.stringify(runs));} catch { /* In-memory history remains available. */ }
}
