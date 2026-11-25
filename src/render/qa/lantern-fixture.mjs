import {createRenderer} from '../index';
import {createGame} from '../../game';
import {actors,courtyard} from '../scene';
import {geometry,Shape} from '../mesh';
import {RAIN_SEEDS} from '../rain';
window.lanternAB={
  createRenderer,
  state(){const g=createGame();g.start();return g.state;},
  topology(){
    const parts=[],count=new Array(Shape.Count).fill(0);
    courtyard((...part)=>{parts.push(part);count[part[0]]++;});
    count[Shape.Drop]+=RAIN_SEEDS+22;
    actors(s=>count[s]++)(this.state(),0);
    const row=count.map((instances,s)=>{
      const main=instances*geometry(s).indices.length/3;
      return {shape:s,instances,main,shadow:[Shape.Drop,Shape.Foliage,Shape.Peak].includes(s)?0:main};
    });
    return {parts,row};
  },
};
