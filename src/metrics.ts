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
