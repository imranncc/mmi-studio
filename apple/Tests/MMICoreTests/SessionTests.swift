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
}
