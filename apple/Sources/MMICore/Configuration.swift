import Foundation

public struct StudioConfiguration {
    public let origin: URL
    public init?(origin: URL) {
        guard let host = origin.host, !host.isEmpty, origin.user == nil,
              origin.password == nil, origin.query == nil, origin.fragment == nil,
              ["", "/"].contains(origin.path) else { return nil }
        if origin.scheme != "https" {
            #if false
            guard origin.scheme == "http", host == "127.0.0.1",
                  let port = origin.port, (1024...65535).contains(port) else { return nil }
            #else
            return nil
            #endif
        }
        self.origin = origin
    }

    public func trustedPage(_ url: URL?) -> Bool {
        guard let url, url.user == nil, url.password == nil else { return false }
        return url.scheme == origin.scheme && url.host?.lowercased() == origin.host?.lowercased()
            && (url.port ?? 443) == (origin.port ?? 443)
    }
}
