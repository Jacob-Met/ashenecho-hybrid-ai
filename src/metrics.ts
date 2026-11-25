/** Exact existing p95 order statistic, with caller-owned scratch and no heap work. */
export function percentile95(source:Float64Array,count:number,scratch:Float64Array):number {
  const n=Math.min(source.length,scratch.length,Math.max(0,Math.floor(count)));
  if(n===0)return 0;
  for(let i=0;i<n;i++)scratch[i]=source[i];
  const rank=Math.min(n-1,Math.floor(n*.95));
  let left=0,right=n-1;
  while(left<right){
    const pivot=scratch[(left+right)>>>1];
    let i=left,j=right;
    while(i<=j){
      while(scratch[i]<pivot)i++;
      while(scratch[j]>pivot)j--;
      if(i<=j){const value=scratch[i];scratch[i]=scratch[j];scratch[j]=value;i++;j--;}
    }
    if(rank<=j)right=j;
    else if(rank>=i)left=i;
    else break;
  }
  return scratch[rank];
}

/** Work between actual presentations, including callbacks that defer GPU submission. */
export class PresentationTiming {
  interval=0;cpu=0;simulation=0;render=0;uiAudio=0;
  private last=-1;
  private pendingCPU=0;private pendingSimulation=0;private pendingRender=0;private pendingUIAudio=0;
  reset(){
    this.last=-1;
    this.pendingCPU=0;this.pendingSimulation=0;this.pendingRender=0;this.pendingUIAudio=0;
  }
  record(now:number,active:boolean,submitted:boolean,cpu:number,simulation:number,render:number,uiAudio:number):boolean {
    if(!active){this.reset();return false;}
    this.pendingCPU+=cpu;this.pendingSimulation+=simulation;this.pendingRender+=render;this.pendingUIAudio+=uiAudio;
    if(!submitted)return false;
    const sampled=this.last>=0;
    if(sampled){
      this.interval=now-this.last;this.cpu=this.pendingCPU;this.simulation=this.pendingSimulation;
      this.render=this.pendingRender;this.uiAudio=this.pendingUIAudio;
    }
    this.last=now;
    this.pendingCPU=0;this.pendingSimulation=0;this.pendingRender=0;this.pendingUIAudio=0;
    return sampled;
  }
}
