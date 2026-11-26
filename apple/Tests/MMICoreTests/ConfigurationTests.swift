import Foundation
import XCTest
@testable import MMICore

final class ConfigurationTests: XCTestCase {
    let origin = URL(string: "https://studio.invalid")!
    let id = "00000000-0000-4000-8000-000000000000"
    func testOriginAndBridge() {
        let site = StudioConfiguration(origin: origin)!
        XCTAssertTrue(site.trustedPage(URL(string:"https://studio.invalid:443/home")))
        for url in ["http://studio.invalid", "https://studio.invalid:444", "https://other.invalid"] {
            XCTAssertFalse(site.trustedPage(URL(string:url)))
        }
        var components = URLComponents(url: origin, resolvingAgainstBaseURL: false)!
        components.user = "fixture"
        XCTAssertFalse(site.trustedPage(components.url))
        XCTAssertTrue(NavigationPolicy.canBridge(main:true,sender:origin,current:origin,site:site))
        XCTAssertFalse(NavigationPolicy.canBridge(main:false,sender:origin,current:origin,site:site))
        XCTAssertFalse(NavigationPolicy.canBridge(main:true,sender:origin,current:URL(string:"https://other.invalid"),site:site))
    }
    func testLoopback() {
        let local = StudioConfiguration(origin: URL(string:"http://127.0.0.1:5173")!)
        #if DEBUG
        XCTAssertNotNil(local)
        #else
        XCTAssertNil(local)
        #endif
        XCTAssertNil(StudioConfiguration(origin: URL(string:"http://example.invalid:5173")!))
    }
    func testUnambiguousAudio() {
        let site = StudioConfiguration(origin:origin)!
        let pair = "action=audio&attempt="+id
        XCTAssertNoThrow(try site.recordingURL("/api/studio?"+pair))
        for query in [pair+"&action=bad","action=bad&"+pair,pair+"&attempt=bad","attempt=bad&"+pair,pair+"&%61ttempt="+id,"action=audio&attempt=bad",pair+"#extra"] {
            XCTAssertThrowsError(try site.recordingURL("/api/studio?"+query))
        }
        XCTAssertThrowsError(try site.recordingURL("//other.invalid/api/studio?"+pair))
    }
    func testNames() {
        XCTAssertEqual(NavigationPolicy.exportName("../folder/report.json"),"report.json")
        for value in ["", "..", ".private.json", "script.command"] {
            XCTAssertEqual(NavigationPolicy.exportName(value),"practice-export")
        }
    }
}
