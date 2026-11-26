import Foundation

public enum NavigationPolicy {
    public static func canBridge(main: Bool, sender: URL?, current: URL?, site: StudioConfiguration) -> Bool {
        main && site.trustedPage(sender) && site.trustedPage(current)
    }
}
