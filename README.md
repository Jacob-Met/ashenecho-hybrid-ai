# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

![AshenEcho rain temple duel](docs/verification/v1.5.0/02-courtyard.webp)

## Play the development build

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip). Extract it and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux, then open http://localhost:4173. Bun is needed to serve the files; no dependency installation is required. Read the [v1.5.0 development release notes](RELEASE.md) for the verified source, measurements and remaining gates.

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

Version 1.5 lets the local Broken Cadence doctrine distinguish early parries from last-moment ones when the completed duel supplies enough consistent evidence. It can increase delayed feints or favor shorter-windup thrusts. The software renderer can hold the latest unseen parry contact until its next admitted combat frame. Combat controls have at least 44 × 44 CSS-pixel hit targets in the tested mobile layouts. [Release notes](RELEASE.md)

Clean source `19c4a073f074eca06262289c4216f4371730e1ee` passed strict TypeScript and 91 Bun tests with 2,317 assertions. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, and touch and layout checks. Ten final game originals and five final pause originals passed visual review. The separate touch and parry-feedback fixtures retain their own source identities. Both playthroughs used a local retry doctrine and recorded zero cloud calls. [Combat receipt](docs/verification/v1.5.0.json) · [Game captures](docs/verification/v1.5.0/)

On SwiftShader, main-thread CPU p95 was **34.6 ms online and 31.3 ms offline**. The p95 interval between active callbacks that submitted a frame was **816.5 ms and 866.7 ms**, respectively. Both modes missed the below-4-ms CPU p95 target. Both modes missed the below-16.6-ms frame-interval p95 target. CPU totals include deferred callback work. Retry-to-combat reset took 0.4 ms online and 0.4 ms offline. Physical hardware performance and actual device-model latency remain unverified. [Measurements and limitations](RELEASE.md)

The extracted archive matched built files and the combat, lifecycle and pause receipts, then entered combat. Real same-origin history traversal opened a new document. The receipt records the browser’s available restoration diagnostic. Native compilation and live Firebase inference require separate validation. [Package receipt](docs/verification/v1.5.0-package.json) · [Lifecycle receipt](docs/verification/v1.5.0-lifecycle.json) · [Previous v1.4 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/3a301f8b2544c9d82c1593a32124143383138e99/RELEASE.md)
