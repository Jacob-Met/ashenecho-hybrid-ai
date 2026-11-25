# AshenEcho v1.7.0 — development release

The gate bell recoils before its ground wave. Repeat a three-attack chain and the Warden can answer with a third stroke on the next duel. Landed strikes now sound distinct from guarded impacts.

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun serves the game at `http://localhost:4173`. J strikes, K deflects or holds guard, Space dodges, E finishes a staggered Warden, and R retries. I opens the Director. Phones have touch controls.

## What changed

**The warning bell moves.** The gate's bronze crown, shell and three rim bands swing together from the fixed hanger during the environmental pulse's 1.15-second warning. The wooden clapper briefly swings against them. Ordinary boss windups leave this bell still. Six existing instances move; geometry and draw count are unchanged. Each admitted presentation updates at most three buffer ranges totaling 384 bytes. Each rotating stream restores its original instance bytes before reuse after warning, cancellation or retry. The ground wave's timing, radius and collision behavior are unchanged.

In a matched 704 × 396 SwiftShader fixture, the actual lower-rim transform projected 5.482 pixels to the right at 150 ms into the warning. Quiet and wave-release raw images matched the baseline exactly. Warning changed 722 pixels, including downstream image effects. The three matched stages retained identical simulation times, pulse states, player HP, draw counts and triangle counts, with zero browser or GL errors. All six original images passed visual review. This measures appearance and submitted geometry, not frame rate. [Bell evidence](docs/verification/v1.7.0-bell/)

**Third-Stroke Vigil answers repeated chains.** When the local director selects this doctrine after at least two recorded three-attack chains, the Warden uses a three-strike combo and an echo that names the response. One chain keeps the previous behavior. Guard, dodge and precise-parry doctrine precedence remains unchanged. This is a deterministic local rule, available offline.

The regression drove accepted attacks through two real simulations and let each duel end. Six attacks recorded two chains; three attacks recorded one. After retry, the repeated-chain Warden began its third windup 11 simulation frames after the preceding recovery, about 183 ms at 60 Hz. The one-chain control waited 75 frames, or 1.25 seconds, between combos. The test failed against the prior source and passed with this change. [Real-input regression](src/ai/greedy-doctrine.test.ts)

**Landed strikes and guards have distinct contact sounds.** A player strike that damages the Warden now uses a lower, shorter triangle and scrape. The guard retains its previous cue. Both reuse the same eight logical tone slots, preserve parry/terminal priority and allocate no event-time nodes. The complete graph remains 43 preallocated nodes.

At 48 kHz in Chromium 153 OfflineAudioContext, the strike's early pitch measured 178.93 Hz versus the guard's 322.22 Hz. The tone tails above magnitude 0.0000001 ended at 95.00 ms versus 170.02 ms; scrape tails measured 57 ms versus 132 ms. The candidate guard matched the prior guard sample for sample. All tested cue sequences retained 43 nodes. An initial exact-hash check on an eight-tone mixture failed within the baseline itself, with a maximum sample difference of 2.38 × 10⁻⁷. The retained accepted probe measures that mixed-signal difference with a stated Float32 tolerance and keeps exact checks on isolated contact signals. Unit coverage separately verifies zero parameter writes when these lower-priority contacts encounter a protected full bank. Listening quality and physical-device performance remain unmeasured. [Audio evidence and both original probes](docs/verification/v1.7.0-audio/)

## Final evidence

Clean [source c697f93235bfb100f20b0297adf35e69a039b6a9](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/c697f93235bfb100f20b0297adf35e69a039b6a9), tree `39bd0f8944e0b59dcd8953880e9c0f7e25cb625f`, passed strict TypeScript and **95 Bun tests with 2,713 assertions**. Chromium 158.0.8127.0 completed online and actual browser-offline duels, cached Airplane reload, mobile checks and terminal captures. Both runs used a local retry doctrine, reported a heuristic last tactic and made zero cloud calls. All ten final game originals and five pause originals passed visual review. [Combat receipt](docs/verification/v1.7.0.json) · [Game captures](docs/verification/v1.7.0/) · [Unit receipt](docs/verification/v1.7.0-unit.json) · [Visual review](docs/verification/v1.7.0-visual-review.json)

| Measurement | Online | Airplane + browser offline |
|---|---:|---:|
| Main-thread work per active submission interval, p95 | 40.4 ms | 15.0 ms |
| Interval between active RAF callbacks that submitted a frame, p95 | 2,216.6 ms | 1,133.2 ms |
| Retry handler to combat reset | 0.6 ms | 0.4 ms |
| Retry to first observed subsequent renderer submission | 488.0 ms | 176.1 ms |
| Deferred callbacks at the software-render sample | 2062 | 976 |
| Application console / WebGL errors | 0 | 0 |

Both modes missed the below-4-ms CPU p95 and below-16.6-ms submission-interval p95 targets. Both first observed retry submissions were below 500 ms in this run. Retry submission is the first RAF observation of a later accepted submission; it includes observation delay and does not establish completed GPU work or physical paint. CPU totals include work on deferred callbacks. Intervals use RAF timestamps and exclude frozen redraws and the first resumed submission. These SwiftShader results do not establish hardware 60 FPS, physical display cadence or model latency. This release's playthrough is not a controlled performance comparison with previous releases. Native Chromium stderr is retained separately in the [browser diagnostics](docs/verification/v1.7.0-browser-diagnostics.json).

The pause fixture checked retained pixels, resize, retry and resumption. Visibility used **Synthetic visibilitychange; headless tabs both visible**. The lifecycle fixture checked parking, held-input release, restoration and final disposal. Real same-origin history traversal opened a new document; the lifecycle receipt retains its available restoration diagnostic. [Pause receipt](docs/verification/v1.7.0-pause.json) · [Pause captures](docs/verification/v1.7.0-pause/) · [Lifecycle receipt](docs/verification/v1.7.0-lifecycle.json)

Fresh extraction of the **140,568-byte** ZIP matched every built file and all three source-matched receipts, launched, and entered combat. Native compilation, signing, physical iOS execution, device inference latency and configured live Firebase inference remain unverified. Earlier native CI attempts obtained no runner and executed no Swift. [Checksum](artifacts/SHA256SUMS) · [Package receipt](docs/verification/v1.7.0-package.json) · [Previous v1.6 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/6539e4444cbf6ba801a2e1471c47572cd0b148f4/RELEASE.md)

The repository remains private. Remote tag publication is unavailable through the current connection; the development version is recorded in build metadata and these notes.
