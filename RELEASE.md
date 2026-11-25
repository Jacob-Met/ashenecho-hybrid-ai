# AshenEcho v1.5.0 — development release

Raise your blade early and the Warden may delay his strike. Wait until the last moment and he favors the point of his sword. The local director now uses the timing of successful parries from the completed duel, including when playing offline.

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun serves the game at `http://localhost:4173`. J strikes, K deflects or holds guard, Space dodges, E finishes a staggered Warden, and R retries. I opens the Director. Phones have touch controls.

## What changed

- **Broken Cadence.** Only the existing precise-parry doctrine branches. It requires a complete five-bin histogram and at least three successful parries. If at least 75% began 90–150 ms before impact, feint chance rises from 48% to 54%. If at least 75% began less than 60 ms before impact, 0.08 of attack weight moves from slash to thrust. Each branch has its own lore. Sparse, mixed or incomplete evidence keeps the earlier behavior. The doctrine retains its ID, name and `local` source.
- **Deferred parry sparks.** When both software-render queries are pending, the renderer retains the latest unseen parry contact. The next admitted combat frame can show sparks at that world position after the fighters have moved. A newer visible parry supersedes an older one. Suspension, a terminal state or a new duel clears stale feedback. In a controlled SwiftShader fixture, the retained burst appeared after the ordinary flash had decayed and cleared on the following frame. It added 38 instances and 456 triangles with the same 15 draw calls. Both originals were reviewed at the fixture’s own source. [Feedback receipt](docs/verification/v1.5.0-feedback/receipt.json) · [Visual review](docs/verification/v1.5.0-feedback/visual-review.json)
- **Touch controls.** The movement stick, combat actions and pause control have at least 44 × 44 CSS-pixel hit targets in the tested phone layouts. The fixture checks inset hit points and control bounds against the visible HUD at 320 × 568, 390 × 844 and 844 × 390. Three touch originals were reviewed under their separate fixture source. [Touch receipt](docs/verification/v1.5.0-touch/receipt.json) · [Visual review](docs/verification/v1.5.0-touch/visual-review.json)

In the deterministic combat fixture, three real-input victories each earned four parries from four attempts with early, middle or last-moment inputs. Under the same seed in the next duel, the early profile produced a 1.27 s sixth sweep windup versus 0.95 s in the middle control. The last-moment profile produced a 0.56 s thrust on strike seven, where the control produced a 0.76 s slash. These are specific seeded examples of the changed probabilities. [Real-input regression](src/ai/parry-timing.test.ts)

## Final evidence

Clean [source 19c4a073f074eca06262289c4216f4371730e1ee](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/19c4a073f074eca06262289c4216f4371730e1ee), tree `4d528176ee04d21d951667e6f8e835ba301e4512`, passed strict TypeScript and 91 Bun tests with 2,317 assertions. Chromium 158.0.8127.0 completed the online and actual browser-offline duels, cached Airplane reload, mobile checks and terminal captures. Both runs recorded a local retry doctrine, a heuristic last tactic and zero cloud calls. Ten full-game and five pause originals received visual approval for this source. [Combat receipt](docs/verification/v1.5.0.json) · [Game captures](docs/verification/v1.5.0/) · [Unit receipt](docs/verification/v1.5.0-unit.json) · [Visual review](docs/verification/v1.5.0-visual-review.json)

| Measurement | Online | Airplane + browser offline |
|---|---:|---:|
| Main-thread work per active submission interval, p95 | 34.6 ms | 31.3 ms |
| Interval between active RAF callbacks that submitted a frame, p95 | 816.5 ms | 866.7 ms |
| Retry handler to combat reset | 0.4 ms | 0.4 ms |
| Deferred callbacks at the software-render sample | 1364 | 954 |
| Application console / WebGL errors | 0 | 0 |

Both modes missed the below-4-ms CPU p95 target. Both modes missed the below-16.6-ms frame-interval p95 target. CPU totals include work on callbacks that deferred a draw. Intervals use RAF timestamps and exclude frozen redraws and the first resumed submission. Retry measures synchronous state reset. Software-browser timings do not establish physical display cadence, hardware 60 FPS or device-model latency. Native Chromium stderr is retained separately in the [browser diagnostics](docs/verification/v1.5.0-browser-diagnostics.json).

The pause fixture checked retained pixels, resize, retry and resumption. Visibility was tested using **Synthetic visibilitychange; headless tabs both visible**. The lifecycle fixture checked parking, held-input release, restoration and final disposal. Real same-origin history traversal opened a new document. The receipt records the browser’s available restoration diagnostic. [Pause receipt](docs/verification/v1.5.0-pause.json) · [Pause captures](docs/verification/v1.5.0-pause/) · [Lifecycle receipt](docs/verification/v1.5.0-lifecycle.json)

Fresh extraction of the **139,919-byte** ZIP matched the built files and three source-matched receipts, launched, and entered combat. Native compilation, signing, physical iOS execution, device inference latency and configured live Firebase inference remain unverified. Earlier native CI attempts obtained no runner and executed no Swift. [Checksum](artifacts/SHA256SUMS) · [Package receipt](docs/verification/v1.5.0-package.json) · [Previous v1.4 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/3a301f8b2544c9d82c1593a32124143383138e99/RELEASE.md)

The repository remains private. Remote tag publication is unavailable through the current connection; the development version is recorded in build metadata and these notes.
