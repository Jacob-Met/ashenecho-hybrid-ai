# AshenEcho v1.8.0 — development release

The Warden now receives an accurate lateral dodge trace, and a touch player sees **Tap Finish** when his posture breaks.

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun serves the game at `http://localhost:4173`. J strikes, K deflects or holds guard, Space dodges, E finishes a staggered Warden, and R retries. I opens the Director. Phones have touch controls.

## What changed

**Dodge direction reflects actual movement.** Every accepted dodge still increments the total. Only movement with a negative horizontal component counts as left, and only a positive component counts as right. Pure forward and backward dodges contribute to neither lateral bucket. A neutral dodge counts its resolved sidestep. Stored historical traces are not rewritten, and doctrine weights are unchanged.

The regression drives four forward and four backward dodges, mixed lateral and diagonal directions, and neutral sidesteps through the game input path. An installed Firebase SDK transport fixture forwards four alternating forward/backward dodges as total 4, left 0, right 0. This is simulated HTTP proof of encoding and behavior, not a live Firebase deployment. [Regression and transport coverage](src/ai/transport.test.ts)

**The finisher hint follows the pointer.** One coarse-pointer media query now controls both touch-control visibility and the stagger hint at initialization and when the query changes. Coarse pointers see **Tap Finish**; fine pointers see **E Deathblow**. Existing DOM nodes are reused. The listener is removed with UI disposal.

The focused Chromium fixture earned a stagger with four real parries. Portrait 390 × 844 and landscape 844 × 390 showed Tap Finish and an enabled 52.25 × 44 CSS-pixel Finish button with all four inset hit checks passing. Touch Finish completed the duel. A separate desktop duel completed through E. All three original images passed visual review, with zero browser or GL errors. The focused fixture has its own clean source pin and version 1.7.0 metadata; it precedes the final v1.8 integrated build below. It does not establish physical touch or native iOS behavior. [Finisher evidence](docs/verification/v1.8.0-finish/)

**A mesh experiment was rejected.** Reducing each software Box end-cap fan from four triangles to two lowered submitted triangles in the first 704 × 396 comparison by 5,560, with the same draw count. But 15,904 color pixels and 46,543 shadow texels differed. Maximum differences were 85 in an 8-bit color channel and 514 D24 depth steps. The Lead reviewed both originals and found visible ground-shading changes. The protocol stopped: the other nine views and all timing blocks were skipped. The candidate was reverted to the exact prior renderer tree. No performance benefit is claimed. Original readbacks, source objects and harness are retained in the [rejected experiment archive](docs/verification/v1.8.0-box-caps/).

## Final evidence

Clean [source 4039b905f88e52d79962c4f99db5158eb239358c](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/4039b905f88e52d79962c4f99db5158eb239358c), tree `e780384bbbd35da26770b65e99365706f0ee203e`, passed strict TypeScript and **96 Bun tests with 2,723 assertions**. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, mobile checks and terminal captures. Both runs used a local retry doctrine, reported a heuristic last tactic and made zero cloud calls. All ten final game originals and five pause originals passed visual review. [Combat receipt](docs/verification/v1.8.0.json) · [Game captures](docs/verification/v1.8.0/) · [Unit receipt](docs/verification/v1.8.0-unit.json) · [Visual review](docs/verification/v1.8.0-visual-review.json)

| Measurement | Online | Airplane + browser offline |
|---|---:|---:|
| Main-thread work per active submission interval, p95 | 12.5 ms | 24.0 ms |
| Interval between active RAF callbacks that submitted a frame, p95 | 616.6 ms | 516.7 ms |
| Retry handler to combat reset | 0.3 ms | 0.3 ms |
| Retry to first observed subsequent renderer submission | 447.8 ms | 70.3 ms |
| Deferred callbacks at the software-render sample | 1399 | 941 |
| Application console / WebGL errors | 0 | 0 |

Both modes missed the below-4-ms CPU p95 and below-16.6-ms submission-interval p95 targets. Both first observed retry submissions were below 500 ms in this run. Retry submission is the first RAF observation of a later accepted submission; it includes observation delay and does not establish completed GPU work or physical paint. CPU totals include work on deferred callbacks. Intervals use RAF timestamps and exclude frozen redraws and the first resumed submission. These SwiftShader results do not establish hardware 60 FPS, physical display cadence or model latency. This release's playthrough is not a controlled performance comparison with previous releases. Native Chromium stderr is retained separately in the [browser diagnostics](docs/verification/v1.8.0-browser-diagnostics.json).

The pause fixture checked retained pixels, resize, retry and resumption. Visibility used **Synthetic visibilitychange; headless tabs both visible**. The lifecycle fixture checked parking, held-input release, restoration and final disposal. Real same-origin history traversal opened a new document; the browser reported a masked reason for not restoring the old document. [Pause receipt](docs/verification/v1.8.0-pause.json) · [Pause captures](docs/verification/v1.8.0-pause/) · [Lifecycle receipt](docs/verification/v1.8.0-lifecycle.json)

Fresh extraction of the **140,625-byte** ZIP matched every built file and all three source-matched receipts, launched, and entered combat. Native compilation, signing, physical iOS execution, device inference latency and configured live Firebase inference remain unverified. Earlier native CI attempts obtained no runner and executed no Swift. [Checksum](artifacts/SHA256SUMS) · [Package receipt](docs/verification/v1.8.0-package.json) · [Previous v1.7 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/35254528b6cd89230fb5bcb0bdadcd7c01e4b365/RELEASE.md)

The repository remains private. Remote tag publication is unavailable through the current connection; the development version is recorded in build metadata and these notes.
