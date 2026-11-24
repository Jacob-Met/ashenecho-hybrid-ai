import type { Tactic } from '../types';
import { configured } from '../firebase/config';

interface BrowserSession {prompt:(prompt:string,options:{signal:AbortSignal})=>Promise<string>; destroy:()=>void}
interface BrowserProvider { availability:(options:object)=>Promise<string>; create:(options:object)=>Promise<BrowserSession> }
interface NativeBridge { availability:()=>Promise<boolean>; tactic:(prompt:string)=>Promise<string>; cancel?:()=>Promise<unknown> }
type DeviceWindow = Window & {LanguageModel?:BrowserProvider; HamonNativeAI?:NativeBridge};
const textOptions = { expectedInputs:[{type:'text' as const,languages:['en']}],expectedOutputs:[{type:'text' as const,languages:['en']}] };
export interface Device {source:Exclude<Tactic['source'],'heuristic'>; label:string; prompt:(prompt:string,signal:AbortSignal)=>Promise<string>; dispose:()=>void}
export async function prepareDevice(airplane:()=>boolean, signal:AbortSignal):Promise<Device> {
  if (typeof window === 'undefined') throw new Error('No device model');
  const {HamonNativeAI,LanguageModel} = window as DeviceWindow;
  if (HamonNativeAI && await HamonNativeAI.availability()) {
    signal.throwIfAborted();
    return {source:'native-model',label:'Apple Foundation Models',dispose:()=>{},prompt:async (prompt,signal)=>{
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
    return {source:'browser-model',label:'Chrome on-device · Firebase AI Logic',dispose:()=>{},prompt:async (prompt,signal)=>{
      if ((window as DeviceWindow).LanguageModel !== LanguageModel || await LanguageModel.availability(textOptions) !== 'available') throw new Error('Device model unavailable');
      signal.throwIfAborted();
      const result = await model.generateContent(prompt,{signal});
      if (result.response.inferenceSource !== InferenceSource.ON_DEVICE) throw new Error('Unexpected inference source');
      return result.response.text();
    }};
  }
  const session = await LanguageModel.create({...textOptions,signal});
  return {source:'browser-model',label:'Browser Prompt API',prompt:(prompt,signal)=>session.prompt(prompt,{signal}),dispose:()=>session.destroy()};
}
