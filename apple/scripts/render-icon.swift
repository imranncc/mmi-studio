// Rasterize the existing MMI Studio vector mark as Apple asset-catalog icons.
import CoreGraphics
import ImageIO
import Foundation
let root = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
var images = [[String: String]]()
for size in [16, 32, 64, 128, 256, 512, 1024] {
    let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    context.scaleBy(x: CGFloat(size) / 64, y: CGFloat(size) / 64)
    context.setFillColor(CGColor(red: 45.0/255, green: 115.0/255, blue: 86.0/255, alpha: 1)); context.fill(CGRect(x: 0, y: 0, width: 64, height: 64))
    context.setFillColor(CGColor(red: 248.0/255, green: 245.0/255, blue: 216.0/255, alpha: 1))
    context.move(to: CGPoint(x: 16, y: 44))
    for point in [(48,44),(48,21),(28,21),(18,14),(18,21),(16,21)] { context.addLine(to: CGPoint(x: point.0, y: point.1)) }
    context.closePath(); context.fillPath()
    context.setFillColor(CGColor(red: 45.0/255, green: 115.0/255, blue: 86.0/255, alpha: 1))
    for x in [23, 36] { context.fillEllipse(in: CGRect(x: x, y: 30, width: 6, height: 6)) }
    let image = context.makeImage()!
    let destination = CGImageDestinationCreateWithURL(root.appendingPathComponent("icon-\(size).png") as CFURL, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, image, nil)
    precondition(CGImageDestinationFinalize(destination))
}
images.append(["filename": "icon-1024.png", "idiom": "universal", "platform": "ios", "size": "1024x1024"])
for base in [16, 32, 128, 256, 512] {
    for scale in [1, 2] { images.append(["filename": "icon-\(base*scale).png", "idiom": "mac", "size": "\(base)x\(base)", "scale": "\(scale)x"]) }
}
try JSONSerialization.data(withJSONObject: ["images": images, "info": ["author": "xcode", "version": 1]], options: [.prettyPrinted, .sortedKeys]).write(to: root.appendingPathComponent("Contents.json"))
