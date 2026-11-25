# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

![AshenEcho rain temple duel](docs/verification/v1.2.0/02-courtyard.webp)

## Play the development build

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip). Extract it and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux, then open http://localhost:4173. Bun is needed to serve the files; no dependency installation is required. Read the [v1.2.0 development release notes](RELEASE.md) for the verified source, measurements and remaining gates.

## Run from source

```sh
bun install
bun run build
bun run dev
```

Open http://localhost:4173. The game runs without Firebase credentials or a device model. The telemetry drawer names the actual backend. Service worker caching makes a previously opened build available offline.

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

The source-pinned v1.2.0 gate completed online and actual browser-offline parry, death, adaptive retry, posture break and deathblow. Airplane mode survived a cached reload with connectivity disabled. Movement, pause/resume, touch, live trace readouts and portrait/landscape bounds passed with zero console/WebGL errors. TypeScript reported zero errors; all 48 Bun tests passed. The [full report](docs/verification/v1.2.0.json) records source, renderer and timings. All ten full-game screenshots and targeted craft captures were visually reviewed.

Chromium 158 used SwiftShader with a 704×396 internal desktop framebuffer and native-resolution HTML/CSS UI. Main-thread frame-work p95 was 3.1 ms online and 13.8 ms offline. Offline CPU and both frame-time targets missed. Physical hardware performance and model latency remain unmeasured. Historical [v1.0](docs/verification/v1.0.0.json) and [v1.1](docs/verification/v1.1.0.json) evidence remain separate.

The [lifecycle gate](docs/verification/v1.2.0-lifecycle.json) separates synthetic checks from actual history-cache eligibility. Synthetic parking/restoration passed; actual history traversal did not use the cache and Chromium reported a masked reason. The [package check](docs/verification/v1.2.0-package.json) matched extracted bytes and both receipts, ran the launcher and entered combat without errors. Packaging rejects stale evidence and builds from uncommitted source.

`bun run package` creates the ZIP and checksum; `bun run verify:package` checks its fresh extraction. Browser CI is available by manual dispatch; the first GitHub-hosted attempt failed before runner allocation and executed no steps. `CHROMIUM_PATH` selects another supported executable. Open Xcode separately for native development. [Release notes](RELEASE.md) describe current behavior, the rejected sky optimization and remaining gates.
