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

    func canCapture(main: Bool, sender: URL?, current: URL?, scheme: String,
                    host: String, port: Int) -> Bool {
        NavigationPolicy.canBridge(main: main, sender: sender, current: current, site: self)
            && origin.scheme == scheme && origin.host?.lowercased() == host.lowercased()
            && (origin.port ?? 443) == (port == 0 ? 443 : port)
    }
}

public extension NavigationPolicy {
    static func externalLink(_ url: URL?, userAction: Bool, trusted: Bool) -> Bool {
        guard userAction, trusted, let url, url.scheme == "https", url.host != nil,
              url.user == nil, url.password == nil else { return false }
        return true
    }
    static func exportType(_ mime: String?) -> Bool {
        guard let mime = mime?.lowercased() else { return false }
        return ["application/json", "audio/wav", "audio/x-wav", "audio/webm", "audio/mp4",
                "audio/x-m4a", "video/webm", "video/mp4"].contains(mime)
    }
}

public struct ExportQueue {
    private var urls: [URL] = []
    public init() {}
    public var current: URL? { urls.first }
    public mutating func add(_ url: URL) {
        if !urls.contains(url) { urls.append(url) }
    }
    public mutating func release(_ url: URL) {
        guard current == url else { return }
        urls.removeFirst()
        let parent = url.deletingLastPathComponent()
        if parent.lastPathComponent.hasPrefix("mmi-export-") &&
            parent.deletingLastPathComponent().standardizedFileURL.path == FileManager.default.temporaryDirectory.standardizedFileURL.path {
            try? FileManager.default.removeItem(at: parent)
        }
    }
    public mutating func clear() {
        while let url = current { release(url) }
    }
}
