import SwiftUI

#if DEBUG
#Preview("iPad 11 inch · Light · E08") {
    IPadE01E10View(service: IPadE01E10SettingsFixtureService(), initialScreen: .e08)
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 11 inch · Dark · E08") {
    IPadE01E10View(service: IPadE01E10SettingsFixtureService(), initialScreen: .e08)
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 834, minHeight: 1194)
}

#Preview("iPad 13 inch · Light · E08") {
    IPadE01E10View(service: IPadE01E10SettingsFixtureService(), initialScreen: .e08)
        .preferredColorScheme(.light)
        .environment(\.sizeCategory, .medium)
        .frame(minWidth: 1024, minHeight: 1366)
}

#Preview("iPad 13 inch · Dark · E08") {
    IPadE01E10View(service: IPadE01E10SettingsFixtureService(), initialScreen: .e08)
        .preferredColorScheme(.dark)
        .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
        .frame(minWidth: 1024, minHeight: 1366)
}
#endif
