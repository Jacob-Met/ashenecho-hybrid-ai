import {expect,test} from 'bun:test';
import {actors} from './scene';
import {Shape} from './mesh';
import {createGame} from '../game';

test('strike trails appear only on committed arcs and disappear after the brief follow-through',()=>{
  const game=createGame();game.start();
  const state=game.state;
  let count=0,warm=0,glints=0;
  const draw=actors((shape,_x,_y,_z,_w,_h,_d,color,material)=>{
    if(shape===Shape.Drop){count++;if(material===3)warm++;}
    if(color===0xffe29b)glints++;
  });
  function sample(action:string,age:number,remaining=0){
    count=warm=glints=0;state.boss.action=action;state.boss.actionTime=age;state.boss.windup=remaining;draw(state,1/60);
  }
  for(const attack of ['slash','thrust','sweep']){
    state.boss.attackType=attack;
    sample('windup',.4,.44);expect(count).toBe(0);expect(glints).toBe(0);
    sample('windup',.7,.10);expect(count).toBe(0);expect(glints).toBe(2);
    state.flash=0;sample('active',.04);expect(count).toBe(4);expect(warm).toBe(0);
    state.flash=1;sample('active',.04);expect(count).toBe(4);expect(warm).toBe(2);
    sample('recover',.03);expect(count).toBe(4);sample('recover',.06);expect(count).toBe(0);
    sample('stagger',.02);expect(count).toBe(0);
  }
});

test('break-guard brings the free hand onto the pommel and loosens it with the feint',()=>{
  const game=createGame();game.start();
  const state=game.state as import('../game/pulse').ArenaState;
  const input={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
  game.applyTactic({kind:'break-guard',callout:'',source:'heuristic',latencyMs:0});
  for(let tick=0;state.boss.action!=='windup'&&tick<120;tick++)game.step(1/60,input);
  expect(state.boss.attackType).toBe('break-guard');
  expect(state.boss.windup).toBeCloseTo(.76,10);

  let hands:number[][]=[],parts=0,glints=0,axis=[0,0,0];
  const draw=actors((shape,x,y,z,_w,_h,_d,color,_m,yaw=0,_roll=0,pitch=0)=>{
    parts++;if(color===0xffe29b)glints++;
    if(shape===Shape.Ball&&color===0x6e5b49)hands.push([x,y,z]);
    if(shape===Shape.Sword)axis=[Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch)];
  });
  function sample(kind:string,phase:string,age:number,remaining=0,feint=false){
    Object.assign(state.boss,{attackType:kind,action:phase,actionTime:age,windup:remaining});state.feinting=feint;
    parts=glints=0;hands=[];draw(state,0);
    const free=hands[2]!,armed=hands[3]!;
    const delta=free.map((value,i)=>value-(armed[i]!-.145*1.5*axis[i]!));
    return {free,error:Math.hypot(...delta),parts,glints};
  }
  const rest=sample('slash','windup',0,.76);
  expect(sample('break-guard','windup',0,.76).free).toEqual(rest.free);
  expect(sample('break-guard','windup',.24,.52).error).toBeLessThan(1e-9);
  const loose=sample('break-guard','windup',.62,.46,true);
  expect(loose.error).toBeGreaterThan(.5);
  const recommitted=sample('break-guard','windup',.85,.23,true);
  expect(recommitted.error).toBeLessThan(1e-9);expect(recommitted.glints).toBe(0);
  for(const [phase,t,remaining] of [['windup',.69,.07],['active',.08,0],['recover',0,0]] as const){
    const grip=sample('break-guard',phase,t,remaining);
    expect(grip.error).toBeLessThan(1e-9);
    const single=sample('slash',phase,t,remaining);
    expect(grip.parts).toBe(single.parts);expect(grip.glints).toBe(single.glints);
    expect(single.free).toEqual(rest.free);
  }
  expect(sample('break-guard','recover',.26).free).toEqual(rest.free);
  expect(sample('break-guard','stagger',.1).free).toEqual(sample('slash','stagger',.1).free);
});
