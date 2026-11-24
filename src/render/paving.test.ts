import {expect,test} from 'bun:test';
import {courtyard} from './scene';
import {paving} from './paving';
import {Shape} from './mesh';

test('paving slabs abut within each course and retain their staggered joint centerlines',()=>{
  const rows=new Map<number,number[]>();
  let fullWidth=0,fullDepth=0;
  courtyard((shape,x,_y,z,w,_h,d,_color,material)=>{
    if(shape!==Shape.Box||material!==paving.material)return;
    fullWidth=2*w;fullDepth=2*d;
    const row=rows.get(z)??[];row.push(x);rows.set(z,row);
  });
  expect(rows.size).toBe(16);const centers=[...rows.keys()].sort((a,b)=>a-b);
  for(let i=0;i<centers.length;i++){
    const row=rows.get(centers[i]!)!.sort((a,b)=>a-b);
    expect(row.length).toBe(13);
    for(let j=1;j<row.length;j++)expect(row[j]!-row[j-1]!).toBeCloseTo(fullWidth,10);
    if(i>0)expect(centers[i]!-centers[i-1]!).toBeCloseTo(fullDepth,10);
  }
  expect(rows.get(0)![6]).toBe(0);
  expect(rows.get(paving.depth)![6]).toBeCloseTo(1.02,10);
  expect(paving.jointX).toBeCloseTo(.020,10);expect(paving.jointZ).toBeCloseTo(.016,10);
});
