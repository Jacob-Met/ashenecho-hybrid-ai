import { rename } from 'node:fs/promises';

export function deadlineMs(value,label) {
  const ms=Number(value);
  if(!Number.isSafeInteger(ms)||ms<1||ms>2_147_483_647)throw new Error(label+' must be a positive timer duration in milliseconds');
  return ms;
}

// Host timers keep running when the renderer stops answering CDP or requesting frames.
export function supervise({stageMs,globalMs,heartbeatMs,onDeadline,onHeartbeat}) {
  let stageTimer;
  let stopped=false;
  function enterStage() {
    if(stopped)return;
    clearTimeout(stageTimer);
    stageTimer=setTimeout(()=>onDeadline('stage',stageMs),stageMs);
  }
  const globalTimer=setTimeout(()=>onDeadline('global',globalMs),globalMs);
  const heartbeat=setInterval(onHeartbeat,heartbeatMs);
  enterStage();
  return {enterStage,stop() {
    stopped=true;
    clearInterval(heartbeat);
    clearTimeout(globalTimer);
    clearTimeout(stageTimer);
  }};
}

export async function writeAtomic(path,runId,serialized) {
  const temporary=path+'.'+runId+'.tmp';
  await Bun.write(temporary,serialized);
  await rename(temporary,path);
}

// Serialize at submission so later mutations cannot change an earlier receipt.
export function checkpointWriter(write) {
  let tail=Promise.resolve();
  let stopped=false;
  return {
    enqueue(data) {
      if(stopped)return tail;
      const serialized=JSON.stringify(data,null,2)+'\n';
      tail=tail.then(()=>write(serialized));
      return tail;
    },
    close() {stopped=true;return tail;},
  };
}
