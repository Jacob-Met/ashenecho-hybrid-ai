import { expect,test } from 'bun:test';
import { mkdtemp,readFile,readdir,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkpointWriter,deadlineMs,supervise,writeAtomic } from './verify-supervision.mjs';

test('host heartbeats and stage deadline continue while the renderer never answers',async()=>{
  const deadline=Promise.withResolvers();
  let beats=0;
  const timer=supervise({stageMs:35,globalMs:1500,heartbeatMs:5,
    onHeartbeat:()=>{beats++;},onDeadline:deadline.resolve});
  try {
    expect(await Promise.race([new Promise(()=>{}),deadline.promise])).toBe('stage');
    expect(beats).toBeGreaterThan(0);
  } finally {timer.stop();}
});

test('changing stages cannot extend the global deadline',async()=>{
  const deadline=Promise.withResolvers();
  const timer=supervise({stageMs:500,globalMs:35,heartbeatMs:5,
    onHeartbeat:()=>timer.enterStage(),onDeadline:deadline.resolve});
  try {expect(await deadline.promise).toBe('global');}
  finally {timer.stop();}
});

test('queued checkpoints keep their submission values, publish atomically and drain before closing',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ashen-progress-'));
  const path=join(dir,'progress.json');
  const gate=Promise.withResolvers();
  const observed=[];
  const writer=checkpointWriter(async receipt=>{
    await gate.promise;
    await writeAtomic(path,'unit',receipt);
    observed.push(JSON.parse(await readFile(path,'utf8')).sequence);
  });
  try {
    const record={sequence:1};
    const first=writer.enqueue(record);
    record.sequence=2;
    const second=writer.enqueue(record);
    const drained=writer.close();
    record.sequence=3;
    const late=writer.enqueue(record);
    gate.resolve();
    await Promise.all([first,second,drained,late]);
    expect(observed).toEqual([1,2]);
    expect(await readdir(dir)).toEqual(['progress.json']);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('write failures surface when draining, and timer overflow is rejected',async()=>{
  const writer=checkpointWriter(async()=>{throw new Error('disk fault');});
  await expect(writer.enqueue({})).rejects.toThrow('disk fault');
  await expect(writer.close()).rejects.toThrow('disk fault');
  for(const value of ['NaN',0,-1,Infinity,2147483648])expect(()=>deadlineMs(value,'timeout')).toThrow();
});
