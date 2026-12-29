import SwiftUI

/// Shared look of the Kit buttons. The variant sets fill and text color.
private struct GristoraButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let fill: Color
    let ink: Color
    var border: Color?

    @Environment(\.isEnabled) private var isEnabled
    @ScaledMetric(relativeTo: .body) private var minHeight = DemlemeMetric.controlHeight

    var body: some View {
        configuration.label
            .font(.body.weight(.semibold))
            .multilineTextAlignment(.center)
            // A label wraps to more lines; it is never cut (Dynamic Type).
            .fixedSize(horizontal: false, vertical: true)
            .foregroundStyle(isEnabled ? ink : DemlemeColor.label2)
            .padding(.horizontal, DemlemeMetric.space4)
            .padding(.vertical, DemlemeMetric.space2)
            .frame(minHeight: minHeight)
            .background(
                isEnabled ? fill : DemlemeColor.fill,
                in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
            )
            .overlay {
                if let border, isEnabled {
                    RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                        .strokeBorder(border)
                }
            }
            .opacity(configuration.isPressed ? 0.7 : 1)
            .contentShape(RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous))
    }
}

/// The one main action of a screen.
struct GristoraPrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        GristoraButtonBody(configuration: configuration, fill: DemlemeColor.tintFill, ink: DemlemeColor.tintInk)
    }
}

/// A second action next to the main action.
struct GristoraSecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        GristoraButtonBody(configuration: configuration, fill: DemlemeColor.fill, ink: DemlemeColor.tint)
    }
}

/// An action that deletes or cannot be undone. The caller must ask for confirmation.
struct GristoraDestructiveButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        // `red` on `fill` is below 4.5:1 in the dark theme. `fill2` equals `card` there, so a border keeps the shape.
        GristoraButtonBody(
            configuration: configuration,
            fill: DemlemeColor.fill2,
            ink: DemlemeColor.red,
            border: DemlemeColor.red
        )
    }
}

/// The primary style for the one main action of a screen, the secondary style for the others.
struct MainActionStyle: ViewModifier {
    let isMain: Bool

    func body(content: Content) -> some View {
        if isMain {
            content.buttonStyle(.gristoraPrimary)
        } else {
            content.buttonStyle(.gristoraSecondary)
        }
    }
}

extension ButtonStyle where Self == GristoraPrimaryButtonStyle {
    static var gristoraPrimary: GristoraPrimaryButtonStyle { GristoraPrimaryButtonStyle() }
}

extension ButtonStyle where Self == GristoraSecondaryButtonStyle {
    static var gristoraSecondary: GristoraSecondaryButtonStyle { GristoraSecondaryButtonStyle() }
}

extension ButtonStyle where Self == GristoraDestructiveButtonStyle {
    static var gristoraDestructive: GristoraDestructiveButtonStyle { GristoraDestructiveButtonStyle() }
}

#Preview("Buttons") {
    VStack(spacing: DemlemeMetric.space3) {
        Button("Primary") {}.buttonStyle(.gristoraPrimary)
        Button("Secondary") {}.buttonStyle(.gristoraSecondary)
        Button("Destructive") {}.buttonStyle(.gristoraDestructive)
        Button("Disabled") {}.buttonStyle(.gristoraPrimary).disabled(true)
    }
    .padding(DemlemeMetric.space4)
    .background(DemlemeColor.bg)
}
