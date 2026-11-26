import {sampleStrike,wardenPose,type WeaponPose} from "./weapon";
import type {ArenaState} from "../game/pulse";
import {paving} from "./paving";
import {Shape as S} from './mesh';
import type {Fighter,GameState} from '../types';
export type Place=(s:S,x:number,y:number,z:number,w:number,h:number,d:number,color:number,mat?:number,yaw?:number,lean?:number,pitch?:number)=>void;
export const ink=0x253134,wood=0x40312c,roof=0x364149,red=0xa93925,gold=0xc69c60,stone=0x778080,lamp=0xffba68;
export function courtyard(p:Place,bellPart:Place=p) {
  let seed=41;
  function rand() {seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  p(S.Box,0,-.38,0,46,.34,48,0x545f62,1);
  // Hand-laid stone courses with widely spaced brass path markers.
  for(let j=-9;j<=6;j++)for(let i=-6;i<=6;i++) {
    const c=[0x626e71,0x747e7e,0x59686d,0x6a7576][Math.floor(rand()*4)]!;
    p(S.Box,i*paving.width+(j%2)*1.02,-.068,j*paving.depth,paving.width/2,.07,paving.depth/2,c,paving.material);
  }
  for (const x of [-4.1,4.1]) for(let z=-9;z<6;z+=2.6) p(S.Round,x,.02,z,.065,.012,.065,gold,2);
  function lantern(x:number,y:number,z:number,size:number,hanging:boolean) {
    const a=size;
    if(!hanging){p(S.Taper,x,y+.15*a,z,.52*a,.15*a,.52*a,stone,1);p(S.Round,x,y+.72*a,z,.20*a,.47*a,.20*a,stone,1);}
    const base=y+(hanging?0:1.2)*a;
    p(S.Round,x,base,z,.44*a,.07*a,.44*a,ink,2);
    p(S.Ball,x,base+.38*a,z,.35*a,.45*a,.35*a,lamp,3);
    for(let i=0;i<8;i++) {
      const t=i*Math.PI/4;p(S.Box,x+.34*a*Math.cos(t),base+.37*a,z+.34*a*Math.sin(t),.018*a*Math.SQRT1_2,.36*a,.018*a*Math.SQRT1_2,wood,0,t);
    }
    for(let i=0;i<4;i++)p(S.Round,x,base+(.15+i*.145)*a,z,.345*a,.011*a,.345*a,0xa7663e);
    p(S.Hat,x,base+.86*a,z,.54*a,.2*a,.54*a,ink,2);p(S.Ball,x,base+1.08*a,z,.08*a,.1*a,.08*a,gold,2);
  }
  function temple(x:number,y:number,z:number,w:number,h:number,d:number) {
    p(S.Box,x,y-.24,z,w*1.07,.25,d*1.13,stone,1);
    p(S.Box,x,y+h*.47,z,w*.84,h*.47,d*.72,wood);
    const face=z+d*.74;
    for(let i=-3;i<=3;i++){
      p(S.Box,x+i*w*.235,y+h*.5,face,w*.094,h*.34,.045,i%2===0?0x96724f:0x74543f);
      for(let j=-1;j<=1;j++) p(S.Box,x+i*w*.235+j*w*.05,y+h*.5,face+.05,.022,h*.35,.025,wood);
      for(let j=0;j<4;j++) p(S.Box,x+i*w*.235,y+h*(.21+j*.18),face+.05,w*.099,.023,.026,wood);
    }
    for(let side=-1;side<=1;side+=2)for(let i=-2;i<=2;i++){
      p(S.Round,x+i*w*.43,y+h*.47,z+side*d*.83,w*.037,h*.48,w*.037,red,6);
      p(S.Round,x+i*w*.43,y+.12,z+side*d*.83,w*.052,.12,w*.052,stone,1);
    }
    p(S.Box,x,y+h,z,w,.12,d,0x652e25);
    p(S.Roof,x,y+h*1.23,z,w*1.18,h*.48,d*1.33,roof,4);
    p(S.Box,x,y+h*1.73,z,w*.78,.09,.11,ink,2);
    for(let side=-1;side<=1;side+=2) lantern(x+side*w*.55,y+h*.48,z+d*.98,.68,true);
  }
  temple(0,.76,-13,6.3,3.1,2.8);
  temple(.18,5.05,-13.7,3.85,2.22,2.05);
  temple(.28,8.12,-14,2.12,1.45,1.22);
  p(S.Round,.28,11,-14,.07,.9,.07,ink);
  for(let i=0;i<5;i++)p(S.Hat,.28,10.45+i*.23,-14,.28-i*.035,.06,.28-i*.035,gold,2);
  for(let i=0;i<5;i++)p(S.Box,0,.075*i,-8.6-i*.32,5.4-i*.09,.075*i+.025,.23,stone,1);
  for(const x of [-12,12]) {
    temple(x,.25,-10,3.7,2.3,2.1);
    for(let j=0;j<5;j++){
      const z=-6+j*2.9;p(S.Round,x*.79,.72,z,.15,.75,.15,red);
      p(S.Box,x*.79,1.10,z,.11,.09,1.5,red);
      p(S.Box,x*.79,.59,z,.06,.065,1.5,red);
    }
  }
  // Gate with paired cross-ties, gently lifted kasagi cap and brass fittings.
  for(const x of [-3.05,3.05]) {
    p(S.Round,x,2.38,-6.5,.245,2.38,.245,red,6);
    p(S.Round,x,.32,-6.5,.29,.32,.29,ink);
    p(S.Round,x,3.85,-6.5,.266,.045,.266,gold,2);
    lantern(x*.73,2.62,-6.5,.72,true);
    p(S.Round,x*.73,3.66,-6.5,.025,.34,.025,wood);
  }
  p(S.Box,0,3.98,-6.5,3.83,.15,.17,red);p(S.Box,0,4.72,-6.5,4.05,.18,.23,red);
  for(let i=-6;i<=6;i++)p(S.Box,i*.65,4.94+.16*(i/6)**2,-6.5,.34,.10,.30,ink,2,0,i*.009);
  p(S.Box,0,4.37,-6.5,.31,.30,.12,0x302c27);p(S.Box,0,4.37,-6.36,.085,.21,.02,gold,2);
  p(S.Round,0,3.69,-6.45,.035,.18,.035,wood);
  bellPart(S.Ball,0,3.42,-6.45,.31,.24,.31,0x74644c,2);
  bellPart(S.Taper,0,3.11,-6.45,.41,.31,.41,0x79694e,2);
  for(let j=0;j<3;j++)bellPart(S.Round,0,2.85+j*.12,-6.45,.419-j*.019,.022,.419-j*.019,gold,2);
  bellPart(S.Ball,0,2.74,-6.45,.09,.12,.09,wood);
  for(const x of [-6.6,6.6])for(const z of [-6.7,-1.4,4.1])lantern(x,0,z,1.05,false);
  function tree(x:number,z:number,height:number,autumn:boolean) {
    p(S.Taper,x,height*.43,z,.42,height*.47,.4,wood,0,0,.09);
    for(let j=0;j<11;j++){
      const ang=rand()*6.28,rad=(.6+rand()*2.3)*height/6,level=(.53+j*.04)*height;
      const dx=Math.cos(ang)*rad,dz=Math.sin(ang)*rad;
      p(S.Taper,x+dx*.5,level-.35,z+dz*.5,.14,Math.hypot(rad,.9)*.5,.14,wood,0,Math.atan2(dx,dz),0,Math.atan2(rad,.9));
      for(let t=0;t<7;t++)p(S.Foliage,x+dx+(rand()-.5)*2.9,level+rand()*.98,z+dz+(rand()-.5)*2.3,.62+rand(),.31+rand()*.46,.64+rand(),autumn?[0x983e28,0xc35530,0x753429,0xb45732][t%4]!:0x394f4c,5);
    }
  }
  tree(-9,-5,6.7,true);tree(10,-7,7,true); tree(-15,-18,8,false); tree(14,-19,8,false);
  for(let i=0;i<55;i++) {
    const x=(i%2?-1:1)*(14+rand()*45),z=-12-rand()*48;
    p(S.Peak,x,1.7,z,3+rand()*4,3+rand()*9,2+rand()*6,0x697b79,1);
  }
  for(let i=0;i<35;i++) {const x=(rand()-.5)*120,z=-41-rand()*34;p(S.Peak,x,0,z,5+rand()*8,7+rand()*16,6+rand()*7,0x708283,1);}
}
function easeBetween(time:number,start:number,end:number){
  const t=Math.min(1,Math.max(0,(time-start)/(end-start)));
  return t*t*(3-2*t);
}
export function actors(p:Place) {
  let X=0,Z=0,Y=0,scale=1,angle=0,sn=0,cs=1,bend=0,bendSin=0,bendCos=1,pivot=0;
  let roll=0,rollSin=0,rollCos=1,transformFallenBones=false;
  const sword:WeaponPose={x:0,y:0,z:0,yaw:0,elevation:0};
  const trailSample:WeaponPose={x:0,y:0,z:0,yaw:0,elevation:0};
  const lastX=[0,0],lastZ=[1.3,-1.1],pace=[0,0],stride=[0,0];
  let lastPhase:GameState['phase']='title',phaseAge=0,lastRun=-1;
  function part(s:S,x:number,y:number,z:number,w:number,h:number,d:number,c:number,m=0,yaw=0,lean=0,pitch=0) {
    const localY=(y-pivot)*bendCos-z*bendSin+pivot, localZ=(y-pivot)*bendSin+z*bendCos;
    const lateral=roll===0?x:x*rollCos-localY*rollSin,height=roll===0?localY:localY*rollCos+x*rollSin;
    p(s,X+(cs*lateral+sn*localZ)*scale,Y+height*scale,Z+(cs*localZ-sn*lateral)*scale,w*scale,h*scale,d*scale,c,m,angle+yaw,lean+roll,pitch+bend);
  }
  function limb(x:number,y:number,z:number,bx:number,by:number,bz:number,w:number,c:number,mat=0,shape=S.Taper) {
    const dx=bx-x,dy=by-y,dz=bz-z;
    if(transformFallenBones){
      // Transform the endpoints together so the knees, elbows and blade
      // stay joined as the body rolls or bows through several axes.
      const my=(y+by)*.5-pivot,mz=(z+bz)*.5,mx=(x+bx)*.5;
      const py=my*bendCos-mz*bendSin+pivot,pz=my*bendSin+mz*bendCos;
      const px=mx*rollCos-py*rollSin;
      const dyBent=dy*bendCos-dz*bendSin,dzBent=dy*bendSin+dz*bendCos;
      const dxRolled=dx*rollCos-dyBent*rollSin,dyRolled=dx*rollSin+dyBent*rollCos;
      p(shape,X+(cs*px+sn*pz)*scale,Y+(py*rollCos+mx*rollSin)*scale,Z+(cs*pz-sn*px)*scale,
        w*scale,Math.hypot(dx,dy,dz)*scale*.5,w*scale*.80,c,mat,
        angle+Math.atan2(dxRolled,dzBent),0,Math.atan2(Math.hypot(dxRolled,dzBent),dyRolled));
      return;
    }
    part(shape,(x+bx)/2,(y+by)/2,(z+bz)/2,w,Math.hypot(dx,dy,dz)/2,w*.80,c,mat,Math.atan2(dx,dz),0,Math.atan2(Math.hypot(dx,dz),dy));
  }
  function bladeTrail(st:GameState,shoulder:number,contactAge:number,recovery:number) {
    const history=.055, fade=1-recovery/history;
    let px=0,py=0,pz=0;
    for(let i=0;i<=4;i++){
      const alpha=i*.25;
      sampleStrike(trailSample,st.boss.attackType,contactAge-history*(1-alpha));
      const radius=1.54, horizontal=Math.cos(trailSample.elevation)*radius;
      const x=trailSample.x+Math.sin(trailSample.yaw)*horizontal;
      const y=shoulder+trailSample.y+Math.sin(trailSample.elevation)*radius;
      const z=trailSample.z+Math.cos(trailSample.yaw)*horizontal;
      if(i>0){
        const bright=st.flash>.60 && i>2;
        limb(px,py,pz,x,y,z,.037*alpha*fade,bright?0xf7b768:0xc7bca7,bright?3:2,S.Drop);
      }
      px=x;py=y;pz=z;
    }
  }
  function actor(f:Fighter,b:boolean,st:GameState,dt:number,emitGeometry:boolean) {
    X=f.x; Z=f.z; scale=b?1.50:1;
    const i=b?1:0;
    const distance=Math.min(.32,Math.hypot(X-lastX[i]!,Z-lastZ[i]!));
    lastX[i]=X;lastZ[i]=Z;
    const motion=st.phase==='combat'&&dt>.001?Math.min(1,distance/(dt*2.5)):0;
    pace[i]!+=(motion-pace[i]!)*Math.min(1,dt*13);stride[i]!+=distance*4.9/scale;
    if(!emitGeometry)return;
    angle=f.angle;sn=Math.sin(angle);cs=Math.cos(angle);
    const t=st.time,phase=f.action,freeze=st.phase==='dead'&&!b||st.phase==='victory'&&b;
    const gait=Math.sin(stride[i]!)*pace[i]!;
    const wardenDown=freeze&&b,wandererDown=freeze&&!b;
    const kneeDrop=wardenDown?easeBetween(phaseAge,.04,.32):0;
    const bow=wardenDown?easeBetween(phaseAge,.17,.56):0;
    const settle=freeze?easeBetween(phaseAge,.24,.59):0;
    const sideFall=wandererDown?easeBetween(phaseAge,.07,.50):0;
    roll=wandererDown?-1.57*sideFall+.13*easeBetween(phaseAge,0,.10)+.035*settle:0;
    rollSin=wardenDown||!freeze?0:Math.sin(roll);rollCos=wardenDown||!freeze?1:Math.cos(roll);transformFallenBones=freeze;
    const evade=phase==='dodge'?Math.sin(Math.min(1,f.actionTime/.38)*Math.PI):0;
    const stagger=phase==='stagger'?Math.min(1,f.actionTime*5):wardenDown?Math.max(0,Math.min(1,(3.4-st.boss.stagger)*5))*(1-kneeDrop):0;
    Y=wandererDown?.37*Math.abs(rollSin):0; bend=0;bendSin=0;bendCos=1;pivot=0;
    const crouch=.57*kneeDrop+.25*sideFall+.24*stagger+.39*evade+.025*Math.abs(gait);
    const hip=.93-crouch,shoulder=1.64-crouch+.015*Math.sin(t*2)*(1-settle),armor=b?0x303d43:0x38444c;
    const cloth=b?0x682a22:0x294656,trim=b?0xc2a16c:0x967e65;
    for(let side=-1;side<=1;side+=2) {
      const footX=side*(b?.32:.29),footZ=side*(.23+gait*.27)+(side<0?-.20:.30)*kneeDrop, lift=Math.max(0,side*gait)*.13;
      const kneeY=.53-crouch*.24-(side<0?.29:.07)*kneeDrop;
      const kneeZ=footZ+.1+(side<0?.49:.03)*kneeDrop;
      limb(side*.16,hip,0,side*.25,kneeY,kneeZ,.234,cloth);
      limb(side*.25,kneeY+.02,kneeZ,footX,.14+lift,footZ,.125,armor,2);
      for(let j=0;j<3;j++)part(S.Round,footX,.23+lift+j*.08,footZ,.112,.023,.108,b?trim:0xb8aba0);
      part(S.Ball,footX,.10+lift,footZ+.065,.135,.095,.22,ink);
    }
    bend=.91*bow+.19*sideFall+.44*stagger+.82*evade+(phase==='attack'?.23*Math.sin(f.actionTime/.39*Math.PI):0);
    pivot=hip;bendSin=Math.sin(bend);bendCos=Math.cos(bend);
    part(S.Ball,0,hip+.22,0,.35,.43,.23,cloth);
    for(let j=0;j<4;j++) {
      part(S.Taper,0,hip+.30+j*.10,0,.32+j*.019,.078,.24,armor,2);
      part(S.Round,0,hip+.26+j*.10,0,.32+j*.019,.018,.24,b?trim:0x606d72);
    }
    for(let side=-1;side<=1;side+=2)for(let j=0;j<3;j++)
      part(S.Taper,side*(.20+j*.025),hip+.04-j*.105,0,.17+j*.018,.067,.237,armor,2,0,side*.14);
    part(S.Round,0,hip+.13,0,.34,.074,.25,b?0x9b4533:0xa24330);
    part(S.Ball,0,shoulder+.21,0,.214,.246,.19,b?0xbcb093:0xc6a080);
    part(S.Ball,0,shoulder+.15,.145,.177,.115,.105,b?0x755849:0x4e5150,2);
    if(b){
      const glow=1-.8*bow,eyeColor=((255*glow)<<16)|((155*glow)<<8)|(82*glow);
      part(S.Taper,0,shoulder+.20,.237,.05,.085,.049,trim,2);
      part(S.Ball,0,shoulder+.105,.237,.093,.023,.025,ink);
      for(let side=-1;side<=1;side+=2){
        part(S.Ball,side*.101,shoulder+.218,.225,.077,.047,.033,0x352d28);
        part(S.Ball,side*.093,shoulder+.218,.255,.048,.013,.018,eyeColor,3);
        part(S.Blade,side*.105,shoulder+.105,.220,.026,.054,.022,trim,2,0,side*.28);
      }
    }
    part(S.Hat,0,shoulder+.37,-.018,b?.34:.46,b?.16:.145,b?.33:.435,b?armor:0x837257,b?2:4);
    if(b){
      for(let side=-1;side<=1;side+=2){
        limb(side*.065,shoulder+.39,.17,side*.32,shoulder+.57,.16,.05,trim,2);
        limb(side*.32,shoulder+.57,.16,side*.39,shoulder+.85,.08,.048,trim,2,S.Blade);
        part(S.Silk,side*.27,hip+.01,-.17,.145,.44,.11,0x803f30,0,Math.PI,side*.12,Math.sin(t*2)*.08);
      }
    }else{
      part(S.Ball,0,shoulder+.04,0,.261,.105,.245,0xa93f2b);
      part(S.Silk,-.14,shoulder-.13,-.38,.12,.32,.11,0xb34530,0,Math.PI+.36,-.27,.76+Math.sin(t*3)*.16);
      part(S.Silk,.10,shoulder-.19,-.31,.075,.26,.07,0x8a3325,0,Math.PI-.18,.12,.54+Math.sin(t*3+.8)*.14);
      for(let i=0;i<5;i++)part(S.Round,0,shoulder+.23+i*.028,-.018,.449-i*.045,.006,.424-i*.044,0x65583f);
    }
    // Wind loads the split panels independently; lacquer rows and silk knots follow the shoulder.
    for(const side of [-1,1]){
      const wind=Math.sin(t*2.9+side*.7)*.13;
      part(S.Silk,side*.17,shoulder-.44,-.32,.205,.54,.21,b?0x71372f:0x344f57,7,Math.PI+side*.15,side*.14,.30+wind);
      for(let j=0;j<4;j++){
        part(S.Round,side*(.35+j*.027),shoulder+.025-j*.057,0,.195,.012,.241,b?0xc28847:0x8b7e5f,2,0,side*.22);
        for(const z of [-.12,.12])part(S.Ball,side*(.50+j*.022),shoulder+.046-j*.057,z,.022,.027,.026,b?0xa84428:0xab8353);
      }
    }
    let grip=0;
    if(b){
      grip=wardenPose(sword,st.boss,(st as ArenaState).feinting===true);
      if(wardenDown){
        sword.y-=.17*settle;sword.z-=.12*settle;
        sword.elevation+=(.036-sword.elevation)*settle;
        sword.yaw+=(1.38-sword.yaw)*settle;
      }
    }
    const cut=phase==='attack'?Math.sin(Math.min(1,f.actionTime/.39)*Math.PI):
      phase==='active'?.5+.5*Math.min(1,f.actionTime/.09):phase==='recover'?Math.max(0,1-f.actionTime*3.5):
      phase==='deathblow'?Math.min(1,phaseAge*6):0;
    const guard=phase==='parry'?1:0;
    const horizontal=b?Math.cos(sword.elevation):1;
    const vx=b?Math.sin(sword.yaw)*horizontal:(1.06-1.42*cut-.38*guard)*(1-sideFall);
    const vy=b?Math.sin(sword.elevation):(.38+.37*guard)*(1-sideFall);
    const vz=b?Math.cos(sword.yaw)*horizontal:-.06+1.06*sideFall;
    for(let side=-1;side<=1;side+=2){
      const armed=side===1;
      let hx=armed?(b?sword.x:.53-.66*cut-.20*guard-.18*sideFall):.01+.24*sideFall;
      let hy=shoulder+(armed?(b?sword.y:-.37+.15*guard):-.28)-.09*sideFall;
      let hz=armed?(b?sword.z:.40+.52*cut):.30;
      let ex=side*.49,ey=shoulder-.21+(b&&armed?.48*(sword.y+.37):0),ez=.08+(b&&armed?.42*(sword.z-.4):0);
      if(!armed&&grip>0){
        // The free hand closes on the rear of the existing hilt. Keep the
        // elbow forward of the face plate as it opens into the overhead guard.
        hx+=(sword.x-.145*vx-hx)*grip;
        hy+=(shoulder+sword.y-.145*vy-hy)*grip;
        hz+=(sword.z-.145*vz-hz)*grip;
        ex-=.12*grip;ey+=(.44+.40*(sword.y-.65))*grip;ez+=.39*grip;
      }
      limb(side*.31,shoulder,0,ex,ey,ez,.138,cloth);
      limb(ex,ey,ez,hx,hy,hz,.105,armor,2);
      for(let j=0;j<3;j++)part(S.Taper,side*(.36+j*.026),shoulder+.02-j*.062,0,.19+j*.012,.051,.235,armor,2,0,side*.22);
      part(S.Ball,hx,hy,hz,.09,.095,.09,0x6e5b49);
      if(armed) {
        limb(hx-vx*.16,hy-vy*.16,hz-vz*.16,hx+vx*.17,hy+vy*.17,hz+vz*.17,.055,wood);
        part(S.Ball,hx+vx*.18,hy+vy*.18,hz+vz*.18,.093,.04,.103,trim,2);
        const len=b?1.65:1.48;
        limb(hx+vx*.18,hy+vy*.18,hz+vz*.18,hx+vx*len,hy+vy*len,hz+vz*len,b?.069:.054,0xdce1dc,2,S.Sword);
        if(b && st.phase==='combat' && (phase==='active'||(phase==='recover'&&f.actionTime<.055))){
          const recovery=phase==='recover'?f.actionTime:0;
          bladeTrail(st,shoulder,phase==='recover'?.14+recovery:f.actionTime,recovery);
        }
        if(b && phase==='windup' && st.boss.windup<=.15){
          const px=hx+vx*len*.83,py=hy+vy*len*.83,pz=hz+vz*len*.83;
          part(S.Ball,px,py,pz,.115,.022,.022,0xffe29b,3);
          part(S.Ball,px,py,pz,.022,.115,.022,0xffe29b,3);
        }
      }
    }
  }
  return (s:GameState,dt:number,emitGeometry=true)=>{
    if(s.run!==lastRun){
      lastRun=s.run;
      lastX[0]=s.player.x;lastX[1]=s.boss.x;
      lastZ[0]=s.player.z;lastZ[1]=s.boss.z;
      stride[0]=stride[1]=pace[0]=pace[1]=0;
      phaseAge=0;
    }else phaseAge=s.phase===lastPhase?phaseAge+dt:0;
    lastPhase=s.phase;
    actor(s.player,false,s,dt,emitGeometry);actor(s.boss,true,s,dt,emitGeometry);
  };
}
