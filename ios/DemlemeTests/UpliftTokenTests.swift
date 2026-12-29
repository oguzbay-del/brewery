@testable import Demleme
import SwiftUI
import Testing
import UIKit

@MainActor
struct UpliftTokenTests {
    /// A text color and the surface below it.
    struct ColorPair: CustomTestStringConvertible, Sendable {
        let ink: String
        let surface: String

        var testDescription: String { "\(ink) on \(surface)" }
    }

    nonisolated static let pairs: [ColorPair] = [
        ColorPair(ink: "label", surface: "bg"),
        ColorPair(ink: "label", surface: "card"),
        ColorPair(ink: "label", surface: "fill"),
        ColorPair(ink: "label2", surface: "bg"),
        ColorPair(ink: "label2", surface: "card"),
        ColorPair(ink: "label2", surface: "fill"),
        ColorPair(ink: "tint", surface: "bg"),
        ColorPair(ink: "tint", surface: "card"),
        ColorPair(ink: "tint", surface: "fill"),
        ColorPair(ink: "tint-ink", surface: "tint-fill"),
        ColorPair(ink: "red", surface: "bg"),
        ColorPair(ink: "red", surface: "card"),
        ColorPair(ink: "red", surface: "fill2"),
    ]

    @Test(arguments: pairs)
    func textPairMeetsAAInEveryTheme(_ pair: ColorPair) throws {
        for style in [UIUserInterfaceStyle.light, .dark] {
            for contrast in [UIAccessibilityContrast.normal, .high] {
                let traits = UITraitCollection { mutable in
                    mutable.userInterfaceStyle = style
                    mutable.accessibilityContrast = contrast
                }
                let ratio = try Self.contrast(pair, traits: traits)
                #expect(ratio >= 4.5, "\(pair) style \(style.rawValue) contrast \(contrast.rawValue): \(ratio)")
            }
        }
    }

    @Test func highContrastDoesNotLowerTheSecondaryText() throws {
        let pair = ColorPair(ink: "label2", surface: "bg")
        for style in [UIUserInterfaceStyle.light, .dark] {
            let normal = UITraitCollection { $0.userInterfaceStyle = style }
            let high = UITraitCollection { mutable in
                mutable.userInterfaceStyle = style
                mutable.accessibilityContrast = .high
            }
            #expect(try Self.contrast(pair, traits: high) >= Self.contrast(pair, traits: normal))
        }
    }

    // MARK: Status color only for a deviation

    @Test func styleFitUsesColorOnlyForADeviation() {
        #expect(IPadE38StyleGuideView.tone(.within) == .neutral)
        #expect(IPadE38StyleGuideView.tone(.unknown) == .neutral)
        #expect(IPadE38StyleGuideView.tone(.below) == .warning)
        #expect(IPadE38StyleGuideView.tone(.above) == .warning)
        let images = [IPadStyleFitStatus.below, .within, .above, .unknown].map(IPadE38StyleGuideView.systemImage)
        #expect(Set(images).count == images.count)
        for image in images {
            #expect(UIImage(systemName: image) != nil, "\(image)")
        }
    }

    // MARK: Contrast (WCAG 2.2)

    private static func contrast(_ pair: ColorPair, traits: UITraitCollection) throws -> Double {
        let surface = try components(pair.surface, traits: traits)
        let ink = try components(pair.ink, traits: traits)
        let shown = zip(ink.rgb, surface.rgb).map { $0 * ink.alpha + $1 * (1 - ink.alpha) }
        let values = [luminance(shown), luminance(surface.rgb)].sorted()
        return (values[1] + 0.05) / (values[0] + 0.05)
    }

    private static func components(
        _ name: String,
        traits: UITraitCollection
    ) throws -> (rgb: [Double], alpha: Double) {
        let color = try #require(UIColor(named: name, in: .main, compatibleWith: traits)).resolvedColor(with: traits)
        var red = CGFloat.zero
        var green = CGFloat.zero
        var blue = CGFloat.zero
        var alpha = CGFloat.zero
        #expect(color.getRed(&red, green: &green, blue: &blue, alpha: &alpha))
        return ([red, green, blue].map(Double.init), Double(alpha))
    }

    private static func luminance(_ rgb: [Double]) -> Double {
        let linear = rgb.map { $0 <= 0.04045 ? $0 / 12.92 : pow(($0 + 0.055) / 1.055, 2.4) }
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
    }
}
