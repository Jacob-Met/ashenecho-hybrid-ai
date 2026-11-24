import SwiftUI
import FirebaseCore

@main
struct AshenEchoApp: App {
    private let hasFirebase: Bool

    init() {
        if let path = Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist"),
           let options = FirebaseOptions(contentsOfFile: path),
           let key = options.apiKey, !key.isEmpty,
           let project = options.projectID, !project.isEmpty {
            FirebaseApp.configure(options: options)
            hasFirebase = true
        } else {
            hasFirebase = false
        }
    }

    var body: some Scene {
        WindowGroup { ArenaView(hasFirebase: hasFirebase).ignoresSafeArea().persistentSystemOverlays(.hidden) }
    }
}
