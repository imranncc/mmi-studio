import SwiftUI
import MMICore

@main struct MMIStudioApp: App {
    var body: some Scene { WindowGroup { PracticeWindow() } }
}
private struct PracticeWindow: View {
    @AccessibilityFocusState private var tutorFocus: Bool
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var model = StudioModel()
    var body: some View {
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    Image(systemName: "leaf.fill").foregroundStyle(Color.studioGreen)
                    Text("MMI Studio").font(.headline)
                    Spacer()
                    if model.loading { ProgressView().controlSize(.small) }
                    Button { model.showConnection = true } label: { Label("Tutor", systemImage: "person.crop.circle") }
                        .accessibilityFocused($tutorFocus).buttonStyle(.bordered).help("Open practice settings")
                    Menu {
                        
                        Button("Reload studio") { model.reloadStudio() }
                        Text("Keep the app open during a recording.")
                    } label: { Image(systemName: "ellipsis.circle").font(.title3) }.menuStyle(.borderlessButton)
                }.padding(.horizontal, 18).padding(.vertical, 9).background(Color.studioCream)
                if let error = model.error, !model.showConnection {
                    HStack(alignment: .top) {
                        Image(systemName: "exclamationmark.circle")
                        Text(error).font(.callout)
                        Spacer()
                        Button("Retry") { model.reloadStudio() }
                        Button("Dismiss") {model.error = nil}
                    }.padding(12).background(Color.orange.opacity(0.12))
                }
                StudioWebView(model: model).id(model.connected)
            }
            .onChange(of: scenePhase) { _, phase in
                guard phase != .inactive else { return }
                model.setBackground(phase == .background)
            }
            .background(Color.studioCream).tint(Color.studioGreen)
            .sheet(isPresented: $model.showConnection, onDismiss: { tutorFocus = true; model.nextExport() }) { ConnectionView(model: model) }
            #if os(macOS)
            .frame(minWidth: 900, minHeight: 650)
            #else
            .sheet(isPresented: Binding(get: {model.shareURL != nil}, set: { if !$0 {model.dismissExport()} }), onDismiss: { model.didDismissExport() }) {
                if let url = model.shareURL { ShareSheet(url: url) }
            }
            #endif

    }
}
#if os(iOS)
private struct ShareSheet: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [url], applicationActivities: nil) }
    func updateUIViewController(_ view: UIActivityViewController, context: Context) {}
}
#endif
