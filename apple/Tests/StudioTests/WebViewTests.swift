#if os(macOS)
import AppKit
import Network
import XCTest
import WebKit
@testable import MMIStudio

final class WebViewTests: XCTestCase {
    @MainActor
    private func waitForPage(_ model: StudioModel) async throws {
        for _ in 0..<150 {
            if !model.loading { return }
            try await Task.sleep(nanoseconds: 40_000_000)
        }
        XCTFail("Practice page never finished")
    }

    @MainActor
    func testOfflineStationAndRecovery() async throws {
        _ = NSApplication.shared
        let model = StudioModel()
        let coordinator = StudioWebCoordinator(model: model)
        let view = coordinator.makeWebView()
        defer { coordinator.detach(view) }
        try await waitForPage(model)
        XCTAssertNil(model.error)
        XCTAssertEqual(view.url?.lastPathComponent, "Studio.html")
        let title = try await view.evaluateJavaScript("document.querySelector('h1').textContent")
        XCTAssertEqual(title as? String,"Two readers, one book")
        let text = try await view.evaluateJavaScript("document.getElementById('start').click(); document.querySelectorAll('#choices button')[1].click(); document.getElementById('result').textContent")
        XCTAssertTrue((text as? String)?.contains("both perspectives") == true)
        model.loading = true
        coordinator.webViewWebContentProcessDidTerminate(view)
        XCTAssertFalse(model.loading)
        XCTAssertNotNil(model.error)
    }

}
#endif
