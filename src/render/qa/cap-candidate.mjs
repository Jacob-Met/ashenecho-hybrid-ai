import assert from 'node:assert/strict';

export const capShapes=[['Box',0,4],['Round',1,16],['Taper',2,16],['Hat',5,16],['Blade',6,4],['Drop',8,3]];
export function correctedIndices(vertices,original){
  const indices=original.slice();
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    if(vertices[6*a+1]===-1&&vertices[6*b+1]===-1&&vertices[6*c+1]===-1){
      // Preserve the last vertex (flat-shading provoking vertex) and the
      // original baked normals. Only triangle orientation changes.
      indices[i]=b;indices[i+1]=a;
    }
  }
  return indices;
}
export function addWindingSwitch(contents){
  const start='const batches=Array.from({length:S.Count},(_,i)=>batch(i));';
  assert.equal(contents.split(start).length,2);
  return contents.replace(start,start+`
    const qaCorrectIndices=`+correctedIndices.toString()+`;
    const qaCapMeshes=[S.Box,S.Round,S.Taper,S.Hat,S.Blade,S.Drop].map(shape=>{
      const g=geometry(shape);
      return {buffer:batches[shape].index,original:g.indices,corrected:qaCorrectIndices(g.vertices,g.indices)};
    });
    let qaCorrected=false;
    globalThis.qaSetWinding=on=>{
      if(on===qaCorrected)return;
      gpu.bindVertexArray(null);
      for(const part of qaCapMeshes){
        gpu.bindBuffer(gpu.ELEMENT_ARRAY_BUFFER,part.buffer);
        gpu.bufferSubData(gpu.ELEMENT_ARRAY_BUFFER,0,on?part.corrected:part.original);
      }
      gpu.bindBuffer(gpu.ELEMENT_ARRAY_BUFFER,null);qaCorrected=on;
    };
  `);
}
export async function capProof(ref,hash){
  const source=await Bun.$`git show ${ref+':src/render/mesh.ts'}`.text();
  const js=new Bun.Transpiler({loader:'ts'}).transformSync(source);
  const {geometry}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const result=[];
  for(const [shape,id,expected] of capShapes){
    const {vertices,indices}=geometry(id),vertexSHA256=hash(vertices),corrected=correctedIndices(vertices,indices);
    assert.equal(vertexSHA256,hash(vertices));assert.equal(indices.length,corrected.length);
    let flipped=0;const edges=new Map();
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=corrected.slice(i,i+3),v=[a,b,c].map(j=>vertices.slice(j*6,j*6+3));
      const [p,q,r]=v;
      const u=q.map((x,j)=>x-p[j]),w=r.map((x,j)=>x-p[j]);
      const n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
      assert.ok(n[0]*p[0]+n[1]*p[1]+n[2]*p[2]>0,'Expected outward winding: '+shape);
      if(a!==indices[i]){
        assert.ok(v.every(pt=>pt[1]===-1));assert.deepEqual([a,b,c],[indices[i+1],indices[i],indices[i+2]]);flipped++;
      }else assert.deepEqual([a,b,c],Array.from(indices.slice(i,i+3)));
      const keys=v.map(pt=>Array.from(pt,x=>Math.round(x*1e6)).join(','));
      for(let j=0;j<3;j++){
        const a=keys[j],b=keys[(j+1)%3],key=a<b?a+'/'+b:b+'/'+a,e=edges.get(key)??{n:0,s:0};e.n++;e.s+=a<b?1:-1;edges.set(key,e);
      }
    }
    assert.ok([...edges.values()].every(e=>e.n===2&&e.s===0));assert.equal(flipped,expected);
    result.push({shape,triangles:indices.length/3,flipped,vertexSHA256,baselineIndexSHA256:hash(indices),candidateIndexSHA256:hash(corrected)});
  }
  return result;
}
