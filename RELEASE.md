# AshenEcho v1.1.0 — development release

Steel remembers. This wave refines the offline duel, its combat evidence, audio lifetime and renderer submission cost.

## Play

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun is needed to serve the files; no dependency installation is required. Open http://localhost:4173.

WASD/arrows move, J strikes, K deflects (hold to guard), Space dodges, E finishes a staggered warden, R retries, I opens the Director, and Escape pauses. Phones have touch controls.

## Changes

- Airplane mode persists across reloads where local storage is available. The browser gate turns it on before disconnecting and confirms the cached reload keeps it on.
- The Director displays current-duel parries, five timing bands and left/right dodge bias. Touch Finish stays disabled until posture breaks.
- Retry ends the previous duel’s audio while preserving one rain loop. Taiko follows simulation time, pause/background mute audio, and failed initialization can recover on the next gesture.
- The renderer retains stable texture bindings and skips unchanged uniforms. The profiler computes the same exact p95 order statistic with caller-owned scratch and selection instead of full sorting.
- Build metadata records uncommitted source. Packaging requires a passing matching browser receipt and replaces the archive only after the new ZIP is ready. A negative check confirmed stale evidence is rejected without replacing the prior verified archive.

## Recorded evidence

The source is [a7dec2657cb5](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/a7dec2657cb56e16f6bc8cc60fd5990b0ecdb578), tree `8e467a688b672cfb9d02a3d3d205a508c397df08`, with no uncommitted changes. TypeScript reported zero errors. All **27 Bun tests / 260 assertions** passed. The full real-input online and actual browser-offline runs completed timed parry, death, doctrine mutation, retry, posture break and deathblow. Pause/resume, movement, touch input and portrait/landscape bounds also passed.

| Measurement | Online | Airplane + actual browser offline |
|---|---:|---:|
| Functional playthrough | Passed | Passed |
| Console / WebGL errors | 0 | 0 |
| JavaScript CPU p95 | 4.6 ms | 3.0 ms |
| Browser frame interval p95 | 1016.6 ms | 700.0 ms |
| Retry handler to combat reset | 1.7 ms | 1.8 ms |

The CPU target below 4 ms missed online and passed offline. Both software-rendered frame-time targets missed. Retry measures synchronous state reset, not the next painted frame. The actual renderer was Chromium 158 / ANGLE Vulkan SwiftShader. Desktop captures include native-resolution UI at 1920×1080 over a 704×396 internal framebuffer; phone captures include 390×844 portrait and 844×390 landscape.

The ZIP is **128,916 bytes**. A fresh extraction matched every dist file, launched with `sh START.sh`, and entered combat without errors. See [SHA256SUMS](artifacts/SHA256SUMS), the [combat receipt](docs/verification/v1.1.0.json), [package receipt](docs/verification/v1.1.0-package.json), and [ten screenshots](docs/verification/v1.1.0/).

## Remaining work

This is a development release. Hardware 60 FPS, actual on-device model latency, a configured live Firebase project, Xcode compilation, signing and physical iOS execution remain unverified. Default play uses explicitly labeled local rules and a local director.

The desktop Director capture caught values before the next scheduled UI refresh; the phone Director check waited for the live trace to match. Immediate repaint on opening is queued for the next wave, alongside held-input cleanup on backgrounding.

Source and release evidence are published to private main through the GitHub connector. Version tags are local: CLI pushes have no GitHub credentials, and the connector exposes no tag-creation operation. No public deployment or competition submission has been made.

See [Firebase setup](FIREBASE_SETUP.md), [native setup](ios/README.md), and the [v1.0.0 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/8aca0754dc1739da052cb66f756142d279a03348/RELEASE.md).
