import SwiftUI

#if DEBUG
#Preview("iPad 11 inch · Light · EN") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 13 inch · Dark · Largest Dynamic Type") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E09 Production board · iPad 11 inch · Light") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService(), initialScreen: .e09)
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E09 Production board · iPad 11 inch · Dark") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService(), initialScreen: .e09)
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E09 Production board · iPad 13 inch · Light") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService(), initialScreen: .e09)
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E09 Production board · iPad 13 inch · Dark") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService(), initialScreen: .e09)
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}
#endif
