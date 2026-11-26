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
            weak var old = handler
            let view = handler!.makeWebView(load:false)
            let store = view.configuration.websiteDataStore.httpCookieStore
            let cookies = await store.allCookies()
            XCTAssertFalse(cookies.contains { $0.name == "fixture" })
            let cookie = try XCTUnwrap(HTTPCookie(properties:[.name:"fixture",.value:"demo",.domain:"studio.invalid",.path:"/"]))
            await store.setCookie(cookie)
            let stored = await store.allCookies()
            XCTAssertTrue(stored.contains { $0.name == "fixture" })
            handler!.detach(view)
            handler = nil
            XCTAssertNil(view.navigationDelegate)
            XCTAssertNil(view.uiDelegate)
            XCTAssertNil(model.webView)
            XCTAssertNil(old)
        }
    }

    #if DEBUG
    @MainActor
    func testBridgeStatusSettingsAndBackgroundDeadline() async throws {
        _ = NSApplication.shared
        let model = StudioModel()
        model.connected = true
        let coordinator = StudioWebCoordinator(model:model)
        let view = coordinator.makeWebView(load:false)
        defer { coordinator.detach(view) }
        let window = NSWindow(contentRect: NSRect(x:0,y:0,width:550,height:400),styleMask:[.borderless],backing:.buffered,defer:false)
        window.contentView = view
        window.orderBack(nil)
        defer { window.orderOut(nil) }
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host:"127.0.0.1",port:.any)
        let listener = try NWListener(using:parameters)
        defer { listener.cancel() }
        let listening = expectation(description:"Loopback listener")
        listener.stateUpdateHandler = { if case .ready = $0 { listening.fulfill() } }
        listener.newConnectionHandler = { connection in
            connection.start(queue:.main)
            connection.receive(minimumIncompleteLength:1,maximumLength:8192) { _,_,_,_ in
                let html = "<html><body>Fixture</body></html>"
                let reply = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: \(html.utf8.count)\r\nConnection: close\r\n\r\n" + html
                connection.send(content:Data(reply.utf8),completion:.contentProcessed { _ in connection.cancel() })
            }
        }
        listener.start(queue:.main)
        await fulfillment(of:[listening],timeout:4)
        let port = try XCTUnwrap(listener.port)
        let previous = getenv("MMI_PORT").map { String(cString:$0) }
        setenv("MMI_PORT",String(port.rawValue),1)
        defer { if let previous { setenv("MMI_PORT",previous,1) } else { unsetenv("MMI_PORT") } }
        let url = try XCTUnwrap(model.site?.origin)
        view.load(URLRequest(url:url))
        try await waitForPage(model)
        XCTAssertNil(model.error)
        func bridge(_ method: String) async throws -> [String:Any] {
            try await withCheckedThrowingContinuation { continuation in
                view.callAsyncJavaScript("return await window.mmiNative.call({method:name});",
                                         arguments:["name":method],in:nil,in:.page) { result in
                    switch result {
                    case .success(let value): continuation.resume(returning: value as? [String:Any] ?? [:])
                    case .failure(let error): continuation.resume(throwing:error)
                    }
                }
            }
        }
        let status = try await bridge("status")
        XCTAssertEqual(status["connected"] as? Bool,false)
        XCTAssertEqual(status["platform"] as? String,"macOS")
        let settings = try await bridge("settings")
        XCTAssertEqual(settings["opened"] as? Bool,true)
        XCTAssertTrue(model.showConnection)
        let result = try await view.evaluateJavaScript("""
        window.hits=0; window.deadline=42;
        window.addEventListener('mmi-native-background',()=>window.hits++);
        Object.defineProperty(document,'hidden',{configurable:true,value:false});
        for(const e of ['hidden','hidden','visible','hidden'])window.dispatchEvent(new Event('mmi-app-'+e));
        [window.hits,window.deadline]
        """)
        XCTAssertEqual(result as? [Int],[2,42])
    }
    #endif
}
#endif
