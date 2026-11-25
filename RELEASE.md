# AshenEcho v1.6.0 — development release

Overlapping combat notes now keep their waveform through a short release when another cue takes their place. The between-run Director also avoids a redundant history read when its local journal already fills the prompt.

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun serves the game at `http://localhost:4173`. J strikes, K deflects or holds guard, Space dodges, E finishes a staggered Warden, and R retries. I opens the Director. Phones have touch controls.

## What changed

**Preserved audio releases.** Each of the eight logical tone slots now has a fixed sine and triangle oscillator with separate gains. This lets an outgoing triangle keep its waveform and held pitch throughout the four-millisecond fade while the replacement sine waits. A second steal during that fade cancels the intermediate attack. Slot priorities, protected parry/terminal notes and two filtered-noise voices retain their behavior. The complete graph grows from 27 to 43 preallocated nodes at unlock: eight additional oscillators and eight gains. Silent output lanes disconnect during update; no event creates a node.

A Chromium 153 OfflineAudioContext at 48 kHz reproduced a waveform discontinuity in the published source. Against a reference that held the original triangle and faded its gain, the old release had maximum absolute sample error 0.01212865 and RMS error 0.00554064. All 192 samples of the corrected release matched the reference exactly. A second steal 128 samples into the fade canceled the pending sine completely; the final triangle reached a peak of 0.2280381. Both sequences had zero node growth. These are offline signal and allocation measurements. Listening quality, real-time audio CPU cost, battery use and physical-device behavior remain unmeasured. The focused fixture identifies its own candidate commit; its audio source matches the final integrated build. [Audio evidence and raw PCM](docs/verification/v1.6.0-audio/)

**Bounded cloud history.** The Director still includes the latest trace and up to three earlier sanitized runs. When three valid local snapshots already fill the earlier-run slots, it skips the Firestore history query whose rows would have been discarded. With zero, one or two local snapshots, it still queries to fill missing slots. Authentication, run writes, cancellation, Remote Config and Airplane suppression retain their existing behavior. Mock transport tests cover each local-history count, invalid entries, prompt ordering, authenticated writes and suspension. This does not measure live Firebase latency. [Transport regression](src/ai/transport.test.ts)

**Separate retry measurements.** The browser gate records synchronous state reset and the first RAF observation of a subsequent accepted renderer submission separately. Deferred draw attempts cannot satisfy that observer. Its elapsed time includes observation delay and does not measure completed GPU work or physical paint. Each mode reports a separate below-500-ms result; a missed performance target does not masquerade as a failed or passed functional playthrough.

## Rejected rendering experiment

Moving the existing sky draw after opaque geometry on SwiftShader matched all six tested raw frames exactly, with unchanged draws and triangles. The predeclared acceptance threshold required at least 5% lower completed block time in both opposite-order comparisons. Twelve-submission blocks in A/B/B/A order measured 4,299.2 / 5,747.9 / 6,615.7 / 5,887.7 ms. The candidate was 33.7% and 12.4% slower in the paired comparisons, so it was reverted. The final build retains the previous renderer. The archived patch, Git bundle, harness, raw report and six reviewed display copies preserve this separate experiment. These host measurements establish neither a hardware result nor the cause of the regression. [Rejected experiment](docs/verification/v1.6.0-sky/)

## Final evidence

Clean [source 62b6788f778ea880287afe734006d4c794e3c133](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/62b6788f778ea880287afe734006d4c794e3c133), tree `3bd6497f97c0b74b5d51c4cbb8820b0511ebb9d8`, passed strict TypeScript and **92 Bun tests with 2,355 assertions**. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, mobile checks and terminal captures. Both runs used a local retry doctrine, reported a heuristic last tactic and made zero cloud calls. All ten final game originals and five pause originals passed visual review. [Combat receipt](docs/verification/v1.6.0.json) · [Game captures](docs/verification/v1.6.0/) · [Unit receipt](docs/verification/v1.6.0-unit.json) · [Visual review](docs/verification/v1.6.0-visual-review.json)

| Measurement | Online | Airplane + browser offline |
|---|---:|---:|
| Main-thread work per active submission interval, p95 | 65.2 ms | 15.7 ms |
| Interval between active RAF callbacks that submitted a frame, p95 | 949.9 ms | 749.9 ms |
| Retry handler to combat reset | 0.5 ms | 0.4 ms |
| Retry to first observed subsequent renderer submission | 906.2 ms | 69.8 ms |
| Deferred callbacks at the software-render sample | 1447 | 959 |
| Application console / WebGL errors | 0 | 0 |

Both modes missed the below-4-ms CPU p95 and below-16.6-ms submission-interval p95 targets. The online run also missed the below-500-ms observed retry-submission target; the offline run met it. CPU totals include work on deferred callbacks. Intervals use RAF timestamps and exclude frozen redraws and the first resumed submission. These SwiftShader results do not establish hardware 60 FPS, physical display cadence or model latency. This release's playthrough is not a controlled performance comparison with previous releases. Native Chromium stderr is retained separately in the [browser diagnostics](docs/verification/v1.6.0-browser-diagnostics.json).

The pause fixture checked retained pixels, resize, retry and resumption. Visibility used **Synthetic visibilitychange; headless tabs both visible**. The lifecycle fixture checked parking, held-input release, restoration and final disposal. Real same-origin history traversal opened a new document; the lifecycle receipt retains its available restoration diagnostic. [Pause receipt](docs/verification/v1.6.0-pause.json) · [Pause captures](docs/verification/v1.6.0-pause/) · [Lifecycle receipt](docs/verification/v1.6.0-lifecycle.json)

Fresh extraction of the **140,061-byte** ZIP matched every built file and all three source-matched receipts, launched, and entered combat. Native compilation, signing, physical iOS execution, device inference latency and configured live Firebase inference remain unverified. Earlier native CI attempts obtained no runner and executed no Swift. [Checksum](artifacts/SHA256SUMS) · [Package receipt](docs/verification/v1.6.0-package.json) · [Previous v1.5 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/82627daf21dfccc15b1a41b4117ce2ff8a9befec/RELEASE.md)

The repository remains private. Remote tag publication is unavailable through the current connection; the development version is recorded in build metadata and these notes.
