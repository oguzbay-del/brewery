import SwiftUI

#if DEBUG
#Preview("E09 Production board · iPad 11 inch · Light") {
    IPadE01E10View(initialScreen: .e09, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E09 Production board · iPad 11 inch · Dark") {
    IPadE01E10View(initialScreen: .e09, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E09 Production board · iPad 13 inch · Light") {
    IPadE01E10View(initialScreen: .e09, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E09 Production board · iPad 13 inch · Dark") {
    IPadE01E10View(initialScreen: .e09, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}
#endif
