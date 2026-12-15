import SwiftUI

#if DEBUG
#Preview("E06 Fermentation · iPad 11 inch · Light") {
    IPadE01E10View(initialScreen: .e06, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E06 Fermentation · iPad 11 inch · Dark") {
    IPadE01E10View(initialScreen: .e06, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E06 Fermentation · iPad 13 inch · Light") {
    IPadE01E10View(initialScreen: .e06, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E06 Fermentation · iPad 13 inch · Dark") {
    IPadE01E10View(initialScreen: .e06, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}
#endif
