import SwiftUI

#if DEBUG
#Preview("iPad 11 inch · Light · EN · E01") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 13 inch · Dark · Largest Dynamic Type · E01") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("iPad 11 inch · Light · EN · E07") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService(), initialScreen: .e07)
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 13 inch · Dark · Largest Dynamic Type · E07") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService(), initialScreen: .e07)
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
        .frame(minWidth: 1024, minHeight: 1366)
}

#endif
