# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

## Run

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

The first integrated browser gate completed both online and real browser-offline playthroughs: timed parry, death, instant retry, posture break and deathblow. Pause/resume, keyboard movement, mobile touch, and cached offline reload also passed, with zero console/WebGL errors. See [the measured report](docs/verification/first-browser-pass.json).

That run used Chromium 158 and SwiftShader at a 704×396 internal framebuffer. Desktop screenshots are 1920×1080, including native-resolution UI. JavaScript CPU p95 measured 5.4 ms online and 2.5 ms offline; software frame cadence missed the 60 FPS target. These are environment-limited development measurements, not hardware or iOS certification.

The browser CI workflow is available by manual dispatch. Its first GitHub-hosted attempt failed before a runner was allocated, without executing any steps. Local verification uses the normal packaged headless-shell binary when installed; `CHROMIUM_PATH` can select another supported Chromium executable.

`bun run package` creates a small prebuilt web ZIP with local launchers and the license. The ZIP requires Bun to serve its files but needs no dependency installation. Open the source Xcode project separately for native iOS development.
