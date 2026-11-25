# AshenEcho — submission draft

## Pitch
Steel remembers. So does your enemy.

AshenEcho is a rain-swept temple duel about learning another fighter. Read the gatekeeper's windup, parry at the last moment, break his posture, and finish with one decisive cut. The enemy has two learning timescales: an immediate local tactician that responds to habits, and a between-run director that changes the next encounter.

## Implemented paths and remaining demonstration

The code integrates Firebase AI Logic through its installed SDK, keeps network inference outside the combat clock, and includes a native Swift bridge. A cold browser remains playable with deterministic local adaptation. The telemetry drawer identifies the source of the last applied tactic and separates total decision time from model request duration.

A device-model fallback is not model inference. Software-rendered Chromium is not a physical 60 FPS demonstration. Before submitting, record on-device model latency and airplane-mode operation on a supported physical device, and demonstrate a real cloud doctrine mutation with a configured Firebase project. Native compilation and signing require Xcode and an Apple development environment.

## Two-minute demo script

**0:00–0:15 · The promise.** Open on the rain-swept courtyard. Title: “Steel remembers.” Start the duel in one click. Keep the arena and two fighter silhouettes visible.

**0:15–0:35 · Combat.** Show one failed parry, then a perfect parry with steel impact, hitstop, and posture damage. Dodge a sweep, punish recovery, reveal the deathblow opening.

**0:35–0:55 · Immediate adaptation.** Deliberately repeat a habit. Show the boss response and four-word callout. Briefly open the telemetry drawer; show the actual backend, total applied-decision time, observation wait and model request time. Only call this model inference when the Tactician row confirms that the last applied decision came from the model; readiness alone is insufficient.

**0:55–1:15 · Airplane mode.** Turn off connectivity on the physical device. Continue the duel. Keep the frame counter and tactic backend visible for a short interval. State whether the demonstration uses a downloaded model or local rules.

**1:15–1:40 · Cloud nemesis.** Restore connectivity and disable in-game Airplane mode before the finishing blow, then complete the run. Show the structured trace from the debug snapshot or authenticated Firestore record and the real Firebase AI Logic result. Remain on the ended duel until the validated cloud doctrine arrives, then retry to show changed doctrine, attack distribution, and atmosphere. An immediate retry deliberately uses the local doctrine and discards any late cloud result. The cloud never decides an active combat frame.

**1:40–1:55 · Native and web.** Cut between the iOS wrapper and browser build. Show touch controls, then the narrow phone HUD. Avoid implying native proof from desktop browser emulation.

**1:55–2:00 · Finish.** Land a deathblow. “A duel that remembers how you fight.” End on the actual repository/build link.

## Technical stack
Bun, TypeScript, raw WebGL 2, procedural Web Audio, native CSS, Firebase AI Logic, Firebase Authentication, Firestore, App Check, Remote Config, and a Swift WKWebView bridge. No rendering engine, component framework, external art assets, or font download.

## Submission preparation

- Record actual physical-device frame-time percentiles.
- Record device-model latency distribution, device/OS/browser/model availability, and offline proof.
- Show a configured cloud response and saved Firestore run under the authenticated user.
- Build and run the iOS target in Xcode and verify supported model capability on-device.
- Publish only after Jacob's release decision. This document is a draft, not a submitted entry.

## Current development evidence

Clean source 417499d2c3a1187bf49b9464db9d4a8b7982d61c passed 86 Bun tests with 1,471 assertions and real-input online/offline browser playthroughs. The Warden uses both hands for a guard break and releases his free hand on a feint. Successful parries display **Deflected**. The Director shows frame-interval p95 and distinguishes the last applied tactic from the prepared model. The software renderer defers draws when both query markers are pending; CPU figures include that deferred callback work. Browser interval p95 was 650.0 ms online and 816.6 ms offline. Both modes missed the below-4-ms CPU p95 target. Both modes missed the below-16.6-ms frame-interval p95 target.

Both playthroughs used local rules with zero cloud requests. Native CI obtained no runner and compiled no Swift. Hardware 60 FPS, device inference latency, configured Firebase inference and physical iOS behavior remain demonstration gates. [Release evidence](RELEASE.md)
