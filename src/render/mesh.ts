// Unit meshes occupy [-1, 1] in each dimension. Flat and round surfaces share one instanced pipeline.
export const enum Shape { Box, Round, Taper, Ball, Roof, Hat, Blade, Peak, Drop, Silk, Sword, Foliage, Count }
export function geometry(shape:Shape) {
  const a:number[]=[];
  type V=[number,number,number];
  function tri(p:V,q:V,r:V,smooth=false) {
    const ax=q[0]-p[0],ay=q[1]-p[1],az=q[2]-p[2],bx=r[0]-p[0],by=r[1]-p[1],bz=r[2]-p[2];
    const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
    const len=Math.hypot(nx,ny,nz)||1;
    for(const v of [p,q,r]) a.push(...v,...(smooth?v:[nx/len,ny/len,nz/len]));
  }
  const quad=(p:V,q:V,r:V,s:V)=>{tri(p,q,r);tri(p,r,s);};
  if(shape===Shape.Sword) {
    // Forged cutting edge with gentle sori and a distinct pointed kissaki.
    const sections=[[-1,.3,1],[-.2,.14,.95],[.65,-.13,.82],[.86,-.25,.8],[1,-.62,.025]];
    for(let i=1;i<sections.length;i++) {
      const ring=(v:number[])=>{const [y,x,r]=v;return [[x-r,y,0],[x,y,.49*r],[x+r,y,.04],[x,y,-.49*r]] as V[];};
      const a=ring(sections[i-1]!),b=ring(sections[i]!);
      for(let j=0;j<4;j++)quad(a[j]!,b[j]!,b[(j+1)%4]!,a[(j+1)%4]!);
    }
  }else if(shape===Shape.Hat){
    const pt=(i:number,j:number):V=>{const u=i*Math.PI/24,r=.025+.975*j/8;return [r*Math.cos(u),1-2.3*r+.38*r*r+.075*Math.cos(u*2)*r*r,r*Math.sin(u)]};
    for(let i=0;i<48;i++){for(let j=0;j<8;j++)quad(pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1));tri(pt(i+1,8),pt(i,8),[0,-.64,0]);}
  }else if(shape===Shape.Silk) {
    for(let j=0;j<12;j++) for(let k=0;k<8;k++){
      const p=(v:number,t:number):V=>[v*(.90+.1*Math.sin(t*8))+.18*Math.sin(t*6),1-2*t+.045*Math.sin(v*8)*t,.23*Math.cos(t*5+v*1.75)+t*t*.64+.105*Math.cos(v*12+t*2)];
      const t=j/12,u=(j+1)/12,v=k*.25-1;
      quad(p(v,t),p(v,u),p(v+.25,u),p(v+.25,t));
    }
  }else if(shape===Shape.Roof) {
    // Concave temple eaves lift at their four corners, capped by a long ridge.
    function surface(x:number,v:number,sign:number):V {
      const t=Math.abs(x);
      return [x*(.65+.35*v),1-1.9*v+.66*v*v+.74*t**4*v,sign*(.025+.975*v)];
    }
    for(const side of [-1,1]) for(let i=0;i<12;i++) for(let j=0;j<4;j++){
      const x=i/6-1,u=x+1/6,v=j/4,w=v+.25;
      const p=surface(x,v,side),q=surface(x,w,side),r=surface(u,w,side),s=surface(u,v,side);
      if(side===1)quad(p,q,r,s);else quad(s,r,q,p);
      if(j===3)quad(q,[q[0],q[1]-.19,q[2]],[r[0],r[1]-.19,r[2]],r);
    }
    for(const side of [-1,1]){
      const pu=surface(side,0,-1),pv=surface(side,0,1),q=surface(side,1,-1),r=surface(side,1,1);
      quad(pu,pv,r,q);
    }
  } else if(shape===Shape.Foliage){
    // Individual curled maple sprays leave sky between the leaves instead of solid ellipsoids.
    for(let i=0;i<108;i++){
      const t=i*2.39996,y=1-2*(i+.5)/108,r=Math.sqrt(1-y*y),x=Math.cos(t)*r,z=Math.sin(t)*r;
      const center:V=[x,y,z],edge=(u:number,v:number):V=>[x+Math.cos(t)*v+Math.sin(t)*u,y+.44*v+.12*Math.abs(u),z+Math.sin(t)*v-Math.cos(t)*u];
      const shape=[[0,-.19],[.045,-.05],[.18,-.03],[.09,.045],[.20,.14],[.06,.11],[0,.30],[-.06,.11],[-.20,.14],[-.09,.045],[-.18,-.03],[-.045,-.05]];
      for(let j=0;j<shape.length;j++){const a=shape[j]!,b=shape[(j+1)%shape.length]!;tri(center,edge(a[0]!,a[1]!),edge(b[0]!,b[1]!));}
    }
  }else if(shape===Shape.Ball || shape===Shape.Peak) {
    const n=shape===Shape.Peak?25:32,m=shape===Shape.Peak?12:16;
    function point(i:number,j:number):V {
      const lon=i/n*Math.PI*2, lat=j/m*Math.PI-Math.PI/2;
      const k=shape===Shape.Peak?1+.19*Math.sin(lon*3+lat*4)+.12*Math.cos(lon*5-lat):1;
      return [k*Math.cos(lat)*Math.cos(lon),k*Math.sin(lat),k*Math.cos(lat)*Math.sin(lon)];
    }
    for(let i=0;i<n;i++) for(let j=0;j<m;j++) {
      const p=point(i,j),q=point(i+1,j),r=point(i+1,j+1),s=point(i,j+1);
      if(j>0)tri(p,s,q,true);if(j<m-1)tri(q,s,r,true);
    }
  } else {
    const n=shape===Shape.Box||shape===Shape.Blade?4:shape===Shape.Drop?3:32;
    const top=shape===Shape.Taper?.67:shape===Shape.Blade?.04:1;
    function point(i:number,high:boolean):V {
      const theta=(i+(n===4?.5:0))/n*Math.PI*2;
      const k=(n===4?Math.SQRT2:1)*(high?top:1);
      return [k*Math.cos(theta),high?1:-1,k*Math.sin(theta)];
    }
    for(let i=0;i<n;i++) {
      const p=point(i,false),q=point(i+1,false),r=point(i+1,true),s=point(i,true);
      if(shape===Shape.Round){for(const v of [q,p,s,q,s,r])a.push(...v,v[0],0,v[2]);}else quad(q,p,s,r); tri(r,s,[0,1,0]);tri(q,p,[0,-1,0]);
    }
  }
  const points:number[]=[],indices:number[]=[],seen=new Map<string,number>();
  for(let i=0;i<a.length;i+=6){
    const key=a.slice(i,i+6).map(v=>Math.round(v*1e6)).join(",");
    let index=seen.get(key);
    if(index===undefined){index=points.length/6;seen.set(key,index);for(let j=0;j<6;j++)points.push(a[i+j]!);}
    indices.push(index);
  }
  return {vertices:new Float32Array(points),indices:new Uint16Array(indices)};
}
