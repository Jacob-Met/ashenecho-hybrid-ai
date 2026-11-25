# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

![AshenEcho rain temple duel](docs/verification/v1.6.0/02-courtyard.webp)

## Play the development build

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip). Extract it and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux, then open http://localhost:4173. Bun is needed to serve the files; no dependency installation is required. Read the [v1.6.0 development release notes](RELEASE.md) for the verified source, measurements and remaining gates.

## Run from source

```sh
bun install
bun run build
bun run dev
```

Open http://localhost:4173. The game runs without Firebase credentials or a device model. The telemetry drawer identifies the source of the last applied tactic. Service worker caching makes a previously opened build available offline.

## Controls

| Action | Keyboard / pointer |
|---|---|
| Move | WASD / arrow keys |
| Attack | J / left click |
| Parry | K / right click |
| Dodge | Space |
| Deathblow | E while the boss is staggered |
| Retry | R |
| Judge telemetry | Tab / I |
| Pause | Esc |

Touch controls are provided on narrow screens. A perfect parry requires the last 150 milliseconds before impact. Dodges provide 250 milliseconds of invulnerability. Retry preserves the next-run doctrine and resets combat immediately.

## Verification

```sh
bunx tsc --noEmit
bun test
bun run build
bun run verify
```

The browser runner uses Chromium with software WebGL support when a hardware GPU is unavailable. Its report distinguishes JavaScript CPU time from browser frame cadence. A software-rendered test is not proof of locked 60 FPS on physical hardware. The report records the actual renderer and measured timings.

## Hybrid AI

The real Firebase AI Logic adapter and native bridge are optional. Without configured credentials, the boss uses a deterministic local director. Without a supported and downloaded device model, immediate tactics use an explicitly labeled heuristic. See [FIREBASE_SETUP.md](FIREBASE_SETUP.md) for setup and [ios](ios/) for the Swift wrapper. Neither fallback is reported as model inference.

## Project layout

- `src/game`, `src/render`: fixed-step combat and WebGL renderer.
- `src/ai`, `src/firebase`, `ios`: tactics, between-run director, service adapters, native wrapper.
- `src/audio`, `src/ui`: synthesized audio and minimal interface.
- `tests`: simulation contracts and actual browser playthrough.
- `scripts`: Bun-only build and static server.

The original SPEC.md and Apache-2.0 LICENSE are retained. No external images, fonts, game assets, or runtime framework are required.

## Development build evidence

Version 1.6 preserves the waveform of a stolen combat note throughout its release and cancels a pending replacement if another cue takes its slot. Eight logical slots now use 16 oscillators; the complete preallocated graph has 43 nodes, with no node growth in the tested cue sequences. The Director skips a redundant Firestore history query when three valid local runs already fill its prompt. [Release notes](RELEASE.md) · [Offline audio evidence](docs/verification/v1.6.0-audio/)

Clean source `62b6788f778ea880287afe734006d4c794e3c133` passed strict TypeScript and 92 Bun tests with 2,355 assertions. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, touch checks and lifecycle checks. Ten game originals and five pause originals passed visual review. Both runs used a local retry doctrine and made zero cloud calls. [Combat receipt](docs/verification/v1.6.0.json) · [Game captures](docs/verification/v1.6.0/)

On SwiftShader, CPU p95 measured **65.2 ms online / 15.7 ms offline**. Active submission-interval p95 measured **949.9 ms / 749.9 ms**. Synchronous retry reset took 0.5 ms / 0.4 ms; first observed subsequent submission took 906.2 ms / 69.8 ms. Both modes missed the below-4-ms CPU p95 and below-16.6-ms submission-interval p95 targets. The online run also missed the below-500-ms observed retry-submission target; the offline run met it. The observation includes RAF delay and is not GPU completion or physical paint. Hardware performance and actual model latency remain unverified.

The extracted ZIP matched the built files and source-matched combat, lifecycle and pause receipts, then entered combat. The sky draw-order experiment was rejected after both paired timing comparisons regressed. Native compilation and live Firebase inference still require separate validation. [Package receipt](docs/verification/v1.6.0-package.json) · [Rejected experiment](docs/verification/v1.6.0-sky/) · [Previous v1.5 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/82627daf21dfccc15b1a41b4117ce2ff8a9befec/RELEASE.md)
