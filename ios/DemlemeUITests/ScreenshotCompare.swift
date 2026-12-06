import CoreGraphics
import XCTest

/// Pixel compare helper for iPad screenshots (UIQ-11).
/// It has no business rules. It only counts pixels that differ by more than a tolerance.
enum ScreenshotCompare {
    struct Result {
        let width: Int
        let height: Int
        let differentPixels: Int
        let ratio: Double
        let sizeMatches: Bool

        func passes(threshold: Double) -> Bool {
            sizeMatches && ratio <= threshold
        }
    }

    /// Maximum difference for one color channel (0...255) that still counts as equal.
    static let channelTolerance = 4
    /// Maximum share of different pixels (0...1) that still passes.
    static let defaultThreshold = 0.001

    /// Directory for baselines: `ios/DemlemeUITests/Baselines/<device>-<orientation>/`.
    /// Only a CI run makes baselines. Claude reviews and commits them.
    static func baselineURL(device: String, orientation: String, name: String, filePath: String = #filePath) -> URL {
        URL(fileURLWithPath: filePath)
            .deletingLastPathComponent()
            .appendingPathComponent("Baselines", isDirectory: true)
            .appendingPathComponent("\(device)-\(orientation)", isDirectory: true)
            .appendingPathComponent("\(name).png")
    }

    static func compare(_ lhs: UIImage, _ rhs: UIImage) -> Result? {
        guard let lhsImage = lhs.cgImage, let rhsImage = rhs.cgImage else { return nil }
        guard lhsImage.width == rhsImage.width, lhsImage.height == rhsImage.height else {
            return Result(
                width: lhsImage.width, height: lhsImage.height, differentPixels: lhsImage.width * lhsImage.height,
                ratio: 1, sizeMatches: false
            )
        }
        guard let pa = rgba(lhsImage), let pb = rgba(rhsImage) else { return nil }
        var different = 0
        var index = 0
        while index < pa.count {
            let delta = max(
                abs(Int(pa[index]) - Int(pb[index])),
                abs(Int(pa[index + 1]) - Int(pb[index + 1])),
                abs(Int(pa[index + 2]) - Int(pb[index + 2]))
            )
            if delta > channelTolerance { different += 1 }
            index += 4
        }
        let total = lhsImage.width * lhsImage.height
        return Result(
            width: lhsImage.width, height: lhsImage.height, differentPixels: different,
            ratio: total == 0 ? 0 : Double(different) / Double(total), sizeMatches: true
        )
    }

    private static func rgba(_ image: CGImage) -> [UInt8]? {
        let width = image.width
        let height = image.height
        var data = [UInt8](repeating: 0, count: width * height * 4)
        let space = CGColorSpaceCreateDeviceRGB()
        let info = CGImageAlphaInfo.premultipliedLast.rawValue
        let drawn = data.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: space, bitmapInfo: info
            ) else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        return drawn ? data : nil
    }
}

/// Self-test of the compare helper. It needs no app and no baseline.
final class ScreenshotCompareTests: XCTestCase {
    private func solid(_ gray: CGFloat, size: CGSize = CGSize(width: 40, height: 40)) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor(white: gray, alpha: 1).setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
    }

    func testSameImagePasses() throws {
        let result = try XCTUnwrap(ScreenshotCompare.compare(solid(0.5), solid(0.5)))
        XCTAssertEqual(result.differentPixels, 0)
        XCTAssertTrue(result.passes(threshold: ScreenshotCompare.defaultThreshold))
    }

    func testDifferentImageFails() throws {
        let result = try XCTUnwrap(ScreenshotCompare.compare(solid(0.2), solid(0.8)))
        XCTAssertEqual(result.ratio, 1, accuracy: 0.0001)
        XCTAssertFalse(result.passes(threshold: ScreenshotCompare.defaultThreshold))
    }

    func testSizeMismatchFails() throws {
        let result = try XCTUnwrap(
            ScreenshotCompare.compare(solid(0.5), solid(0.5, size: CGSize(width: 20, height: 40)))
        )
        XCTAssertFalse(result.sizeMatches)
        XCTAssertFalse(result.passes(threshold: 1))
    }
}
