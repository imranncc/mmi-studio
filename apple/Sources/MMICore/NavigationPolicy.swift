import Foundation

public enum NavigationPolicy {
    public static func canBridge(main: Bool, sender: URL?, current: URL?, site: StudioConfiguration) -> Bool {
        main && site.trustedPage(sender) && site.trustedPage(current)
    }
    public static func exportName(_ name: String) -> String {
        let leaf = (name as NSString).lastPathComponent
        let suffix = (leaf as NSString).pathExtension.lowercased()
        guard leaf.count <= 120, ["json", "wav", "webm", "m4a", "mp4"].contains(suffix),
              !leaf.hasPrefix("."), !leaf.contains("\\"),
              leaf.rangeOfCharacter(from: .controlCharacters) == nil else { return "practice-export" }
        return leaf
    }
}
