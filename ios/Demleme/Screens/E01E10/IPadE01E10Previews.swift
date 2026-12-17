import SwiftUI

#if DEBUG
#Preview("iPad 11 inch · Light · EN") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 11 inch · Dark · EN") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 13 inch · Light · EN") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("iPad 13 inch · Dark · Largest Dynamic Type") {
    IPadE01E10View(service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E02 · iPad 11 inch · Light") {
    IPadE01E10View(initialScreen: .e02, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E02 · iPad 11 inch · Dark") {
    IPadE01E10View(initialScreen: .e02, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E02 · iPad 13 inch · Light") {
    IPadE01E10View(initialScreen: .e02, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E02 · iPad 13 inch · Dark") {
    IPadE01E10View(initialScreen: .e02, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E05 · iPad 11 inch · Light") {
    IPadE01E10View(initialScreen: .e05, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E10 · iPad 11 inch · Light") {
    IPadE01E10View(initialScreen: .e10, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E05 · iPad 11 inch · Dark") {
    IPadE01E10View(initialScreen: .e05, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E10 · iPad 11 inch · Dark") {
    IPadE01E10View(initialScreen: .e10, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E05 · iPad 13 inch · Light") {
    IPadE01E10View(initialScreen: .e05, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E10 · iPad 13 inch · Light") {
    IPadE01E10View(initialScreen: .e10, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E05 · iPad 13 inch · Dark") {
    IPadE01E10View(initialScreen: .e05, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E10 · iPad 13 inch · Dark") {
    IPadE01E10View(initialScreen: .e10, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("iPad 11 inch · Light · E08") {
    IPadE01E10View(initialScreen: .e08, service: IPadE01E10SettingsFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 11 inch · Dark · E08") {
    IPadE01E10View(initialScreen: .e08, service: IPadE01E10SettingsFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 13 inch · Light · E08") {
    IPadE01E10View(initialScreen: .e08, service: IPadE01E10SettingsFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("iPad 13 inch · Dark · E08") {
    IPadE01E10View(initialScreen: .e08, service: IPadE01E10SettingsFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E04 Brew day · iPad 11 inch · Light") {
    IPadE01E10View(initialScreen: .e04, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E04 Brew day · iPad 11 inch · Dark") {
    IPadE01E10View(initialScreen: .e04, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("E04 Brew day · iPad 13 inch · Light") {
    IPadE01E10View(initialScreen: .e04, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("E04 Brew day · iPad 13 inch · Dark") {
    IPadE01E10View(initialScreen: .e04, service: IPadE01E10UITestFixtureService())
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}
#endif
