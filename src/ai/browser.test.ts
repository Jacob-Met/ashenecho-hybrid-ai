import { expect, test } from 'bun:test';
import { prepareRawBrowser, type BrowserSession } from './browser';

function session() {
  const history:string[]=[];
  return {history,destroys:0,prompt:async (text:string)=>{history.push(text);return 'wait';},destroy(){this.destroys++;}};
}

function deferred<T>() {
  let resolve!:(value:T)=>void, reject!:(reason:Error)=>void;
  const promise=new Promise<T>((yes,no)=>{resolve=yes; reject=no;});
  return {promise,resolve,reject};
}

test('unprompted browser base rotates after six turns and every duel',async()=>{
  const contexts:ReturnType<typeof session>[]=[];
  const base={...session(),clone:async()=>{const next=session(); contexts.push(next); return next;}};
  const lifetime=new AbortController(), device=await prepareRawBrowser({availability:async()=>'available',create:async()=>base},{},lifetime.signal);
  device.beginRun?.();
  for(let n=0;n<7;n++) await device.prompt('turn '+n,new AbortController().signal);
  expect(base.history).toEqual([]); expect(contexts.map(c=>c.history.length)).toEqual([6,1]);
  device.endRun?.(); await Bun.sleep(0); device.beginRun?.();
  await device.prompt('next duel',new AbortController().signal);
  expect(contexts[2].history).toEqual(['next duel']);
  device.dispose(); expect(contexts.map(c=>c.destroys)).toEqual([1,1,1]); expect(base.destroys).toBe(1);
});

test('overlapping clone resets coalesce; stale and late results are destroyed',async()=>{
  const initial=session(), old=session(), last=session();
  const requests:Array<ReturnType<typeof deferred<BrowserSession>>>=[];
  const signals:AbortSignal[]=[];
  const base={...session(),clone:({signal}:{signal:AbortSignal})=>{const next=deferred<BrowserSession>(); requests.push(next); signals.push(signal); return next.promise;}};
  const lifetime=new AbortController();
  const prepare=prepareRawBrowser({availability:async()=>'available',create:async()=>base},{},lifetime.signal);
  await Bun.sleep(0); requests[0].resolve(initial); const device=await prepare;
  device.beginRun?.(); device.endRun?.(); device.beginRun?.(); device.endRun?.();
  expect(requests).toHaveLength(2); expect(signals[1].aborted).toBe(true);
  requests[1].resolve(old); await Bun.sleep(0); expect(requests).toHaveLength(3); expect(old.destroys).toBe(1);
  lifetime.abort(); requests[2].resolve(last); await Bun.sleep(0);
  expect(last.destroys).toBe(1); expect(initial.destroys).toBe(1); expect(base.destroys).toBe(1);
});

test('legacy sessions cap history, refuse new downloads and cancel between-run creation on retry',async()=>{
  let availability='available', creates=0, observed:AbortSignal|undefined;
  const first=session(), late=session(), pending=deferred<BrowserSession>();
  const device=await prepareRawBrowser({availability:async()=>availability,create:async(opts)=>{
    creates++; if(creates===1)return first; observed=(opts as {signal:AbortSignal}).signal; return pending.promise;
  }},{},new AbortController().signal);
  device.beginRun?.(); for(let n=0;n<6;n++) await device.prompt('turn',new AbortController().signal);
  expect(first.destroys).toBe(1); expect(device.fallbackStatus?.()).toContain('context limit'); expect(creates).toBe(1);
  availability='downloadable'; device.endRun?.(); await Bun.sleep(0); expect(creates).toBe(1);
  availability='available'; device.endRun?.(); await Bun.sleep(0); device.beginRun?.();
  expect(observed?.aborted).toBe(true); pending.resolve(late); await Bun.sleep(0);
  expect(late.destroys).toBe(1); expect(device.fallbackStatus?.()).toBeTruthy(); device.dispose();
});

test('initial cloning failure releases the base and a later clone failure is recoverable between duels',async()=>{
  const base={...session(),clone:async()=>{throw Error('denied');}};
  await expect(prepareRawBrowser({availability:async()=>'available',create:async()=>base},{},new AbortController().signal)).rejects.toThrow('Browser context unavailable');
  expect(base.destroys).toBe(1);
  let denied=false;
  const workingBase={...session(),clone:async()=>{if(denied)throw Error('unavailable');return session();}};
  const device=await prepareRawBrowser({availability:async()=>'available',create:async()=>workingBase},{},new AbortController().signal);
  device.beginRun?.(); denied=true; device.endRun?.(); await Bun.sleep(0);
  expect(device.fallbackStatus?.()).toContain('unavailable');
  denied=false;device.endRun?.();await Bun.sleep(0);expect(device.fallbackStatus?.()).toBeUndefined(); device.dispose();
});
