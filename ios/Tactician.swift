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
    private var owner: String?
    private var generation = 0
    private var sceneActive = true

    static let script = """
    Object.defineProperty(window, 'HamonNativeAI', { value: Object.freeze({
      availability: () => window.webkit.messageHandlers.ashenAI.postMessage({action:'availability'}),
      acquire: owner => window.webkit.messageHandlers.ashenAI.postMessage({action:'acquire',owner}),
      release: owner => window.webkit.messageHandlers.ashenAI.postMessage({action:'release',owner}),
      prime: (lead,owner) => window.webkit.messageHandlers.ashenAI.postMessage({action:'prime',lead,owner}),
      tactic: (prompt,owner) => window.webkit.messageHandlers.ashenAI.postMessage({action:'tactic',prompt,owner}),
      cancel: owner => window.webkit.messageHandlers.ashenAI.postMessage({action:'cancel',owner}),
      reset: owner => window.webkit.messageHandlers.ashenAI.postMessage({action:'reset',owner})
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

    private func prime(lead: Bool) -> Bool {
        guard available, task == nil else { return false }
        expiration?.cancel()
        cached = session(prewarm: lead)
        expiration = Task { [weak self] in
            try? await Task.sleep(for: .seconds(8))
            if !Task.isCancelled { self?.cached = nil }
        }
        return true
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

    func invalidateOwner() {
        reset()
        owner = nil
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
        if action == "availability" { replyHandler(available, nil); return }
        guard let token = body["owner"] as? String, token.utf8.count == 32 else {
            replyHandler(nil, "Missing session owner"); return
        }
        if action == "acquire" {
            guard available else { replyHandler(false, nil); return }
            if owner != token { reset(); owner = token }
            replyHandler(true, nil); return
        }
        guard token == owner else { replyHandler(nil, "Native session replaced"); return }
        switch action {
        case "release": invalidateOwner(); replyHandler(true, nil)
        case "prime": replyHandler(prime(lead: body["lead"] as? Bool == true), nil)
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
                // Decisions are separated by at least 1.25 s. A late cancellation may leave less
                // than one second, in which case only allocate the empty session.
                if current == generation {
                    let enoughLead = started.duration(to: clock.now) <= .milliseconds(150)
                    _ = prime(lead: !inference.isCancelled && enoughLead)
                }
            }
        default: replyHandler(nil, "Unknown action")
        }
    }
}
