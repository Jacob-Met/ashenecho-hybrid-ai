import FirebaseAILogic
import FoundationModels
import WebKit

@MainActor
final class Tactician: NSObject, WKScriptMessageHandlerWithReply {
    private let hasFirebase: Bool
    init(hasFirebase: Bool) { self.hasFirebase = hasFirebase }

    private var task: Task<String, Error>?
    private var generation = 0

    static let script = """
    Object.defineProperty(window, 'HamonNativeAI', { value: Object.freeze({
      availability: () => window.webkit.messageHandlers.ashenAI.postMessage({action:'availability'}),
      tactic: prompt => window.webkit.messageHandlers.ashenAI.postMessage({action:'tactic',prompt}),
      cancel: () => window.webkit.messageHandlers.ashenAI.postMessage({action:'cancel'})
    }) });
    """

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.scheme == "ashenecho",
              message.frameInfo.request.url?.host == "game",
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "Untrusted frame"); return
        }
        let available = hasFirebase ? FirebaseAI.SystemLanguageModel.default.isAvailable
                                    : FoundationModels.SystemLanguageModel.default.isAvailable
        switch action {
        case "availability": replyHandler(available, nil)
        case "cancel":
            task?.cancel(); replyHandler(true, nil)
        case "tactic":
            guard available, task == nil, let prompt = body["prompt"] as? String,
                  prompt.utf8.count <= 1024 else {
                replyHandler(nil, "Device model unavailable or busy"); return
            }
            generation += 1
            let current = generation
            let inference = Task { () throws -> String in
                try Task.checkCancellation()
                if hasFirebase {
                    let model = FirebaseAI.SystemLanguageModel.default
                    let ai = FirebaseAI.firebaseAI(backend: .googleAI())
                    let session = ai.generativeModelSession(model: model)
                    let decision = try await session.respond(to: prompt).content
                    try Task.checkCancellation()
                    return decision
                }
                let model = FoundationModels.SystemLanguageModel.default
                let session = FoundationModels.LanguageModelSession(model: model)
                let decision = try await session.respond(to: prompt).content
                try Task.checkCancellation()
                return decision
            }
            task = inference
            Task {
                defer { if current == generation { task = nil } }
                do { replyHandler(try await inference.value, nil) }
                catch { replyHandler(nil, "Device inference interrupted") }
            }
        default: replyHandler(nil, "Unknown action")
        }
    }
    func cancel() { task?.cancel() }
}
