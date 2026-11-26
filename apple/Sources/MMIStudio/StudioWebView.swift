import SwiftUI
import WebKit
import MMICore

#if os(macOS)
struct StudioWebView: NSViewRepresentable {
    @ObservedObject var model: StudioModel
    func makeCoordinator() -> StudioWebCoordinator { StudioWebCoordinator(model: model) }
    func makeNSView(context: Context) -> WKWebView { context.coordinator.makeWebView() }
    static func dismantleNSView(_ view: WKWebView, coordinator: StudioWebCoordinator) { coordinator.detach(view) }
    func updateNSView(_ view: WKWebView, context: Context) {}
}
#else
struct StudioWebView: UIViewRepresentable {
    @ObservedObject var model: StudioModel
    func makeCoordinator() -> StudioWebCoordinator { StudioWebCoordinator(model: model) }
    func makeUIView(context: Context) -> WKWebView { context.coordinator.makeWebView() }
    static func dismantleUIView(_ view: WKWebView, coordinator: StudioWebCoordinator) { coordinator.detach(view) }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
#endif

@MainActor final class StudioWebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
    let model: StudioModel
    init(model: StudioModel) { self.model = model }
    func makeWebView(load: Bool = true) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.uiDelegate = self
        model.webView = view
        guard load else { return view }
        Task { @MainActor [weak view] in
            if let view, view === model.webView { model.reloadStudio() }
        }
        return view
    }
    func detach(_ view: WKWebView) {
        view.stopLoading()
        if model.webView === view { model.webView = nil }
        view.navigationDelegate = nil
        view.uiDelegate = nil
    }
    func authorized(_ frame: WKFrameInfo, _ view: WKWebView?) -> Bool {
        return false
    }
    private func allowed(_ url: URL?) -> Bool {
        guard let url else { return false }
        if !model.connected { return url.isFileURL && url.standardizedFileURL == StudioModel.fixture?.standardizedFileURL }
        guard let site = model.site else { return false }
        return site.trustedPage(url)
    }
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard view === model.webView, let target = action.request.url else { decisionHandler(.cancel); return }
        let trusted = authorized(action.sourceFrame, view)
        if target.absoluteString == "about:blank", action.targetFrame?.isMainFrame == false, trusted {
            decisionHandler(.allow); return
        }
        guard allowed(target) else {
            decisionHandler(.cancel)
            guard NavigationPolicy.externalLink(target, userAction: action.navigationType == .linkActivated, trusted: trusted) else { return }
            #if os(macOS)
            NSWorkspace.shared.open(target)
            #else
            UIApplication.shared.open(target)
            #endif
            return
        }
        if action.targetFrame == nil, trusted, model.site?.isSignIn(target) == true {
            decisionHandler(.cancel)
            view.load(action.request)
            return
        }
        decisionHandler(action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func webView(_ view: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard view === model.webView, response.isForMainFrame, allowed(response.response.url) else { decisionHandler(.cancel); return }
        decisionHandler(response.canShowMIMEType ? .allow : .cancel)
    }
    func webView(_ view: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        guard view === model.webView else { return }
        model.loading = true; model.error = nil
    }
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) { if view === model.webView { model.loading = false } }
    private func failed() { model.loading = false; model.error = "The page is unavailable. Open Tutor to return to offline practice." }
    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if view === model.webView && (error as NSError).code != NSURLErrorCancelled { failed() }
    }
    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if view === model.webView && (error as NSError).code != NSURLErrorCancelled { failed() }
    }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { if view === model.webView { failed() } }
}
