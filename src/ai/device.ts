import { prepareRawBrowser, type BrowserProvider } from './browser';
import type { Tactic } from '../types';
import { configured } from '../firebase/config';

interface NativeBridge { availability:()=>Promise<boolean>; tactic:(prompt:string)=>Promise<string>; cancel?:()=>Promise<unknown>; prime?:(lead:boolean)=>Promise<boolean>; reset?:()=>Promise<unknown> }
type DeviceWindow = Window & {LanguageModel?:BrowserProvider; HamonNativeAI?:NativeBridge};
const textOptions = { expectedInputs:[{type:'text' as const,languages:['en']}],expectedOutputs:[{type:'text' as const,languages:['en']}] };
export interface Device {source:Exclude<Tactic['source'],'heuristic'>; label:string; prompt:(prompt:string,signal:AbortSignal)=>Promise<string>; dispose:()=>void; beginRun?:()=>void; endRun?:()=>void; fallbackStatus?:()=>string|undefined; park?:(hadActivePrompt:boolean)=>boolean}
export async function prepareDevice(airplane:()=>boolean, signal:AbortSignal):Promise<Device> {
  if (typeof window === 'undefined') throw new Error('No device model');
  const {HamonNativeAI,LanguageModel} = window as DeviceWindow;
  if (HamonNativeAI && await HamonNativeAI.availability()) {
    signal.throwIfAborted();
    const reset = () => {void HamonNativeAI.reset?.().catch(()=>{});};
    if (HamonNativeAI.prime && !(await HamonNativeAI.prime(false))) throw new Error('Native model unavailable');
    if (signal.aborted) {reset(); signal.throwIfAborted();}
    return {source:'native-model',label:'Apple Foundation Models',dispose:reset,endRun:reset,park:()=>{reset();return true;},
      beginRun:()=>{void HamonNativeAI.prime?.(true).catch(()=>{});},prompt:async (prompt,signal)=>{
      const cancel = () => {void HamonNativeAI.cancel?.().catch(()=>{});};
      signal.throwIfAborted();
      signal.addEventListener('abort',cancel,{once:true});
      try {return await HamonNativeAI.tactic(prompt);} finally {signal.removeEventListener('abort',cancel);}
    }};
  }
  if (!LanguageModel?.availability || !LanguageModel.create) throw new Error('No device model');
  const status = await LanguageModel.availability(textOptions);
  signal.throwIfAborted();
  if (status !== 'available' && (airplane() || !['downloadable','downloading'].includes(status))) throw new Error('No installed device model');
  if (configured) {
    const [{gameAI},{getGenerativeModel,InferenceMode,InferenceSource}] = await Promise.all([import('../firebase/app'),import('firebase/ai')]);
    signal.throwIfAborted();
    if ((window as DeviceWindow).LanguageModel !== LanguageModel) throw new Error('Browser model changed');
    if (airplane() && status !== 'available') throw new Error('Model download paused');
    const model = getGenerativeModel(gameAI(true), {mode:InferenceMode.ONLY_ON_DEVICE,onDeviceParams:{createOptions:{...textOptions,signal}}});
    await model.initializeDeviceModel();
    return {source:'browser-model',label:'Chrome on-device · Firebase AI Logic',dispose:()=>{},park:active=>!active,prompt:async (prompt,signal)=>{
      if ((window as DeviceWindow).LanguageModel !== LanguageModel || await LanguageModel.availability(textOptions) !== 'available') throw new Error('Device model unavailable');
      signal.throwIfAborted();
      const result = await model.generateContent(prompt,{signal});
      if (result.response.inferenceSource !== InferenceSource.ON_DEVICE) throw new Error('Unexpected inference source');
      return result.response.text();
    }};
  }
  return prepareRawBrowser(LanguageModel,textOptions,signal);
}
