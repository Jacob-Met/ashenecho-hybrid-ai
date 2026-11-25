import {expect,test} from 'bun:test';
import {stepPulse,type ArenaState} from '../game/pulse';
import {BELL_PIVOT_Y,bellRecoil} from './gate-bell';
import {desktop,recordRenderer} from './qa/record-renderer';

test('the six bell parts share a fixed pivot; all three streams settle exactly on release, cancellation or retry',()=>desktop(()=>{
  for(const end of ['wave','cancel','retry']){
    const original=new Map<object,Float32Array>();
    const writes:{buffer:object;rest:Float32Array;pose:Float32Array}[]=[];
    let building=true;
    const r=recordRenderer('test GPU',768,false,(buffer,data,start,count)=>{
      if(building){original.set(buffer,data.slice(0,count));return;}
      const baseline=original.get(buffer);
      if(baseline&&start+count<=baseline.length)
        writes.push({buffer,rest:baseline.slice(start,start+count),pose:data.slice(start,start+count)});
    });
    try{
      building=false;
      r.game.start();
      const s=r.game.state as ArenaState,p=s.arenaPulse!;
      s.boss.action='windup';r.step();
      expect(writes).toHaveLength(0); // Ordinary boss bell does not move the gate.
      r.game.applyDoctrine({...s.doctrine,hazard:.7});p.time=0;
      const emit=()=>{};stepPulse(s,p,1/60,false,emit);expect(p.phase).toBe('warning');
      stepPulse(s,p,.15,false,emit);
      const angle=bellRecoil(s);expect(angle).toBeGreaterThan(.24);
      for(let stream=0;stream<3;stream++)r.step();
      expect(writes).toHaveLength(9);
      expect(new Set(writes.map(w=>w.buffer)).size).toBe(9);
      expect(writes.reduce((n,w)=>n+w.pose.byteLength,0)).toBe(3*384);
      for(const {rest,pose} of writes){
        for(let j=0;j<rest.length;j+=16){
          const y=rest[j+7]!,clapper=y<2.8,a=clapper?-.45*angle:angle;
          expect(pose[j+3]).toBeCloseTo((BELL_PIVOT_Y-y)*Math.sin(a),6);
          expect(pose[j+7]).toBeCloseTo(BELL_PIVOT_Y+(y-BELL_PIVOT_Y)*Math.cos(a),6);
          expect(pose[j+11]).toBe(rest[j+11]);
          expect(pose[j+1]!/rest[j]!).toBeCloseTo(Math.sin(a),6);
          expect(pose[j+5]!/rest[j+5]!).toBeCloseTo(Math.cos(a),6);
          // The unclamped shell/rims stay coaxial; the opposing clapper stays within the .419m lip.
          if(clapper)expect(Math.abs(pose[j+3]!-(BELL_PIVOT_Y-2.85)*Math.sin(angle))+.09).toBeLessThan(.419);
        }
      }
      writes.length=0;r.step();expect(writes).toHaveLength(0);
      if(end==='retry')r.game.retry();
      else if(end==='cancel'){s.boss.action='stagger';stepPulse(s,p,1/60,false,emit);}
      else {stepPulse(s,p,p.time+1e-8,false,emit);expect(p.phase).toBe('wave');}
      for(let stream=0;stream<3;stream++)r.step();
      expect(writes).toHaveLength(9);
      for(const w of writes)expect(new Uint8Array(w.pose.buffer)).toEqual(new Uint8Array(w.rest.buffer));
      writes.length=0;r.step();expect(writes).toHaveLength(0);
    }finally{r.renderer.dispose();}
  }
}));
