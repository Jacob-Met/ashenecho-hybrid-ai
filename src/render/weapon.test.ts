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
