import SwiftUI
import WebKit
import UniformTypeIdentifiers

@MainActor
struct ArenaView: UIViewRepresentable {
    @Environment(\.scenePhase) private var scenePhase
    let hasFirebase: Bool
    init(hasFirebase: Bool) { self.hasFirebase = hasFirebase }

    @MainActor final class Coordinator: NSObject, WKURLSchemeHandler, WKNavigationDelegate {
        let ai: Tactician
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
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { ai.invalidateOwner() }
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let url = navigationAction.request.url
            decisionHandler(url?.scheme == "ashenecho" && url?.host == "game" ? .allow : .cancel)
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(hasFirebase: hasFirebase) }
    func makeUIView(context: Context) -> WKWebView {
        context.coordinator.ai.setSceneActive(scenePhase == .active)
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(context.coordinator, forURLScheme: "ashenecho")
        config.userContentController.addScriptMessageHandler(context.coordinator.ai, contentWorld: .page, name: "ashenAI")
        config.userContentController.addUserScript(WKUserScript(source: Tactician.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.isOpaque = false
        web.scrollView.isScrollEnabled = false
        web.load(URLRequest(url: URL(string: "ashenecho://game/")!))
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {
        context.coordinator.ai.setSceneActive(scenePhase == .active)
    }
    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.ai.setSceneActive(false)
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "ashenAI", contentWorld: .page)
    }
}
