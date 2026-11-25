# Running on iPhone or iPad

1. Run `bun install --frozen-lockfile` and `bun run build` from the repository root. Xcode copies the entire `dist` folder into the application, including chunks needed offline.
2. Open `ios/AshenEcho.xcodeproj` in Xcode 26 or later. Select the AshenEcho target, configure your signing team and bundle ID, and run on iOS 26 or later.
3. On an Apple Intelligence-capable device, enable Apple Intelligence and finish downloading its model in Settings. Enable the device model in the game's director controls. Without the system model the game uses its labeled local heuristic.
4. To use the Firebase AI Logic device wrapper, add the public `GoogleService-Info.plist` for that bundle ID to the app target. Without the plist, the bridge calls Apple's Foundation Models framework directly. The native bridge accepts main-frame messages from bundled game content and exposes local inference. The between-run cloud director uses the web build's separate public Firebase configuration.

The project pins the Firebase Apple SDK to **12.13.0**. In this release the `FirebaseAILogic` product accepts the system model alone in `generativeModelSession(model:)`. The 13.0 release removed that API. Each tactical request consumes a fresh, single-use session. The bridge keeps at most one unused session for up to eight seconds. On the direct Apple path it calls `prewarm()` between timely decisions, when the next decision is scheduled at least a second away. On the Firebase path it constructs the empty local session ahead of the request. Ending a run, backgrounding the app or dismantling the web view releases the unused session and cancels any active request. Actual warm-up and its timing depend on the device. The game discards model responses that arrive more than 120 ms after dispatch. The displayed decision time also includes any deliberate cooldown after a habit was observed. Signing, device model initialization, cold latency, and sustained performance require a physical device for verification.

[Firebase iOS inference modes](https://firebase.google.com/docs/ai-logic/hybrid/ios/configuration-options) · [Firebase Apple SDK release notes](https://firebase.google.com/support/release-notes/ios) · [Apple session prewarming](https://developer.apple.com/documentation/foundationmodels/languagemodelsession/prewarm(promptprefix:))

Each native preparation owns a token carried through prime, tactic and cleanup messages. Cancellation releases that owner immediately; delayed cleanup cannot reset a newer preparation. Navigation commit and content-process termination invalidate ownership. The automated bridge regression executes the injected JavaScript with delayed acknowledgments; it does not compile or execute Swift.

## Unsigned compile check

After building the web bundle, an Xcode 26+ Mac can compile the checked-in target without signing:

```sh
xcodebuild -project ios/AshenEcho.xcodeproj -target AshenEcho -configuration Debug -sdk iphoneos CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
```

The manual "Compile iOS bridge" GitHub Actions workflow performs that build and retains its result bundle. It does not launch the app or invoke inference. The first private-branch attempt failed before a runner was allocated and executed no build steps; it supplies no Swift compilation evidence. Device model availability, native timing and hardware performance still require an actual supported device.
