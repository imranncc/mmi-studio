import Foundation

public extension StudioConfiguration {
    static func preview(port: String?) -> StudioConfiguration? {
        #if DEBUG
        guard let raw = port, let number = Int(raw), String(number) == raw,
              (1024...65535).contains(number),
              let url = URL(string: "http://127.0.0.1:\(number)") else { return nil }
        return StudioConfiguration(origin: url)
        #else
        return nil
        #endif
    }

    func reloadTarget(_ current: URL?) -> URL {
        guard let current, trustedPage(current), !isSignIn(current) else { return origin }
        return current
    }

    func isSignIn(_ url: URL) -> Bool {
        guard trustedPage(url) else { return false }
        let first = url.pathComponents.dropFirst().first?.lowercased() ?? ""
        return ["login", "signin", "sign-in", "auth", "oauth", "callback"].contains(first)
    }

}

public extension NavigationPolicy {
    static func externalLink(_ url: URL?, userAction: Bool, trusted: Bool) -> Bool {
        guard userAction, trusted, let url, url.scheme == "https", url.host != nil,
              url.user == nil, url.password == nil else { return false }
        return true
    }
}
