// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "MMIStudioApple",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [.library(name: "MMICore", targets: ["MMICore"]), .executable(name: "MMIStudio", targets: ["MMIStudio"])],
    targets: [
        .target(name: "MMICore"),
        .executableTarget(name: "MMIStudio", dependencies: ["MMICore"], resources: [.copy("Studio.html")]),
        .testTarget(name: "MMICoreTests", dependencies: ["MMICore"]),
        .testTarget(name: "StudioTests", dependencies: ["MMIStudio"])
    ]
)
