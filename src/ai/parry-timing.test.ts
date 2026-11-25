import {expect,test} from 'bun:test';
import {createGame} from '../game';
import type {GameInput} from '../types';
import {localDoctrine,snapshotTrace} from './doctrine';

function duelSeries(parryLead:number) {
  const game=createGame(),state=game.state;
  const input:GameInput={moveX:0,moveZ:0,attack:false,block:false,dodge:false,parry:false,deathblow:false};
  // Play five identical encounters first. On run seven the shared seed produces both
  // a borderline feint roll and a borderline slash/thrust roll in its opening attacks.
  game.start();
  for(let run=1;run<=6;run++) {
    const lead=run===6 ? parryLead : .076;
    for(let step=0;step<1800 && state.phase==='combat';step++) {
      input.parry=state.boss.action==='windup' && state.boss.windup<lead && state.player.action==='idle';
      input.deathblow=state.boss.action==='stagger';
      game.step(1/60,input);
    }
    expect(state.phase).toBe('victory');
    game.applyDoctrine(localDoctrine(state.trace));
    if(run<6)game.retry();
  }
  const trace=snapshotTrace(state.trace),doctrine=state.doctrine;
  const strikes:Array<{kind:string;windup:number}>=[];
  game.retry();input.block=true;
  for(let step=0;step<2000 && state.phase==='combat' && strikes.length<7;step++) {
    const previous=state.boss.action;
    game.step(1/60,input);
    if(previous!=='windup' && state.boss.action==='windup')strikes.push({kind:state.boss.attackType,windup:state.boss.windup});
  }
  return {trace,doctrine,strikes};
}

test('successful parry timing changes the Warden’s next playable encounter',()=>{
  const early=duelSeries(.144), middle=duelSeries(.076), lastMoment=duelSeries(.028);
  for(const result of [early,middle,lastMoment]) {
    expect([result.trace.parries,result.trace.parryAttempts]).toEqual([4,4]);
    expect(result.doctrine).toEqual(localDoctrine(result.trace));
    expect([result.doctrine.id,result.doctrine.name,result.doctrine.source]).toEqual(['local-7-2','Broken Cadence','local']);
  }
  expect(early.trace.parryHistogram).toEqual([0,0,0,0,4]);
  expect(lastMoment.trace.parryHistogram).toEqual([4,0,0,0,0]);
  expect(early.doctrine.lore).not.toBe(middle.doctrine.lore);
  expect(lastMoment.doctrine.lore).not.toBe(middle.doctrine.lore);
  expect(early.strikes[5]).toEqual({kind:'sweep',windup:1.27});
  expect(middle.strikes[5]).toEqual({kind:'sweep',windup:.95});
  expect(lastMoment.strikes[6]).toEqual({kind:'thrust',windup:.56});
  expect(middle.strikes[6]).toEqual({kind:'slash',windup:.76});
});

test('classify only complete, concentrated timing evidence on the precise-parry doctrine',()=>{
  const game=createGame();game.start();
  const trace={...game.state.trace,parries:4,parryAttempts:4};
  const baseline=localDoctrine({...trace,parryHistogram:[0,0,4,0,0]});
  const doctrine=(bins:number[],parries=4)=>localDoctrine({...trace,parries,parryAttempts:parries,parryHistogram:bins});
  expect(doctrine([1,2,1,0,0]).weights).toEqual({slash:.38,thrust:.34,sweep:.25});
  expect(doctrine([0,0,1,1,2]).feintChance).toBe(.54);
  expect(doctrine([1,0,0,1,1],3)).toEqual(baseline);
  expect(doctrine([3,0,0,0,0],3).weights.thrust).toBe(.34);
  for(const bins of [[2,0,0,0,2],[3,0,0,0,0],[4],[4,0,0,0,0,0],[5,-1,0,0,0],[1.5,2.5,0,0,0]]) {
    expect(doctrine(bins)).toEqual(baseline);
  }
  expect(doctrine([0,0,0,0,2],2)).toEqual(baseline);
  const guarded={...trace,blocks:8};
  expect(localDoctrine({...guarded,parryHistogram:[4,0,0,0,0]})).toEqual(localDoctrine({...guarded,parryHistogram:[0,0,4,0,0]}));
});
