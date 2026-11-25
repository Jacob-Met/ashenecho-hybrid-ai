import type { Device } from './device';

export interface BrowserSession {
  prompt:(prompt:string,options:{signal:AbortSignal})=>Promise<string>;
  clone?:(options:{signal:AbortSignal})=>Promise<BrowserSession>;
  destroy:()=>void;
}
export interface BrowserProvider {
  availability:(options:object)=>Promise<string>;
  create:(options:object)=>Promise<BrowserSession>;
}
const promptLimit = 6;

export async function prepareRawBrowser(provider:BrowserProvider,options:object,lifetime:AbortSignal,onReplacement?:(ready:boolean)=>void):Promise<Device> {
  const first = await provider.create({...options,signal:lifetime});
  if (lifetime.aborted) {first.destroy(); lifetime.throwIfAborted();}
  // A clone starts with the base's transcript. Never prompt the retained base.
  const base = typeof first.clone === 'function' ? first : undefined;
  let working = base ? undefined : first;
  let pending:AbortController|undefined;
  let prompts=0, generation=0, inCombat=false, disposed=false, retryReplacement=false;
  let interruptPrompt:(()=>void)|undefined;
  let waiting = 'Local heuristic · preparing browser context';

  function clearWorking() {
    generation++; pending?.abort();
    working?.destroy(); working=undefined; prompts=0;
    // A provider may leave a destroyed session’s promise pending. Retire our
    // caller with the session so an independent replacement can accept a prompt.
    interruptPrompt?.(); interruptPrompt=undefined;
  }
  function dispose() {
    if (disposed) return;
    disposed=true; lifetime.removeEventListener('abort',dispose);
    clearWorking(); base?.destroy();
  }
  lifetime.addEventListener('abort',dispose,{once:true});

  async function replace() {
    if (disposed || working || (!base && inCombat)) return;
    if (pending) {retryReplacement=true; return;}
    const owner=generation, controller=new AbortController(); pending=controller;
    waiting='Local heuristic · preparing browser context';
    try {
      let next:BrowserSession;
      if (base?.clone) next=await base.clone({signal:controller.signal});
      else {
        if (await provider.availability(options) !== 'available') throw new Error('Model not installed');
        controller.signal.throwIfAborted();
        next=await provider.create({...options,signal:controller.signal});
      }
      if (owner!==generation || controller.signal.aborted) next.destroy();
      else {working=next; onReplacement?.(true);}
    } catch {
      if (owner===generation) {
        waiting='Local heuristic · browser context unavailable';
        if (!retryReplacement) onReplacement?.(false);
      }
    } finally {
      pending=undefined;
      if (retryReplacement) {retryReplacement=false; void replace();}
    }
  }
  await replace();
  if (!working) {dispose(); lifetime.throwIfAborted(); throw new Error('Browser context unavailable');}

  return {source:'browser-model',label:'Browser Prompt API',dispose,
    fallbackStatus:()=>working ? undefined : waiting,
    // A pending context or prompt can still alter its transcript after suspension.
    park:()=>Boolean(working && !pending && !interruptPrompt),
    beginRun:()=>{
      // A ready context prepared between duels can be used immediately. A legacy
      // create still in flight is canceled before combat can begin.
      if (inCombat || (!base && pending)) clearWorking();
      inCombat=true;
      if (base && !working) void replace();
      if (!base && !working) waiting='Local heuristic · awaiting the next preparation window';
    },
    endRun:()=>{inCombat=false; clearWorking(); void replace();},
    prompt:async (prompt,signal)=>{
      const session=working;
      if (!session || disposed) throw new Error('Browser context unavailable');
      prompts++;
      try {
        return await new Promise<string>((resolve,reject)=>{
          interruptPrompt=()=>reject(new DOMException('Browser context retired','AbortError'));
          session.prompt(prompt,{signal}).then(resolve,reject);
        });
      } finally {
        if (working===session) interruptPrompt=undefined;
        if (working===session && prompts>=promptLimit) {
          clearWorking(); waiting='Local heuristic · browser context limit';
          if (base) void replace();
        }
      }
    }};
}
