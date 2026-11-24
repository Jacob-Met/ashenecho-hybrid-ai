import {localDoctrine} from './ai/doctrine';
import type {CombatTrace,Doctrine,Game} from './types';

/** Make retry adaptive immediately; only the same ended run may accept its cloud result. */
export async function prepareNextDuel(game:Game,trace:CombatTrace,direct:(trace:CombatTrace)=>Promise<Doctrine>,canApply?:()=>boolean):Promise<void> {
  const endedRun=game.state.run;
  game.applyDoctrine(localDoctrine(trace));
  const doctrine=await direct(trace);
  if((canApply?.()??true)&&game.state.run===endedRun&&(game.state.phase==='dead'||game.state.phase==='victory')){
    game.applyDoctrine(doctrine);
  }
}
