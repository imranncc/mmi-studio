import SwiftUI
import MMICore

@main struct MMIStudioApp: App {
    var body: some Scene { WindowGroup { PracticeWindow() } }
}
private struct PracticeWindow: View {
    @StateObject private var model = StudioModel()
    var body: some View {
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    Image(systemName: "leaf.fill").foregroundStyle(Color.studioGreen)
                    Text("MMI Studio").font(.headline)
                    Spacer()
                    if model.loading { ProgressView().controlSize(.small) }
                    Button { model.showConnection = true } label: { Label("Tutor", systemImage: "person.crop.circle") }
                    Menu {
                        
                        Button("Reload studio") { model.reloadStudio() }
                    } label: { Image(systemName: "ellipsis.circle").font(.title3) }.menuStyle(.borderlessButton)
                }.padding(.horizontal, 18).padding(.vertical, 9).background(Color.studioCream)
                StudioWebView(model: model).id(model.connected)
            }
            .background(Color.studioCream).tint(Color.studioGreen)
            .sheet(isPresented: $model.showConnection) { ConnectionView(model: model) }
            #if os(macOS)
            .frame(minWidth: 900, minHeight: 650)
            #endif

    }
}
