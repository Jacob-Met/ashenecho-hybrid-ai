import {expect,test} from 'bun:test';
import {desktop,recordRenderer} from './qa/record-renderer';

function duel(rendererName='SwiftShader'){
  const r=recordRenderer(rendererName,384,true);
  r.game.start();
  const s=r.game.state,dt=1/60;
  const input={moveX:0,moveZ:0,attack:false,parry:false,dodge:false,deathblow:false,block:false};
  r.step();r.step();
  function parry(){
    const previous=s.trace.parries;
    for(let i=0;i<300&&s.trace.parries===previous;i++){
      input.parry=s.boss.action==='windup'&&s.boss.windup<.09;
      r.game.step(dt,input);r.step();
    }
    expect(s.trace.parries).toBe(previous+1);
    return [s.player.x*.55+s.boss.x*.45,s.player.z*.55+s.boss.z*.45] as const;
  }
  function expire(){
    // Walk away so the admitted camera/actors differ from the original contact.
    input.moveX=1;
    for(let i=0;i<30;i++){r.game.step(dt,input);r.step();}
    input.moveX=0;expect(s.flash).toBe(0);
  }
  function admit(){r.ready.add(1);r.ready.add(2);expect(r.step()).toBe(true);}
  return {r,s,parry,expire,admit};
}
test('a deferred real parry draws the latest captured contact once after its flash expires',()=>desktop(()=>{
  const {r,s,parry,expire,admit}=duel();
  try{
    const first=parry();expire();const latest=parry();expire();
    expect(Math.abs(latest[0]-first[0])).toBeGreaterThan(.2);
    expect(Math.abs(s.player.x*.55+s.boss.x*.45-latest[0])).toBeGreaterThan(.2);
    expect(r.composites).toBe(2);
    admit();expect(r.sparks).toHaveLength(38);expect(r.composites).toBe(3);
    for(let i=0;i<38;i++){
      const p=r.sparks[i]!;
      expect(p[0]).toBeCloseTo(latest[0]+Math.sin(i*2.4)*.5,5);
      expect(p[1]).toBeCloseTo(1.68+Math.sin(i*4.353)*.5,5);
      expect(p[2]).toBeCloseTo(latest[1]+Math.cos(i*2.4)*.5,5);
    }
    // The retained feedback lives only in that submitted frame.
    expect(s.flash).toBe(0);const draws=r.renderer.stats.drawCalls;
    admit();expect(r.sparks).toHaveLength(0);expect(r.renderer.stats.drawCalls).toBe(draws);
  }finally{r.renderer.dispose();}
}));
test('suspension, terminal phase and new run discard a deferred contact',()=>desktop(()=>{
  for(const reason of ['suspend','terminal','retry']){
    const {r,s,parry,expire,admit}=duel();
    try{
      parry();expire();
      if(reason==='suspend')r.renderer.clearTransientFeedback(s); // No intervening paused RAF.
      else if(reason==='terminal')s.phase='dead';
      else r.game.start();
      admit();expect(r.sparks).toHaveLength(0);
    }finally{r.renderer.dispose();}
  }
}));
test('an uncapped renderer displays the native flash and never replays it after expiry',()=>desktop(()=>{
  const {r,parry,expire,admit}=duel('recording hardware');
  try{
    const contact=parry();
    expect(r.sparks).toHaveLength(38);
    expect(r.sparks[0]![0]).toBeCloseTo(contact[0],5);
    expect(r.sparks[0]![2]).toBeCloseTo(contact[1]+.1,5);
    expire();admit();expect(r.sparks).toHaveLength(0);expect(r.renderer.stats.deferredFrames).toBe(0);
  }finally{r.renderer.dispose();}
}));
