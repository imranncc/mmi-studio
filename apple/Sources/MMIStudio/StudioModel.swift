import SwiftUI
import WebKit
import MMICore

@MainActor final class StudioModel: ObservableObject {
    @Published var showConnection = false
    @Published var loading = true
    @Published var error: String?
    @Published var connected = false
    @Published var shareURL: URL?
    private var exports = ExportQueue()
    private var dismissing = false
    weak var webView: WKWebView?

    static var fixture: URL? {
        #if SWIFT_PACKAGE
        Bundle.main.url(forResource: "Studio", withExtension: "html") ?? Bundle.module.url(forResource: "Studio", withExtension: "html")
        #else
        Bundle.main.url(forResource: "Studio", withExtension: "html")
        #endif
    }
    var site: StudioConfiguration? {
        StudioConfiguration.preview(port: ProcessInfo.processInfo.environment["MMI_PORT"] ?? "5173")
    }
    var invalidPort: Bool {
        #if DEBUG
        site == nil
        #else
        false
        #endif
    }
    func setBackground(_ hidden: Bool) {
        guard connected, let view = webView, site?.trustedPage(view.url) == true else { return }
        let event = hidden ? "mmi-app-hidden" : "mmi-app-visible"
        view.evaluateJavaScript("window.dispatchEvent(new Event('\(event)'))", completionHandler: nil)
    }
    func reloadStudio() {
        guard let view = webView else { return }
        if connected, let site {
            if let url = view.url, site.reloadTarget(url) == url { view.reload() }
            else { view.load(URLRequest(url: site.origin)) }
        } else if let page = Self.fixture {
            view.loadFileURL(page, allowingReadAccessTo: page)
        } else {
            loading = false
            error = "The practice page is missing from this build."
        }
    }
    func offer(_ url: URL) {
        exports.add(url)
        nextExport()
    }
    func dismissExport() {
        dismissing = true
        shareURL = nil
    }
    func didDismissExport() {
        if let url = exports.current { exports.release(url) }
        dismissing = false
        nextExport()
    }
    func nextExport() {
        if !dismissing && !showConnection && shareURL == nil { shareURL = exports.current }
    }
    func clearExports() {
        exports.clear()
        shareURL = nil
        dismissing = false
    }
}

struct ConnectionView: View {
    @ObservedObject var model: StudioModel
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("Practice settings").font(.title.bold())
            Text(model.connected ? "Local web preview selected" : "Offline practice")
            Text("The library station uses scripted feedback. No personal account or live tutor is connected. Use only fictional answers in the local preview.")
            if model.invalidPort {
                Text("Set MMI_PORT to a port from 1024 to 65535 and reopen the app. Offline practice remains available.")
            }
            if model.site != nil {
                Button(model.connected ? "Return to offline practice" : "Open the local web preview") {
                    model.connected.toggle()
                    model.error = nil
                    dismiss()
                }
                Text("Switching resets the page. Start the companion web demo on this device before connecting.").font(.callout)
            }
            Button("Done") { dismiss() }
        }.padding(28)
    }
}
extension Color {
    static let studioCream = Color(red: 0.98, green: 0.97, blue: 0.94)
    static let studioGreen = Color(red: 0.12, green: 0.38, blue: 0.27)
}
