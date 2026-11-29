# Firebase and device model setup

The cold build is playable with no credentials. Its telemetry says **Local heuristic** and **Local director**. This is the expected default, not a model-inference claim.

The local director can adapt Broken Cadence to parry timing without a configured project. It requires a complete five-bin histogram and at least three successful parries. When at least 75% of successes began 90–150 ms before impact, the next encounter uses more delayed feints. When at least 75% began less than 60 ms before impact, it shifts attack weight from slash to thrust. Sparse, mixed or incomplete evidence keeps the original behavior. This deterministic rule retains the `local` source.

Third-Stroke Vigil uses a three-strike combo when that local doctrine is earned after at least two recorded three-attack chains. One chain retains the earlier behavior. Guard, dodge and precise-parry styles keep their existing precedence; this response does not invoke a model.

## Web cloud director

1. Register a web app in your Firebase project and enable Firebase AI Logic with the Gemini Developer API provider.
2. Enable anonymous Firebase Authentication. Anonymous identity isolates each installation's run documents. Identity across devices requires linking the anonymous user to a sign-in provider; this game does not yet provide account-linking UI.
3. Create Firestore in a dedicated development project and deploy this repository's `firestore.rules`. Users can read their own `users/{uid}/runs` documents and create a structured run record; other user paths are denied. Server rules, not the visible Firebase API key, provide access control.
4. Copy `.env.example` to `.env` and enter the public web app configuration. Set `FIREBASE_AI_MODEL` to a Gemini model available in your project. Do not enter service-account or admin credentials.
5. Register the web app with App Check using reCAPTCHA Enterprise and set `FIREBASE_APPCHECK_SITE_KEY`. Check successful requests before enabling enforcement in the console.
6. Optionally set `FIREBASE_REMOTE_CONFIG=true` and publish a string parameter named `director_model`. It is fetched only between runs with a short timeout.
7. Rebuild with `bun run build`. Public configuration is compiled into the browser bundle. Keep `.env` untracked.

The adapter imports `getAI`, `GoogleAIBackend`, `getGenerativeModel` and `InferenceMode` from the installed `firebase/ai` SDK. It uses `InferenceMode.PREFER_ON_DEVICE` for next-duel doctrine, validates the returned `ON_DEVICE` or `IN_CLOUD` source, and applies JSON validation and numeric bounds. The separate, in-combat tactician is device-only. Auth, history reads and optional Remote Config precede between-run inference. A new fight or Airplane mode aborts pending inference; a missed deadline returns a local doctrine. The game never waits for the network to simulate or render.

The prompt uses the latest trace plus up to three earlier sanitized runs. Valid local snapshots take precedence. With three local snapshots, the Director skips a redundant Firestore history read; with fewer, it queries to fill missing slots. Authenticated run writes remain enabled. This behavior is covered by mocked SDK transport tests, not a live latency measurement.

## Local App Check debugging

Use a private development bootstrap to set `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` before App Check initializes. Register the generated development token in Firebase Console > App Check. Do not commit or distribute a registered token or put it into the public build allowlist. A production build uses its registered production provider.

## Browser on-device tactician

Use **Prepare device model** in the Director drawer before entering a duel or after it ends. Starting combat cancels unfinished preparation; an already-prepared device stays available. This user gesture checks the actual Prompt API capability. If a model must download, complete preparation online before Airplane mode. The game does not invent a model version from the browser name.

With Firebase configuration, preparation uses `InferenceMode.ONLY_ON_DEVICE` and `initializeDeviceModel()`. Each response must report an on-device inference source. Without Firebase configuration, a supported native browser Prompt API can still provide local inference. Unsupported combinations retain the clearly labeled heuristic.

The raw browser path keeps an untouched session template when clone() is available. Its working conversational context is replaced after six submissions and at each run end. Older implementations without cloning replace only an already-installed model session between runs; once their six-prompt budget is exhausted, local rules cover the remainder of that duel. If automatic context replacement fails, use **Prepare device model** between duels to retry. A later successful automatic replacement can also restore the adapter. These boundaries prevent old-duel context from silently influencing a new fight.

Combat observations run after every fixed simulation step. Repeated actions within a 1.6 simulation-second history (2.2 seconds for successful blocked strikes) can trigger a decision on the same step, subject to a 1.25-second gap between decisions and a 2.5-second gap before repeating the same tactic. Quiet local heartbeats begin after one second and recur every four seconds; they do not invoke a device model. The total decision clock begins when a habit is observed. The drawer separates that total from observation wait and model request elapsed time, showing a dash when no model was requested. Tactical inference has a 120 ms acceptance cutoff measured from dispatch and a local fallback. Deliberate cooldown, event-loop delay and validation contribute to total time; the cutoff does not guarantee end-to-end response time. A deadline fallback retains the failed request duration while naming the applied backend as heuristic. Model-ready state does not imply every decision came from the model.

## Offline demonstration

Open the built game once and wait for service worker installation. Prepare the device model if supported. Activate the Director drawer's Airplane mode, disable actual connectivity, reload the cached game, and play. No cloud request should start. The Airplane choice survives reload where local storage is available. Press Prepare device model again after each reload for installed-model inference; preparation remains a user gesture. Turn Airplane mode off before ending a later online run to allow the between-run cloud director. Local rules remain available even without a downloaded model.

A fresh, uncached web URL cannot download itself without connectivity. Native iOS bundles include the web assets. A browser offline toggle is not a substitute for physical-device airplane-mode evidence.

## Native iOS

See `ios/README.md` for the pinned Firebase package, WKWebView bridge, bundled assets and model availability checks. iOS compilation, signing and physical-device inference require a supported Apple environment and are not verified by Linux TypeScript or Chromium tests.

## Release evidence

`bun run verify` records backend, renderer, JavaScript CPU timings, actual offline state, retry latency and combat outcomes. Without project credentials it validates local fallback only. Cloud generation, Firestore permissions, App Check enforcement and device-model latency also need proof against a configured project and supported device before submission.

## Combat data

Dodge totals include every accepted dodge. Left and right counts include only a resolved horizontal movement component; pure forward and backward movement contributes to neither bucket. Neutral dodge input records the resulting sidestep. Earlier saved traces are retained as recorded.

Up to three recent bounded combat traces are retained in localStorage, including offline runs. A later configured online director request can include this history. A failed cloud generation can still save its trace with a local-source doctrine to the authenticated user’s Firestore collection. Clear this origin’s site data to remove the local journal. Native WKWebView cloud requests use the web App Check setup, whose live device attestation remains unverified.
