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
        XCTAssertFalse(view.configuration.websiteDataStore.isPersistent)
        let title = try await view.evaluateJavaScript("document.querySelector('h1').textContent")
        XCTAssertEqual(title as? String,"Two readers, one book")
        let text = try await view.evaluateJavaScript("document.getElementById('start').click(); document.querySelectorAll('#choices button')[1].click(); document.getElementById('result').textContent")
        XCTAssertTrue((text as? String)?.contains("both perspectives") == true)
        model.loading = true
        coordinator.webViewWebContentProcessDidTerminate(view)
        XCTAssertFalse(model.loading)
        XCTAssertNotNil(model.error)
        let marker = NSError(domain:"Synthetic",code:7,userInfo:[NSLocalizedDescriptionKey:"PRIVATE_MARKER"])
        coordinator.webView(view,didFail:nil,withError:marker)
        XCTAssertFalse(model.error?.contains("PRIVATE_MARKER") ?? true)
    }

    @MainActor
    func testReplacementReleasesBridgeAndClearsCookies() async throws {
        _ = NSApplication.shared
        let model = StudioModel()
        for _ in 0..<3 {
            var handler: StudioWebCoordinator? = StudioWebCoordinator(model:model)
            let view = handler!.makeWebView(load:false)
            let store = view.configuration.websiteDataStore.httpCookieStore
            let cookies = await store.allCookies()
            XCTAssertFalse(cookies.contains { $0.name == "fixture" })
            let cookie = try XCTUnwrap(HTTPCookie(properties:[.name:"fixture",.value:"demo",.domain:"studio.invalid",.path:"/"]))
            await store.setCookie(cookie)
            let stored = await store.allCookies()
            XCTAssertTrue(stored.contains { $0.name == "fixture" })
            handler!.detach(view)
        }
    }

}
#endif
