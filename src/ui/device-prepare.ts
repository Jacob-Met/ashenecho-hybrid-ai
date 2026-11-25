import type { AITelemetry, Phase } from '../types';
import type { BrowserProvider } from '../ai/browser';
import type { NativeBridge } from '../ai/native';

type ModelHost={
  LanguageModel?:Partial<BrowserProvider>;
  HamonNativeAI?:Partial<NativeBridge>;
};
export const preparationLabels={
  available:'Prepare device model', ready:'Device model prepared', checking:'Checking device model…',
  unsupported:'Device model API unavailable', combat:'Prepare between duels', suspended:'Preparation paused',
} as const;

export function preparationState(phase:Phase,ai:Pick<AITelemetry,'modelReady'|'deviceStatus'>,host:ModelHost=window as ModelHost):keyof typeof preparationLabels {
  if(ai.modelReady)return 'ready';
  if(ai.deviceStatus==='Checking device model')return 'checking';
  const browser=host.LanguageModel,native=host.HamonNativeAI;
  const exposed=(typeof browser?.availability==='function'&&typeof browser.create==='function')
    ||(typeof native?.availability==='function'&&typeof native.tactic==='function');
  if(!exposed)return 'unsupported';
  if(phase==='combat')return 'combat';
  if(ai.deviceStatus==='Tactician paused')return 'suspended';
  return 'available';
}
