// Unit meshes occupy [-1, 1] in each dimension. Flat and round surfaces share one instanced pipeline.
export const enum Shape { Box, Round, Taper, Ball, Roof, Hat, Blade, Peak, Drop, Count }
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
  if(shape===Shape.Roof) {
    // Concave temple eaves lift at their four corners, capped by a long ridge.
    function surface(x:number,v:number,sign:number):V {
      const t=Math.abs(x);
      return [x*(.65+.35*v),1-1.9*v+.66*v*v+.59*t**4*v,sign*(.025+.975*v)];
    }
    for(const side of [-1,1]) for(let i=0;i<12;i++) for(let j=0;j<4;j++){
      const x=i/6-1,u=x+1/6,v=j/4,w=v+.25;
      const p=surface(x,v,side),q=surface(x,w,side),r=surface(u,w,side),s=surface(u,v,side);
      if(side===1)quad(p,q,r,s);else quad(s,r,q,p);
      if(j===3)quad(q,[q[0],q[1]-.12,q[2]],[r[0],r[1]-.12,r[2]],r);
    }
    for(const side of [-1,1]){
      const pu=surface(side,0,-1),pv=surface(side,0,1),q=surface(side,1,-1),r=surface(side,1,1);
      quad(pu,pv,r,q);
    }
  } else if(shape===Shape.Ball || shape===Shape.Peak) {
    const n=shape===Shape.Peak?13:12,m=shape===Shape.Peak?5:8;
    function point(i:number,j:number):V {
      const lon=i/n*Math.PI*2, lat=j/m*Math.PI-Math.PI/2;
      const k=shape===Shape.Peak?1+.19*Math.sin(lon*3+lat*4)+.12*Math.cos(lon*5-lat):1;
      return [k*Math.cos(lat)*Math.cos(lon),k*Math.sin(lat),k*Math.cos(lat)*Math.sin(lon)];
    }
    for(let i=0;i<n;i++) for(let j=0;j<m;j++) {
      const p=point(i,j),q=point(i+1,j),r=point(i+1,j+1),s=point(i,j+1);
      tri(p,s,q,shape===Shape.Ball);tri(q,s,r,shape===Shape.Ball);
    }
  } else {
    const n=shape===Shape.Box||shape===Shape.Blade?4:shape===Shape.Drop?3:16;
    const top=shape===Shape.Taper?.67:shape===Shape.Hat?.1:shape===Shape.Blade?.04:1;
    function point(i:number,high:boolean):V {
      const theta=(i+(n===4?.5:0))/n*Math.PI*2;
      const k=(n===4?Math.SQRT2:1)*(high?top:1);
      return [k*Math.cos(theta),high?1:-1,k*Math.sin(theta)];
    }
    for(let i=0;i<n;i++) {
      const p=point(i,false),q=point(i+1,false),r=point(i+1,true),s=point(i,true);
      quad(q,p,s,r); tri(r,s,[0,1,0]);tri(q,p,[0,-1,0]);
    }
  }
  return new Float32Array(a);
}
