import type { FirebaseOptions } from 'firebase/app';

export const env = typeof __ASHENECHO_ENV__ === 'undefined' ? {} : __ASHENECHO_ENV__;
export const firebaseOptions:FirebaseOptions = { apiKey:env.FIREBASE_API_KEY, projectId:env.FIREBASE_PROJECT_ID,
  appId:env.FIREBASE_APP_ID, authDomain:env.FIREBASE_AUTH_DOMAIN, messagingSenderId:env.FIREBASE_MESSAGING_SENDER_ID,storageBucket:env.FIREBASE_STORAGE_BUCKET };
export const configured = Boolean(firebaseOptions.apiKey && firebaseOptions.projectId && firebaseOptions.appId);
