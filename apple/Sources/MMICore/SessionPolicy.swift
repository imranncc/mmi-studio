import Foundation

public extension StudioConfiguration {
    static func preview(port: String?) -> StudioConfiguration? {
        #if false
        guard let raw = port, let number = Int(raw), String(number) == raw,
              (1024...65535).contains(number),
              let url = URL(string: "http://127.0.0.1:\(number)") else { return nil }
        return StudioConfiguration(origin: url)
        #else
        return nil
        #endif
    }

}
