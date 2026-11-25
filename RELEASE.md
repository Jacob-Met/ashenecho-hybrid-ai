# AshenEcho v1.2.0 — development release

Sharper steel, changing rain, and a duel that survives page suspension. This wave improves combat clarity and the handoff between encounters while retaining explicit local fallbacks.

## Play

[Download the prebuilt web ZIP](artifacts/AshenEcho-web.zip), extract it, and run `START.cmd` on Windows or `sh START.sh` on macOS/Linux. Bun serves the files; no dependency installation is required. Open http://localhost:4173.

WASD/arrows move, J strikes, K deflects (hold to guard), Space dodges, E finishes a staggered Warden, R retries, I opens the Director, and Escape pauses. Phones have touch controls.

## Changes

- Brief trails follow committed blade arcs. Bell warnings and deathblow prompts retain priority over incidental dialogue without changing combat timing.
- Doctrine weather changes crosswind and rain density. Paving joints retain their dimensions with smoother pixel coverage and wet surface detail.
- Retry receives a local doctrine immediately. Older cloud results cannot replace a newer earned encounter, affect live combat, or cross a suspended-page lifetime.
- The Director repaints immediately with the actual doctrine and current trace. End screens show earned lore below a fixed retry action, with long landscape text reachable by keyboard or touch. Hidden or parked pages release held controls.
- Persisted pagehide parks the runtime, preserves manual pause and restores one frame chain. Already-enabled audio can recover without another graph. AI suspension cancels pending work; native owner tokens prevent old cleanup from resetting a replacement session.
- Browser model histories are bounded, and first-time model preparation stays outside combat. Native unused sessions have a bounded lifetime. These paths remain capability-dependent.
- Verification retains atomic, nonrelease progress checkpoints. Packaging requires matching clean-source combat and lifecycle receipts; `bun run verify:package` checks the extracted launcher.

## Recorded evidence

Source [cdbd765f249f](https://github.com/Jacob-Met/ashenecho-hybrid-ai/commit/cdbd765f249fa1393ec475164e5e61f6f5bd02c3), tree `4b91db89abf9a66132e765bee5a244717f61f9f4`, was built without uncommitted changes. TypeScript reported zero errors. **48 Bun tests / 878 assertions** passed. Online and actual browser-offline runs completed timed parry, death, doctrine mutation, retry, posture break and deathblow. Movement, pause/resume, touch and portrait/landscape bounds passed.

| Measurement | Online | Airplane + browser offline |
|---|---:|---:|
| Functional playthrough | Passed | Passed |
| Console / WebGL errors | 0 | 0 |
| Main-thread frame work, p95 | 3.1 ms | 13.8 ms |
| Browser frame interval, p95 | 2833.3 ms | 1833.2 ms |
| Retry handler to combat reset | 2.3 ms | 0.7 ms |

The main-thread measure includes simulation, renderer submission, UI/audio and profiler work, including synchronous waits and scheduling delay. The below-4-ms target passed online and missed offline. Both software frame-time targets missed. Retry measures synchronous state reset, not the next painted frame. Chromium 158 used ANGLE Vulkan SwiftShader; high shared host load and executor stalls were observed. These results do not establish physical hardware performance.

The lifecycle gate passed synthetic parking, restoration, held-input release, manual pause, single-frame-chain and final disposal checks with zero errors. Actual history traversal did not use the browser cache; Chromium returned a masked reason. Synthetic success is not proof of an actual cached restoration.

A controlled ABBA experiment rejected the static sky-cache blit. Across 72 measured frames per variant, frame interval p95 worsened from 466.7 to 583.3 ms despite identical pixels and lower renderer-submission p95. Both cached blocks had worse mean cadence than either original block. The first attempt crashed before returning a sample block; its cause remains unproven. The final source uses the original sky shader. See the [raw comparison](docs/verification/v1.2.0-sky-benchmark.json) and [rejected candidate report](docs/verification/v1.2.0-rejected-sky-cache.json); these are separate from final release measurements.

The ZIP is **132,720 bytes**. Fresh extraction matched all dist bytes and both receipts, launched through `sh START.sh`, and entered combat without errors. See [checksum](artifacts/SHA256SUMS), [combat receipt](docs/verification/v1.2.0.json), [lifecycle receipt](docs/verification/v1.2.0-lifecycle.json), [package receipt](docs/verification/v1.2.0-package.json), [ten screenshots](docs/verification/v1.2.0/), and [targeted craft checks](docs/verification/v1.2.0-craft/).

## Remaining gates

Hardware 60 FPS, actual device-model latency, a configured live Firebase project, Xcode compilation, signing and physical iOS execution remain unverified. Default play labels local rules and the local director explicitly. The 120 ms value is an acceptance cutoff after a submitted observation, not demonstrated end-to-end habit-response latency. Native bridge tests verify JavaScript ordering, not Swift execution.

Source and evidence are published to private main. Version tags remain local: CLI pushes lack GitHub credentials, and the connector exposes no tag-creation operation. No public deployment or competition submission has been made.

See [Firebase setup](FIREBASE_SETUP.md), [native setup](ios/README.md), and the [v1.1 release](https://github.com/Jacob-Met/ashenecho-hybrid-ai/blob/399770a29cf6bf869a4f6b8260f69fd7f902b359/RELEASE.md).
