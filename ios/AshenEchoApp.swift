import SwiftUI
import FirebaseCore

@main
struct AshenEchoApp: App {
    init() {
        if Bundle.main.url(forResource: "GoogleService-Info", withExtension: "plist") != nil {
            FirebaseApp.configure()
        }
    }

    var body: some Scene {
        WindowGroup { ArenaView().ignoresSafeArea().persistentSystemOverlays(.hidden) }
    }
}
