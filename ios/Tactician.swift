import FirebaseAILogic
import FoundationModels
import WebKit

@MainActor
final class Tactician: NSObject, WKScriptMessageHandlerWithReply {
    private typealias Respond = (String) async throws -> String
    private let hasFirebase: Bool
    private let clock = ContinuousClock()
    init(hasFirebase: Bool) { self.hasFirebase = hasFirebase }

    private var task: Task<String, Error>?
    private var cached: Respond?
    private var expiration: Task<Void, Never>?
    private var generation = 0
    private var sceneActive = true

    static let script = """
    Object.defineProperty(window, 'HamonNativeAI', { value: Object.freeze({
      availability: () => window.webkit.messageHandlers.ashenAI.postMessage({action:'availability'}),
      prime: lead => window.webkit.messageHandlers.ashenAI.postMessage({action:'prime',lead}),
      tactic: prompt => window.webkit.messageHandlers.ashenAI.postMessage({action:'tactic',prompt}),
      cancel: () => window.webkit.messageHandlers.ashenAI.postMessage({action:'cancel'}),
      reset: () => window.webkit.messageHandlers.ashenAI.postMessage({action:'reset'})
    }) });
    """

    private var available: Bool {
        guard sceneActive else { return false }
        return hasFirebase ? FirebaseAI.SystemLanguageModel.default.isAvailable
                           : FoundationModels.SystemLanguageModel.default.isAvailable
    }

    // A cached responder always has an empty transcript and is consumed exactly once.
    private func session(prewarm: Bool) -> Respond {
        if hasFirebase {
            let ai = FirebaseAI.firebaseAI(backend: .googleAI())
            let local = ai.generativeModelSession(model: FirebaseAI.SystemLanguageModel.default)
            return { prompt in try await local.respond(to: prompt).content }
        }
        let local = FoundationModels.LanguageModelSession(model: FoundationModels.SystemLanguageModel.default)
        if prewarm { local.prewarm() }
        return { prompt in try await local.respond(to: prompt).content }
    }

    private func prime(lead: Bool) {
        guard available, task == nil else { return }
        expiration?.cancel()
        cached = session(prewarm: lead)
        expiration = Task { [weak self] in
            try? await Task.sleep(for: .seconds(8))
            if !Task.isCancelled { self?.cached = nil }
        }
    }

    func setSceneActive(_ active: Bool) {
        guard active != sceneActive else { return }
        sceneActive = active
        if !active { reset() }
    }

    func reset() {
        generation += 1
        expiration?.cancel(); expiration = nil
        cached = nil
        task?.cancel()
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.scheme == "ashenecho",
              message.frameInfo.request.url?.host == "game",
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "Untrusted frame"); return
        }
        switch action {
        case "availability": replyHandler(available, nil)
        case "prime": prime(lead: body["lead"] as? Bool == true); replyHandler(available, nil)
        case "cancel": task?.cancel(); replyHandler(true, nil)
        case "reset": reset(); replyHandler(true, nil)
        case "tactic":
            guard available, task == nil, let prompt = body["prompt"] as? String,
                  prompt.utf8.count <= 1024 else {
                replyHandler(nil, "Device model unavailable or busy"); return
            }
            expiration?.cancel(); expiration = nil
            let respond = cached ?? session(prewarm: false)
            cached = nil
            let current = generation
            let started = clock.now
            let inference = Task { () throws -> String in
                try Task.checkCancellation()
                let decision = try await respond(prompt)
                try Task.checkCancellation()
                return decision
            }
            task = inference
            Task {
                do {
                    let decision = try await inference.value
                    // The scene or run may have ended after inference finished, before this reply.
                    guard current == generation, sceneActive, !inference.isCancelled else { throw CancellationError() }
                    replyHandler(decision, nil)
                } catch { replyHandler(nil, "Device inference interrupted") }
                task = nil
                // Scheduled decisions are 1.75 s apart. A late cancellation may leave less
                // than one second, in which case only allocate the empty session.
                if current == generation {
                    let enoughLead = started.duration(to: clock.now) <= .milliseconds(650)
                    prime(lead: !inference.isCancelled && enoughLead)
                }
            }
        default: replyHandler(nil, "Unknown action")
        }
    }
}
