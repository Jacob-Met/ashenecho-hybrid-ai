import { getApps, initializeApp } from 'firebase/app';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import { firebaseOptions } from './config';

export function gameApp(name:'AshenEcho'|'AshenEchoDevice' = 'AshenEcho') {
  return getApps().find(app => app.name === name) ?? initializeApp(firebaseOptions, {name,automaticDataCollectionEnabled:false});
}

export function gameAI(deviceOnly = false) {
  // The SDK captures Auth and App Check providers on first getAI. Keep device warm-up
  // independent so it cannot initialize the cloud service ahead of attestation.
  return getAI(gameApp(deviceOnly ? 'AshenEchoDevice' : 'AshenEcho'),{backend:new GoogleAIBackend()});
}
