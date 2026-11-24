import {expect,test} from 'bun:test';
import {BASE_RAIN,RAIN_INDEX_SCALE,RAIN_SEEDS} from './rain';

test('every allocated rain seed round-trips through its GPU material value and survives peak weather',()=>{
  let visible=0,first=0,next=0;
  for(let i=0;i<RAIN_SEEDS;i++){
    const material=Math.fround(-1-i/RAIN_INDEX_SCALE);
    const index=(-material-1)*RAIN_INDEX_SCALE;
    expect(index).toBe(i);expect(material).toBeGreaterThan(-2);
    if(index<BASE_RAIN+(RAIN_SEEDS-BASE_RAIN))visible++;
    if(index<BASE_RAIN+(RAIN_SEEDS-BASE_RAIN)*.6)first++;
    if(index<BASE_RAIN+(RAIN_SEEDS-BASE_RAIN)*.4)next++;
  }
  expect(visible).toBe(RAIN_SEEDS);expect(first).toBe(111);expect(next).toBe(104);
});
