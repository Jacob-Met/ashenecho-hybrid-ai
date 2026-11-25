import { expect,test } from 'bun:test';
import { preparationState } from './device-prepare';

const idle={modelReady:false,deviceStatus:'Local heuristic'};
const probe=()=>{throw new Error('Rendering must never query a provider');};
const web={LanguageModel:{availability:probe,create:probe}};
const native={HamonNativeAI:{availability:probe,tactic:probe}};

test('preparation needs an exposed device API and a phase between duels',()=>{
  for(const host of [web,native]){
    expect(preparationState('title',idle,host)).toBe('available');
    expect(preparationState('combat',idle,host)).toBe('combat');
    expect(preparationState('dead',idle,host)).toBe('available');
    expect(preparationState('victory',idle,host)).toBe('available');
  }
  expect(preparationState('title',idle,{})).toBe('unsupported');
  expect(preparationState('title',idle,{LanguageModel:{availability:probe}})).toBe('unsupported');
});

test('pending, paused and ready states expose no repeat action',()=>{
  expect(preparationState('title',{...idle,deviceStatus:'Checking device model'},web)).toBe('checking');
  expect(preparationState('title',{...idle,deviceStatus:'Tactician paused'},web)).toBe('suspended');
  expect(preparationState('combat',{...idle,modelReady:true},web)).toBe('ready');
});
