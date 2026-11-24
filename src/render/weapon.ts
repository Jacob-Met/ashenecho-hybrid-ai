import type {Boss} from '../types';

/** Sword orientation is interpolated in radians to keep the blade rigid throughout its arc. */
export interface WeaponPose { x:number; y:number; z:number; yaw:number; elevation:number }
type Key = readonly [number,number,number,number,number];
type Motion = readonly [Key,Key,Key];
const rest:Key=[.53,-.37,.40,1.07,.53];
// Windup, first contact and follow-through. All positions are shoulder-relative.
const slash:Motion=[
  [.48,.45,.05,2.47,1.03], [.18,.08,.63,.24,.23], [-.42,-.39,.48,-1.33,-.25]
];
const thrust:Motion=[
  [.39,-.25,-.18,-.16,.04], [.14,-.18,.78,-.08,.06], [.08,-.17,1.00,-.04,.05]
];
const sweep:Motion=[
  [.69,-.52,-.10,2.56,.03], [.36,-.61,.68,.35,-.10], [-.53,-.45,.23,-1.44,.14]
];
const guardBreak:Motion=[
  [.12,.65,.06,2.69,1.18], [.02,.22,.73,.04,.38], [-.04,-.62,.63,-.02,-.69]
];
function eased(x:number){const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);}
function blend(out:WeaponPose,a:Key,b:Key,t:number){
  out.x=a[0]+(b[0]-a[0])*t;out.y=a[1]+(b[1]-a[1])*t;out.z=a[2]+(b[2]-a[2])*t;
  out.yaw=a[3]+(b[3]-a[3])*t;out.elevation=a[4]+(b[4]-a[4])*t;
}
export function wardenPose(out:WeaponPose,b:Boss,feint:boolean) {
  const keys=b.attackType==='sweep'?sweep:b.attackType==='thrust'?thrust:b.attackType==='break-guard'?guardBreak:slash;
  if(b.action==='windup'){
    let pull=eased(b.actionTime/.24);
    if(feint){
      const t=Math.min(1,Math.max(0,(.66-b.windup)/.40));
      pull*=1-.92*Math.sin(Math.PI*t)**2;
    }
    if(b.windup>.075)blend(out,rest,keys[0],pull);
    else blend(out,keys[0],keys[1],eased(1-b.windup/.075));
  }else if(b.action==='active')blend(out,keys[1],keys[2],eased(b.actionTime/.14));
  else if(b.action==='recover')blend(out,keys[2],rest,eased(b.actionTime/.47));
  else blend(out,rest,rest,0);
}
