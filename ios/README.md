# Running on iPhone or iPad

1. Run `bun install --frozen-lockfile` and `bun run build` from the repository root. Xcode copies the entire `dist` folder into the application, including chunks needed offline.
2. Open `ios/AshenEcho.xcodeproj` in Xcode 26 or later. Select the AshenEcho target, configure your signing team and bundle ID, and run on iOS 26 or later.
3. On an Apple Intelligence-capable device, enable Apple Intelligence and finish downloading its model in Settings. Enable the device model in the game's director controls. Without the system model the game uses its labeled local heuristic.
4. To use the Firebase AI Logic device wrapper, add the public `GoogleService-Info.plist` for that bundle ID to the app target. Without the plist, the bridge calls Apple's Foundation Models framework directly. The native bridge accepts main-frame messages from bundled game content and exposes local inference. The between-run cloud director uses the web build's separate public Firebase configuration.

The project pins the Firebase Apple SDK to **12.13.0**. In this release the `FirebaseAILogic` product accepts the system model alone in `generativeModelSession(model:)`. The 13.0 release removed that API. Each tactical request uses a fresh session. The game discards results exceeding its 120 ms gameplay deadline and measures each applied tactic. Signing, device model initialization, cold latency, and sustained performance require a physical device for verification.

[Firebase iOS inference modes](https://firebase.google.com/docs/ai-logic/hybrid/ios/configuration-options) · [Firebase Apple SDK release notes](https://firebase.google.com/support/release-notes/ios) · [Apple Foundation Models](https://developer.apple.com/documentation/foundationmodels)
