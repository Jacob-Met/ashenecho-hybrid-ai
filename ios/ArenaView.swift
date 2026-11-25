import SwiftUI
import UIKit
import WebKit
import UniformTypeIdentifiers

@MainActor
struct ArenaView: UIViewRepresentable {
    @Environment(\.scenePhase) private var scenePhase
    let hasFirebase: Bool
    init(hasFirebase: Bool) { self.hasFirebase = hasFirebase }

    @MainActor final class Coordinator: NSObject, WKURLSchemeHandler, WKNavigationDelegate {
        let ai: Tactician
        private enum Recovery: Equatable { case initialOrUserLoad, automaticAvailable, automaticPending, automaticSpent, needsUser }
        private var recovery = Recovery.initialOrUserLoad
        private let courtyard = URL(string: "ashenecho://game/")!
        private var active = false
        private var dismantled = false
        private weak var returnButton: UIButton?
        init(hasFirebase: Bool) { ai = Tactician(hasFirebase: hasFirebase) }
        // The app only serves files copied into its read-only web bundle.
        func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
            guard let url = task.request.url, url.host == "game",
                  let root = Bundle.main.url(forResource: "dist", withExtension: nil) else {
                task.didFailWithError(URLError(.fileDoesNotExist)); return
            }
            let path = url.path == "/" ? "index.html" : String(url.path.dropFirst())
            let file = root.appendingPathComponent(path).standardizedFileURL
            guard file.path.hasPrefix(root.standardizedFileURL.path + "/"),
                  let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
                task.didFailWithError(URLError(.fileDoesNotExist)); return
            }
            let mime: String
            switch file.pathExtension {
            case "js", "mjs": mime = "text/javascript"
            case "css": mime = "text/css"
            case "html": mime = "text/html"
            case "webmanifest": mime = "application/manifest+json"
            default: mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            }
            guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                headerFields: ["Content-Type": mime, "Access-Control-Allow-Origin": "*"]) else {
                task.didFailWithError(URLError(.badServerResponse)); return
            }
            task.didReceive(response); task.didReceive(data); task.didFinish()
        }
        func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { ai.invalidateOwner() }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            ai.invalidateOwner()
            guard !dismantled else { return }
            switch recovery {
            case .automaticAvailable: recovery = .automaticPending
            case .automaticSpent: recovery = .needsUser
            case .automaticPending, .initialOrUserLoad, .needsUser: break
            }
            presentIfActive(webView)
        }

        func setActive(_ value: Bool, in webView: WKWebView) {
            guard !dismantled else { return }
            active = value
            ai.setSceneActive(value)
            presentIfActive(webView)
        }

        private func presentIfActive(_ webView: WKWebView) {
            guard active, !dismantled else { return }
            switch recovery {
            case .initialOrUserLoad:
                recovery = .automaticAvailable
            case .automaticPending:
                recovery = .automaticSpent
            case .needsUser:
                showReturnButton(in: webView)
                return
            case .automaticAvailable, .automaticSpent:
                return
            }
            webView.load(URLRequest(url: courtyard))
        }

        private func showReturnButton(in webView: WKWebView) {
            guard returnButton == nil else { return }
            let button = UIButton(type: .system)
            var style = UIButton.Configuration.filled()
            style.title = "Return to courtyard"
            // Match the courtyard's vermilion action and warm ivory lettering.
            style.baseBackgroundColor = UIColor(red: 181/255, green: 72/255, blue: 50/255, alpha: 1)
            style.baseForegroundColor = UIColor(red: 1, green: 244/255, blue: 222/255, alpha: 1)
            style.cornerStyle = .fixed
            style.background.cornerRadius = 2
            style.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 20, bottom: 12, trailing: 20)
            button.configuration = style
            button.accessibilityHint = "Opens the courtyard for a fresh duel."
            button.addAction(UIAction { [weak self, weak webView] _ in
                guard let self, let webView, !self.dismantled, self.recovery == .needsUser else { return }
                self.returnButton?.removeFromSuperview()
                self.returnButton = nil
                self.recovery = .initialOrUserLoad
                self.presentIfActive(webView)
            }, for: .touchUpInside)
            button.translatesAutoresizingMaskIntoConstraints = false
            webView.addSubview(button)
            let safe = webView.safeAreaLayoutGuide
            NSLayoutConstraint.activate([
                button.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
                button.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
                button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
            ])
            returnButton = button
            UIAccessibility.post(notification: .screenChanged, argument: button)
        }

        func dismantle(_ webView: WKWebView) {
            dismantled = true
            ai.invalidateOwner()
            ai.setSceneActive(false)
            returnButton?.removeFromSuperview()
            webView.navigationDelegate = nil
            webView.stopLoading()
        }
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let url = navigationAction.request.url
            decisionHandler(url?.scheme == "ashenecho" && url?.host == "game" ? .allow : .cancel)
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(hasFirebase: hasFirebase) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(context.coordinator, forURLScheme: "ashenecho")
        config.userContentController.addScriptMessageHandler(context.coordinator.ai, contentWorld: .page, name: "ashenAI")
        config.userContentController.addUserScript(WKUserScript(source: Tactician.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.scrollView.isScrollEnabled = false
        context.coordinator.setActive(scenePhase == .active, in: web)
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {
        context.coordinator.setActive(scenePhase == .active, in: uiView)
    }
    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.dismantle(uiView)
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "ashenAI", contentWorld: .page)
    }
}
