// Firebase Auth, Firestore Lite, App Check and Remote Config can queue HTTP work
// internally. Their public APIs lack per-operation abort signals. In this standalone
// game these hosts belong exclusively to the between-run director.
const services = new Set([
  'identitytoolkit.googleapis.com','securetoken.googleapis.com','firestore.googleapis.com',
  'firebasevertexai.googleapis.com','firebaseappcheck.googleapis.com','content-firebaseappcheck.googleapis.com',
  'firebaseinstallations.googleapis.com','firebaseremoteconfig.googleapis.com','firebaseremoteconfigrealtime.googleapis.com'
]);
let boundary:{signal:AbortSignal; onInference:()=>void} | undefined;
let installed = false;

export function allowBetweenRunRequests(signal:AbortSignal,onInference:()=>void) {
  boundary = {signal,onInference};
  if (installed) return;
  const original = globalThis.fetch.bind(globalThis);
  const guarded = async (resource:RequestInfo | URL, options?:RequestInit) => {
    const address = resource instanceof Request ? resource.url : String(resource);
    // SDK endpoints are absolute HTTPS URLs. App assets, service workers and other hosts pass through.
    if (!address.startsWith('https://')) return original(resource,options);
    const url = new URL(address);
    if (!services.has(url.hostname)) return original(resource,options);
    const active = boundary;
    if (!active || active.signal.aborted) throw new DOMException('Between-run window closed','AbortError');
    const caller = options?.signal ?? (resource instanceof Request ? resource.signal : undefined);
    const combined = caller ? AbortSignal.any([active.signal,caller]) : active.signal;
    combined.throwIfAborted();
    if (url.hostname==='firebasevertexai.googleapis.com' && url.pathname.endsWith(':generateContent')) active.onInference();
    return original(resource,{...options,signal:combined});
  };
  Object.assign(guarded,globalThis.fetch);
  Object.defineProperty(globalThis,'fetch',{...Object.getOwnPropertyDescriptor(globalThis,'fetch'),value:guarded});
  installed = true;
}
