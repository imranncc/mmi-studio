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

@MainActor final class StudioWebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply, WKDownloadDelegate {
    let model: StudioModel
    private var destinations: [ObjectIdentifier: URL] = [:]
    private var responseSourceTrusted = false
    private var active: [ObjectIdentifier: WKDownload] = [:]
    init(model: StudioModel) { self.model = model }
    func makeWebView(load: Bool = true) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        #if os(iOS)
        config.allowsInlineMediaPlayback = true
        #endif
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "mmi")
        let script = """
        if (window === window.top) {
          Object.defineProperty(window, 'mmiNative', {value:Object.freeze({
            call:body=>window.webkit.messageHandlers.mmi.postMessage(body)
          })});
          let hidden=false;
          function visibility(next) {
            if(next&&!hidden)window.dispatchEvent(new Event('mmi-native-background'));
            hidden=next;
          }
          window.addEventListener('mmi-app-hidden',()=>visibility(true));
          window.addEventListener('mmi-app-visible',()=>visibility(document.hidden));
          document.addEventListener('visibilitychange',()=>{
            visibility(document.hidden);
          });
        }
        """
        if model.connected {
            config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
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
        for download in active.values { download.delegate = nil; download.cancel { _ in } }
        active.removeAll()
        #if os(iOS)
        for url in destinations.values { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        #endif
        destinations.removeAll()
        if model.webView === view { model.clearExports(); model.webView = nil }
        view.configuration.userContentController.removeAllUserScripts()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "mmi", contentWorld: .page)
        view.navigationDelegate = nil
        view.uiDelegate = nil
    }
    func authorized(_ frame: WKFrameInfo, _ view: WKWebView?) -> Bool {
        guard model.connected, let site = model.site, let view, view === model.webView else { return false }
        return NavigationPolicy.canBridge(main: frame.isMainFrame, sender: frame.request.url, current: view.url, site: site)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard authorized(message.frameInfo, message.webView),
              let body = message.body as? [String:Any] else { replyHandler(nil, "Not available"); return }
        switch body["method"] as? String {
        case "status":
            #if os(macOS)
            let platform = "macOS"
            #else
            let platform = "iOS"
            #endif
            replyHandler(["mode":"demo-host","platform":platform,"connected":false], nil)
        case "settings": model.showConnection = true; replyHandler(["opened":true],nil)
        default: replyHandler(nil, "Unsupported request")
        }
    }
    private func allowed(_ url: URL?) -> Bool {
        guard let url else { return false }
        if !model.connected { return url.isFileURL && url.standardizedFileURL == StudioModel.fixture?.standardizedFileURL }
        guard let site = model.site else { return false }
        if url.scheme == "blob" { return site.trustedPage(URL(string:String(url.absoluteString.dropFirst(5)))) }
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
        if action.targetFrame?.isMainFrame == true { responseSourceTrusted = trusted }
        if action.shouldPerformDownload {
            decisionHandler(authorized(action.sourceFrame, view) ? .download : .cancel)
        } else { decisionHandler(action.targetFrame?.isMainFrame == true ? .allow : .cancel) }
    }
    func webView(_ view: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard view === model.webView, response.isForMainFrame, allowed(response.response.url) else { decisionHandler(.cancel); return }
        let header = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        let attachment = header.lowercased().hasPrefix("attachment")
        if attachment || !response.canShowMIMEType {
            let permit = responseSourceTrusted && model.connected && model.site?.trustedPage(view.url) == true
                && NavigationPolicy.exportType(response.response.mimeType)
            decisionHandler(permit ? .download : .cancel)
        } else { decisionHandler(.allow) }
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
    func webView(_ view: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let matches = model.site?.canCapture(main: frame.isMainFrame, sender: frame.request.url, current: view.url,
                                             scheme: origin.protocol, host: origin.host, port: origin.port) == true
        decisionHandler(matches && authorized(frame, view) ? .prompt : .deny)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { track(download, in: webView) }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { track(download, in: webView) }
    private func track(_ download: WKDownload, in view: WKWebView) {
        guard view === model.webView, model.connected else { download.cancel { _ in }; return }
        active[ObjectIdentifier(download)] = download
        download.delegate = self
    }
    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, decisionHandler: @escaping (WKDownload.RedirectPolicy) -> Void) {
        decisionHandler(.cancel)
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        guard active[ObjectIdentifier(download)] != nil, model.connected, allowed(response.url),
              NavigationPolicy.exportType(response.mimeType) else {
            active.removeValue(forKey: ObjectIdentifier(download))
            completionHandler(nil); return
        }
        let filename = NavigationPolicy.exportName(suggestedFilename)
        #if os(macOS)
        let panel = NSSavePanel(); panel.nameFieldStringValue = filename
        panel.begin { result in
            let url = result == .OK && self.active[ObjectIdentifier(download)] != nil ? panel.url : nil
            if url == nil { self.active.removeValue(forKey: ObjectIdentifier(download)) }
            if let url { self.destinations[ObjectIdentifier(download)] = url }
            completionHandler(url)
        }
        #else
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("mmi-export-" + UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let url = folder.appendingPathComponent(filename); destinations[ObjectIdentifier(download)] = url; completionHandler(url)
        } catch { completionHandler(nil); model.error = "The device export could not be created." }
        #endif
    }
    func downloadDidFinish(_ download: WKDownload) {
        active.removeValue(forKey: ObjectIdentifier(download))
        let url = destinations.removeValue(forKey: ObjectIdentifier(download))
        #if os(iOS)
        if let url { model.offer(url) }
        #endif
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        active.removeValue(forKey: ObjectIdentifier(download))
        let failed = destinations.removeValue(forKey: ObjectIdentifier(download))
        #if os(iOS)
        if let failed { try? FileManager.default.removeItem(at: failed.deletingLastPathComponent()) }
        #else
        _ = failed
        #endif
        model.error = "The export did not finish. Retry from the original recording or progress page." }
    #if os(macOS)
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard authorized(frame, webView) else { completionHandler(nil); return }
        let panel = NSOpenPanel(); panel.allowsMultipleSelection = parameters.allowsMultipleSelection; panel.canChooseDirectories = false
        panel.begin { completionHandler($0 == .OK && self.authorized(frame, webView) ? panel.urls : nil) }
    }
    #endif
}
