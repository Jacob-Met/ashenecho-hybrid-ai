# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

![AshenEcho rain temple duel](docs/verification/v1.0.0/02-courtyard.webp)

## Play the development build

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip). Extract it and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux, then open http://localhost:4173. Bun is needed to serve the files; no dependency installation is required. Read the [v1.0.0 development release notes](RELEASE.md) for the verified source, measurements and remaining gates.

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

The source-pinned v1.0.0 browser gate completed online and real browser-offline playthroughs: timed parry, death, instant retry, posture break and deathblow. Pause/resume, keyboard movement, mobile touch and cached offline reload passed, with zero console/WebGL errors. TypeScript reported zero errors and all 23 Bun tests passed. The [full report](docs/verification/v1.0.0.json) records the exact source commit, renderer and timings. All eight screenshots were visually reviewed.

That run used Chromium 158 and SwiftShader at a 704×396 internal framebuffer. Desktop screenshots are 1920×1080, including native-resolution UI. JavaScript CPU p95 measured 3.0 ms online and 4.3 ms offline; the offline CPU target and software frame cadence missed their targets. These are development measurements, not hardware or iOS certification. The [earlier integration report](docs/verification/first-browser-pass.json) is retained separately.

The [prebuilt-package check](docs/verification/v1.0.0-package.json) extracted the ZIP, matched every bundled dist file against the verified build, ran its local launcher, and entered combat in Chromium without errors. The browser CI workflow is available by manual dispatch. Its first GitHub-hosted attempt failed before a runner was allocated, without executing any steps. Local verification uses the normal packaged headless-shell binary when installed; `CHROMIUM_PATH` can select another supported Chromium executable.

`bun run package` creates the prebuilt web ZIP with local launchers and the license. Open the source Xcode project separately for native iOS development.
