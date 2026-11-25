import {expect,test} from 'bun:test';
import {createGame} from '../game';
import {Shape} from './mesh';
import {actors,type Place} from './scene';

test('terminal poses settle within 600ms and retry restores the original fighter geometry',()=>{
  for(const phase of ['victory','dead'] as const){
    const game=createGame();game.start();const state=game.state;
    let actorIndex=0,parts=0,tipY=0,hatX=0,tilt=0;
    const draw=actors((shape,x,y,_z,_w,h,_d,_c,_m,_yaw,roll=0,pitch=0)=>{
      parts++;
      if(shape===Shape.Hat){if(actorIndex===(phase==='dead'?0:1)){hatX=x;tilt=roll;}actorIndex++;}
      if(shape===Shape.Sword&&actorIndex===(phase==='dead'?1:2))tipY=y+Math.cos(roll)*Math.cos(pitch)*h;
    });
    function frame(){actorIndex=parts=0;draw(state,1/60);}
    frame();const standingParts=parts,standingTip=tipY;
    state.phase=phase;
    if(phase==='victory'){state.boss.action='fallen';state.boss.stagger=3.34;state.player.action='deathblow';}
    for(let tick=0;tick<=36;tick++)frame();
    expect(parts).toBe(standingParts);expect(tipY).toBeGreaterThan(0);expect(tipY).toBeLessThan(.25);
    if(phase==='dead'){expect(tilt).toBeLessThan(-1.3);expect(hatX).toBeLessThan(-1.5);}
    const settled=tipY;
    for(let tick=0;tick<45;tick++){state.time+=1/60;frame();}
    expect(tipY).toBeCloseTo(settled,10);
    game.retry();frame();expect(parts).toBe(standingParts);expect(tipY).toBeCloseTo(standingTip,10);
  }
});

test('a retry after both fighters move restores every fresh-start part transform',()=>{
  const game=createGame();
  const placements:Parameters<Place>[]=[];
  const draw=actors((...part)=>placements.push(part));
  function frame(){placements.length=0;draw(game.state,1/60);}
  game.start();
  frame();
  const fresh=placements.slice(),startX=game.state.player.x;
  const input={moveX:1,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
  for(let tick=0;tick<48;tick++){game.step(1/60,input);frame();}
  expect(Math.abs(game.state.player.x-startX)).toBeGreaterThan(1);
  expect(Math.abs(game.state.boss.x)).toBeGreaterThan(0);
  input.moveX=0;
  for(let tick=0;game.state.phase==='combat'&&tick<3600;tick++){game.step(1/60,input);frame();}
  expect(game.state.phase).toBe('dead');
  for(let tick=0;tick<36;tick++)frame();
  game.retry();
  frame();
  expect(placements).toEqual(fresh);
});

test('deferred poses retain gait and fall progression without emitting hidden geometry',()=>{
  const game=createGame();game.start();
  const every:Parameters<Place>[]=[],admitted:Parameters<Place>[]=[];
  const full=actors((...part)=>every.push(part)),sparse=actors((...part)=>admitted.push(part));
  for(let tick=0;tick<48;tick++){
    const show=tick%5===4||tick===47;
    if(tick===24){game.state.phase='dead';game.state.player.action='fallen';}
    if(tick<24){game.state.player.x+=.03;game.state.boss.z-=.02;}
    every.length=admitted.length=0;
    full(game.state,1/60);sparse(game.state,1/60,show);
    if(show)expect(admitted).toEqual(every);
    else expect(admitted).toHaveLength(0);
  }
});
