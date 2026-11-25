import assert from 'node:assert/strict';
import {geometry,Shape} from '../mesh';
import {courtyard,actors} from '../scene';
import {createGame} from '../../game';
import {RAIN_SEEDS} from '../rain';

const names=['Box','Round','Taper','Ball','Roof','Hat','Blade','Peak','Drop','Silk','Sword','Foliage'];
const rounded=v=>v.slice(0,3).map(x=>Math.round(x*1e6)).join(',');
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const rows=names.map((shape,s)=>{
 const {vertices,indices}=geometry(s),edges=new Map();
 let inward=0,outward=0,degenerate=0,normalOpposed=0;
 for(let i=0;i<indices.length;i+=3){
  const [a,b,c]=[0,1,2].map(j=>Array.from(vertices.slice(6*indices[i+j],6*indices[i+j]+6)));
  const n=cross(sub(b,a),sub(c,a)),d=dot(n,a);
  if(Math.hypot(...n)<1e-8)degenerate++;
  if(d< -1e-9)inward++;if(d>1e-9)outward++;
  if([a,b,c].some(v=>dot(n,v.slice(3))<0))normalOpposed++;
  for(const [u,v] of [[a,b],[b,c],[c,a]]){
   const p=rounded(u),q=rounded(v),key=p<q?p+'/'+q:q+'/'+p,edge=edges.get(key)??{count:0,sign:0};
   edge.count++;edge.sign+=p<q?1:-1;edges.set(key,edge);
  }
 }
 const e=[...edges.values()];
 return {shape,triangles:indices.length/3,inward,outward,degenerate,normalOpposed,boundary:e.filter(x=>x.count===1).length,
   nonManifold:e.filter(x=>x.count>2).length,sameDirection:e.filter(x=>x.count===2&&x.sign!==0).length,
   minDet:Infinity,maxDet:-Infinity,zero:0,negative:0,instancesExamined:0};
});
function check(s,_x,_y,_z,w,h,d){
 const det=w*h*d,r=rows[s];r.minDet=Math.min(r.minDet,det);r.maxDet=Math.max(r.maxDet,det);r.zero+=Number(det===0);r.negative+=Number(det<0);r.instancesExamined++;
}
courtyard(check);
for(let i=0;i<RAIN_SEEDS;i++)check(Shape.Drop,0,0,0,.009,.13,.009);
for(let i=0;i<22;i++)check(Shape.Drop,0,0,0,.018,.032,.015);
const g=createGame(),draw=actors(check),inpt={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
for(const victory of [false,true]){
 g.start();
 for(let i=0;i<1800;i++){
  inpt.parry= victory&&g.state.boss.action==='windup'&&g.state.boss.windup<.09;
  inpt.deathblow= victory&&g.state.boss.action==='stagger';g.step(1/60,inpt);draw(g.state,1/60);
  if(g.state.flash>.01)for(let j=0;j<38;j++)check(Shape.Drop,0,0,0,.02,.12*g.state.flash+.02,.02);
 }
 assert.equal(g.state.phase,victory?'victory':'dead');
}
console.log(JSON.stringify(rows,null,2));
