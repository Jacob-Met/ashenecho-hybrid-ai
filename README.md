# AshenEcho

**Steel remembers. So does your enemy.** A rain-swept temple duel, built with TypeScript, raw WebGL 2 and procedural Web Audio. Parry the gatekeeper, break his posture, land a deathblow. A local tactician responds to immediate habits; an optional cloud director changes the next encounter.

![AshenEcho rain temple duel](docs/verification/v1.4.0/02-courtyard.webp)

## Play the development build

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip). Extract it and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux, then open http://localhost:4173. Bun is needed to serve the files; no dependency installation is required. Read the [v1.4.0 development release notes](RELEASE.md) for the verified source, measurements and remaining gates.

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

Version 1.4 adds a two-handed guard-break windup, a visible feint release, a **Deflected** cue after a successful parry, and a frame-interval p95 row in the Director. Simplified lantern ribs save 6,912 triangles in each matched main or shadow pass. Software-render submissions defer when two final-composite queries remain pending, while simulation and actor animation continue. Canvas resizing waits for an admitted draw so the old buffer remains visible during the transition. Browser contexts can recover from failed replacement between duels. The iOS shell includes bounded courtyard recovery after page termination. [Release notes](RELEASE.md) · [Craft comparisons](docs/verification/v1.4.0-craft/)

Clean source `417499d2c3a1187bf49b9464db9d4a8b7982d61c` passed strict TypeScript and 86 Bun tests with 1,471 assertions. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, touch and layout checks, with zero application console/WebGL errors. Both modes used a local retry doctrine and recorded zero cloud calls. Ten game originals and five pause originals were reviewed for this source. The earlier lantern and grip comparisons retain their own source references. [Combat receipt](docs/verification/v1.4.0.json) · [Full-game captures](docs/verification/v1.4.0/)

On SwiftShader, main-thread work p95 was **13.6 ms online and 44.2 ms offline**. The p95 interval between active callbacks that submitted a frame was **650.0 ms and 816.6 ms** respectively. Both modes missed the below-4-ms CPU p95 target. Both modes missed the below-16.6-ms frame-interval p95 target. CPU totals include deferred callbacks. Retry-to-state-reset took 0.4 ms online and 0.5 ms offline. These results establish neither a throughput improvement nor physical hardware performance. [Measurements and earlier failures](RELEASE.md)

The pause fixture checked retained pixels, resize and recovery. Real same-origin history traversal opened a new document. The receipt records the browser’s available restoration diagnostic. The extracted archive matched the built files and three receipts, launched, and entered combat. [Pause receipt](docs/verification/v1.4.0-pause.json) · [Lifecycle receipt](docs/verification/v1.4.0-lifecycle.json) · [Package receipt](docs/verification/v1.4.0-package.json)

Native CI received no runner and executed no Swift. Physical-device model latency, native execution and live Firebase inference remain unverified. `bun run package` creates the ZIP and checksum. `bun run verify:package` checks a fresh extraction. [Firebase setup](FIREBASE_SETUP.md) · [iOS setup](ios/README.md)
