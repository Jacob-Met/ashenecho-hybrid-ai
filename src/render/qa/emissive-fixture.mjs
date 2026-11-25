import {createGame} from '../../game';
import {createRenderer} from '../index';

function fixture(scene){
  const game=createGame();
  const input={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
  game.start();
  for(let tick=0;tick<300;tick++){
    input.parry=scene==='parry'&&game.state.boss.action==='windup'&&game.state.boss.windup<.09;
    game.step(1/60,input);
    if(scene==='ordinary'&&tick===23)break;
    if(scene==='parry'&&game.state.trace.parries===1)break;
  }
  const state=game.state;
  if(scene==='parry'&&(state.trace.parries!==1||state.flash<.99))throw Error('Real parry fixture missed its flash');
  return state;
}

window.emissiveAB={fixture,createRenderer};
