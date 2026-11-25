# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

![AshenEcho rain temple duel](docs/verification/v1.8.0/02-courtyard.webp)

## Play the development build

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip). Extract it and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux, then open http://localhost:4173. Bun is needed to serve the files; no dependency installation is required. Read the [v1.8.0 development release notes](RELEASE.md) for the verified source, measurements and remaining gates.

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

Touch controls appear when the primary pointer is coarse. A staggered Warden shows **Tap Finish** with touch controls and **E Deathblow** with a fine pointer. A perfect parry requires the last 150 milliseconds before impact. Dodges provide 250 milliseconds of invulnerability. Retry preserves the next-run doctrine and resets combat immediately.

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

Version 1.8 corrects lateral dodge traces and makes the finisher hint follow the primary pointer capability. Forward and backward dodges still count as dodges but no longer count as rightward movement. The same pointer query controls touch visibility and the stagger hint. A software mesh experiment was rejected after its first color and shadow comparisons failed; no performance gain was measured. [Release notes](RELEASE.md) · [Finisher evidence](docs/verification/v1.8.0-finish/) · [Rejected experiment](docs/verification/v1.8.0-box-caps/)

Clean source `4039b905f88e52d79962c4f99db5158eb239358c` passed strict TypeScript and 96 Bun tests with 2,723 assertions. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, touch and lifecycle checks. Ten final game originals and five pause originals passed visual review. Both playthroughs used a local retry doctrine and made zero cloud calls. [Combat receipt](docs/verification/v1.8.0.json) · [Game captures](docs/verification/v1.8.0/)

On SwiftShader, CPU p95 measured **12.5 ms online / 24.0 ms offline**. Active submission-interval p95 measured **616.6 ms / 516.7 ms**. Synchronous retry reset took 0.3 ms in both modes; the first observed subsequent submission took 447.8 ms / 70.3 ms. Both modes missed the below-4-ms CPU p95 and below-16.6-ms submission-interval p95 targets. Both first observed retry submissions were below 500 ms in this run. The observation includes RAF delay and is not GPU completion or physical paint. This is not a controlled comparison with earlier releases. Hardware performance and actual model latency remain unverified.

The extracted ZIP matched all built files and the source-matched combat, lifecycle and pause receipts, then entered combat. Native compilation, physical iOS behavior and live Firebase inference still require separate validation. [Package receipt](docs/verification/v1.8.0-package.json) · [Previous v1.7 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/35254528b6cd89230fb5bcb0bdadcd7c01e4b365/RELEASE.md)
