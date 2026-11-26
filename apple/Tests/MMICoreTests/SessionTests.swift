import XCTest
import Foundation
@testable import MMICore

final class SessionTests: XCTestCase {
    let home = URL(string:"https://studio.invalid")!
    func testPreviewSettings() {
        for port in [nil, "", "-7", "00001234", "1023", "65536", "bad"] {
            XCTAssertNil(StudioConfiguration.preview(port: port))
        }
        #if DEBUG
        XCTAssertEqual(StudioConfiguration.preview(port: "5173")?.origin.port, 5173)
        #else
        XCTAssertNil(StudioConfiguration.preview(port: "5173"))
        #endif
    }
    func testLessonAndSignInReload() {
        let site = StudioConfiguration(origin:home)!
        let lesson = home.appendingPathComponent("lesson")
        XCTAssertEqual(site.reloadTarget(lesson),lesson)
        for path in ["login","sign-in","auth/callback","oauth"] {
            let redirect = home.appendingPathComponent(path)
            XCTAssertTrue(site.isSignIn(redirect))
            XCTAssertEqual(site.reloadTarget(redirect),home)
        }
        XCTAssertEqual(site.reloadTarget(URL(string:"https://other.invalid")),home)
    }
    func testExternalLinkRequiresAnIntentionalTap() {
        let link = URL(string:"https://help.invalid")
        XCTAssertTrue(NavigationPolicy.externalLink(link,userAction:true,trusted:true))
        XCTAssertFalse(NavigationPolicy.externalLink(link,userAction:false,trusted:true))
        XCTAssertFalse(NavigationPolicy.externalLink(link,userAction:true,trusted:false))
        XCTAssertFalse(NavigationPolicy.externalLink(URL(string:"custom:bad"),userAction:true,trusted:true))
    }
    func testOriginAndFrameBeforePrompt() {
        let site = StudioConfiguration(origin:home)!
        func allowed(_ main: Bool, _ port: Int) -> Bool {
            site.canCapture(main:main,sender:home,current:home,scheme:"https",host:"studio.invalid",port:port)
        }
        XCTAssertTrue(allowed(true,443))
        XCTAssertFalse(allowed(true,8443))
        XCTAssertFalse(allowed(false,443))
    }
    func testDownloadTypes() {
        for mime in ["application/json","audio/wav","audio/mp4"] { XCTAssertTrue(NavigationPolicy.exportType(mime)) }
        for mime in ["text/html","application/javascript","image/svg+xml"] { XCTAssertFalse(NavigationPolicy.exportType(mime)) }
    }
}
