# AshenEcho v1.0.0 — development release

Steel remembers. A complete offline-capable temple duel with a raw WebGL 2 renderer, fixed-step sword combat, procedural sound, minimalist HUD, optional device models, a between-run Firebase director, and a native Swift shell.

## Play

Download [the prebuilt web package](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun is needed to serve the prebuilt files; no dependency installation is required. Open http://localhost:4173.

WASD/arrows move, J attacks, K deflects (hold to guard), Space dodges, E finishes a staggered warden, R retries, I opens the Director, and Escape pauses. Phones have touch controls.

## What this release verifies

The build source is pinned in `build.json` and the browser receipt. The real-input browser gate covers online and real browser-offline runs, a service-worker reload, timed parry, death, retry, four-parry posture break, deathblow, pause/resume, keyboard movement and touch attack. Both runs have zero console/WebGL errors. Desktop and phone screenshots were visually reviewed.

23 Bun tests cover exact 150 ms parry and 250 ms dodge boundaries, fractional 60 ms hitstop, buffered deathblow input, bell counterplay, bounded doctrines, model cancellation, transport isolation, and honest decision latency.

## Recorded measurements

The verified source is [19a644907073](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/19a6449070733ebb9716af3f1b844b776f6665f3). The package contains that exact build; all extracted dist bytes matched before a fresh-launch Chromium check entered combat without errors. The ZIP is 127,032 bytes and its checksum is in [SHA256SUMS](artifacts/SHA256SUMS).

| Check | Online | Airplane + actual browser offline |
|---|---:|---:|
| Full combat playthrough | Passed | Passed |
| Console / WebGL errors | 0 | 0 |
| JavaScript CPU p95 | 3.0 ms | 4.3 ms |
| Browser frame interval p95 | 1,300 ms | 1,399.9 ms |
| Retry handler to combat reset | 0.4 ms | 0.4 ms |

CPU p95 below 4 ms passed online and missed offline. Retry measures the synchronous state reset, not time to the next painted frame. The actual renderer was Chromium 158 / ANGLE Vulkan SwiftShader at a 704×396 internal framebuffer. Desktop captures include native-resolution UI at 1920×1080; phone captures are 390×844.

See the [full combat receipt](docs/verification/v1.0.0.json), [fresh-package receipt](docs/verification/v1.0.0-package.json), and [eight screenshots](docs/verification/v1.0.0/).

## Limits of the evidence

This is a development release. The browser runner uses SwiftShader software rendering and does not meet the hardware 60 FPS target. Real on-device model latency, a live configured Firebase project, Xcode compilation, native signing and physical iOS execution remain unverified. The default build uses accurately labeled local rules and a local director; no model result is fabricated.

See `FIREBASE_SETUP.md`, `ios/README.md`, and the versioned JSON receipt for configuration and exact measurements. The repository remains private; no competition submission or public deployment has been made.
