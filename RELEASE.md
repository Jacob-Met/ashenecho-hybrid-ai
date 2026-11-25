# AshenEcho v1.3.0 — development release

The duel now ends in a visible physical defeat, and a paused courtyard stops issuing redundant GPU work. Immediate tactics observe accepted actions on their actual simulation step. Steel and taiko cues reuse a bounded voice bank.

## Play

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun serves the files; no dependency installation is required. Open http://localhost:4173.

WASD/arrows move, J strikes, K deflects (hold to guard), Space dodges, E finishes a staggered Warden, R retries, I opens the Director, and Escape pauses. Phones have touch controls.

## Changes

- The defeated Warden drops to one knee with his blade near the paving; the fallen Wanderer settles on his side. Poses settle within 0.6 seconds of animation time. Retry clears gait history and restores the same 114 fighter/weapon transforms as a fresh start. Roof tips and fascia have a stronger silhouette without extra mesh vertices or triangles.
- The observer runs immediately after each fixed simulation step, including catch-up steps. It recognizes real accepted rolls, greedy attacks and held guard. Two successful blocks up to 2.2 simulation seconds apart qualify as a guard habit, so the Warden’s longer recoveries do not hide it. Recognized pending evidence still expires after 1.6 simulation seconds. Decision throttles remain separate from observation.
- Releasing a model session releases its owned request slot. A stale, uncancelable request can no longer keep a replacement device session busy or clear that replacement’s slot on late settlement.
- The Director separates total applied-decision time, observation wait and model request time. Request elapsed shows a dash when no model request was sent. A timed-out request retains its elapsed time and labels the applied tactic heuristic. The Tactician row identifies the source of the last applied decision; model readiness alone does not prove inference. The 120 ms request deadline is an acceptance cutoff after dispatch, not proof of end-to-end habit-response latency.
- Audio creates eight oscillator voices and two filtered noise voices at unlock, then reuses them. Protected parry and terminal cues have priority over ambient taiko. Voice stealing preserves outgoing frequency through its short release; retry clears scheduled victory envelopes. These checks establish scheduling and resource behavior, not an audio quality or power benchmark.
- A paused courtyard receives one fresh pose and shadow frame, then retains its composited pixels. Start, retry, resize and visibility restoration invalidate that presentation. UI readouts continue their 10 Hz wall-clock refresh. Performance rings exclude isolated frozen redraws and the first resumed presentation.
- Packaging now requires three matching clean-source receipts: combat, lifecycle and frozen presentation. The extracted archive check compares each receipt byte-for-byte as well as every built file.

## Recorded evidence

Source [7fa2ddf34975](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/7fa2ddf34975afaca468e950a30cc77fc77ec1ba), tree `983abe477602d626e7d875f0d8e66c1267925e03`, was built without uncommitted changes. TypeScript reported zero errors. **67 Bun tests / 980 assertions** passed. Online and actual browser-offline runs completed timed parry, death, doctrine mutation, retry, posture break and deathblow. Movement, pause/resume, touch and portrait/landscape bounds passed.

| Measurement | Online | Airplane + browser offline |
|---|---:|---:|
| Functional playthrough | Passed | Passed |
| Console / WebGL errors | 0 | 0 |
| Main-thread frame work, p95 | 7.9 ms | 22.2 ms |
| Browser frame interval, p95 | 1683.3 ms | 1633.3 ms |
| Retry handler to combat reset | 1.2 ms | 4.1 ms |

The main-thread measure includes simulation, renderer submission, UI/audio and profiler work, including synchronous waits and scheduling delay. Its current scope is consecutive active renderer submissions; frozen redraws and first-resume intervals are excluded. This scope differs from earlier versions. FPS counts renderer submissions, not physical display scans. Both main-thread p95 checks missed the below-4-ms target. Both browser interval p95 checks missed the below-16.6-ms target. Retry measures synchronous state reset, not the next painted frame. Chromium 158 used ANGLE SwiftShader software rendering. Shared executor stalls were observed; no physical hardware performance claim follows from this run.

[Browser-process diagnostics](docs/verification/v1.3.0-browser-diagnostics.json) separately recorded audio read timeouts and a shared-image mailbox error between modes. Their cause was not established. Those native-process messages are distinct from the application console and WebGL counts above. Audio scheduling tests and silent headless playback do not establish glitch-free audible output.

The separate [paused-presentation fixture](docs/verification/v1.3.0-pause.json) passed pixel retention, zero redundant draws, resize, retry-then-pause, resume and unchanged timing-ring checks. The frozen repeat had exactly the same decoded pixel hash. Visibility restoration used **Synthetic visibilitychange; headless tabs both visible**. Instrumentation counts WebGL calls and reads screenshots; its timing is not a performance benchmark. [Four representative captures](docs/verification/v1.3.0-pause/) accompany the receipt; the fifth repeat image is pixel-identical.

The [lifecycle gate](docs/verification/v1.3.0-lifecycle.json) passed synthetic parking, restoration, held-input release, manual pause, single-frame-chain and final disposal checks with zero errors. Actual same-origin history traversal did not restore the document from the browser cache. The receipt retains Chromium’s reported reason; the separate synthetic checks do not establish actual cache restoration.

The first lifecycle harness initialized its probe before fault listeners and used a UUID API unavailable in the initial blank document. Native diagnostics exposed that missed test-fixture exception. The corrected harness attaches listeners first and uses a document identifier without a secure-context requirement. Only this affected gate was rerun, against the unchanged built game. The final receipt records the exact harness SHA-256 `b5c150fbd9054744a0735e6cd225d1d5f44b66bd7aadfb313e9784379999a4b3`; the [earlier lifecycle receipt](docs/verification/v1.3.0-lifecycle-earlier-probe.json) is superseded. The test correction is included in this release and does not change the built application.

Earlier unsuccessful v1.3 attempts remain separate: the [first capture failure](docs/verification/v1.3.0-first-capture-failure.json), [older candidate’s offline timeout](docs/verification/v1.3.0-earlier-offline-timeout.json), and [revised candidate’s Chromium crash](docs/verification/v1.3.0-renderer-crash.json). A later execution lost its handle and left only an [incomplete checkpoint](docs/verification/v1.3.0-interrupted-checkpoint.json); no terminal test result was recovered. None is counted as passing evidence. The crash cause was not established. The final run used a durable external log and heartbeat. Increasing the functional waiting deadline did not change the reported 4 ms CPU or 16.6 ms frame-interval targets.

The ZIP is **136,472 bytes**. Fresh extraction matched all built bytes and all three receipts, launched through `sh START.sh`, and entered combat without errors. See [checksum](artifacts/SHA256SUMS), [combat receipt](docs/verification/v1.3.0.json), [package receipt](docs/verification/v1.3.0-package.json), [ten full-game screenshots](docs/verification/v1.3.0/), and [targeted craft checks](docs/verification/v1.3.0-craft/).

## Native compilation and remaining gates

A private GitHub Actions attempt requested an unsigned iOS build. It failed before runner allocation, with runner ID 0 and no executed steps. It did not compile Swift; the underlying reason was unavailable. The [attempt receipt](docs/verification/v1.3.0-native-compile-attempt.json) retains the run and job identifiers. A manual-only native workflow and the exact checked-in target command are available for a working macOS runner.

Hardware 60 FPS, actual device-model latency, a configured live Firebase project, Xcode compilation, signing and physical iOS execution remain unverified. Default play labels local rules and the local director explicitly. Native bridge tests verify JavaScript ordering, not Swift execution. The controlled UI timing fixtures contain synthetic values and are separate from actual combat measurements.

Source and evidence are published to private main. Version tags remain local: CLI pushes lack GitHub credentials, and the connector exposes no tag-creation operation. No public deployment or competition submission has been made.

See [Firebase setup](FIREBASE_SETUP.md), [native setup](ios/README.md), and the [v1.2 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/bf629de64acd7e2f10b0bcd56327b3a4de739379/RELEASE.md).
