import type { Device } from './device';

export interface NativeBridge {
  availability:()=>Promise<boolean>;
  acquire?:(owner:string)=>Promise<boolean>;
  release?:(owner:string)=>Promise<unknown>;
  prime?:(lead:boolean,owner?:string)=>Promise<boolean>;
  tactic:(prompt:string,owner?:string)=>Promise<string>;
  cancel?:(owner?:string)=>Promise<unknown>;
  reset?:(owner?:string)=>Promise<unknown>;
}

// Older bundled bridges lack native owner validation. Only their current JS owner
// may post a cancellation/reset, and aborted preparation releases exactly once.
const owners=new WeakMap<NativeBridge,string>();
export async function prepareNative(bridge:NativeBridge,lifetime:AbortSignal):Promise<Device> {
  lifetime.throwIfAborted();
  const owner=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
  const scoped=Boolean(bridge.acquire && bridge.release);
  const token=scoped ? owner : undefined;
  let released=false;
  const current=()=>!released && owners.get(bridge)===owner;
  const assertCurrent=()=>{if(!current()) throw new DOMException('Native session replaced','AbortError');};
  function release() {
    if(released)return;
    const wasCurrent=current(); released=true;
    lifetime.removeEventListener('abort',release);
    if(wasCurrent)owners.delete(bridge);
    if(scoped)void bridge.release!(owner).catch(()=>{});
    else if(wasCurrent)void bridge.reset?.().catch(()=>{});
  }
  const reset=()=>{if(current())void bridge.reset?.(token).catch(()=>{});};
  owners.set(bridge,owner);
  lifetime.addEventListener('abort',release,{once:true});
  try {
    if(scoped && !(await bridge.acquire!(owner))) throw new Error('Native model unavailable');
    assertCurrent();
    if(bridge.prime && !(await bridge.prime(false,token))) throw new Error('Native model unavailable');
    assertCurrent();
    return {source:'native-model',label:'Apple Foundation Models',dispose:release,endRun:reset,park:()=>{reset();return true;},
      beginRun:()=>{if(current())void bridge.prime?.(false,token).catch(()=>{});},prompt:async(prompt,signal)=>{
        assertCurrent(); signal.throwIfAborted();
        const cancel=()=>{if(current())void bridge.cancel?.(token).catch(()=>{});};
        signal.addEventListener('abort',cancel,{once:true});
        try {const text=await bridge.tactic(prompt,token);assertCurrent();signal.throwIfAborted();return text;}
        finally {signal.removeEventListener('abort',cancel);}
      }};
  } catch(e) {release();throw e;}
}
