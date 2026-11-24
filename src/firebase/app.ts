import { getApps, initializeApp } from 'firebase/app';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { firebaseOptions } from './config';

export function gameApp() {
  return getApps().find(app => app.name === 'AshenEcho') ?? initializeApp(firebaseOptions, {name:'AshenEcho',automaticDataCollectionEnabled:false});
}
export function gameAI() { return getAI(gameApp(),{backend:new GoogleAIBackend()}); }
