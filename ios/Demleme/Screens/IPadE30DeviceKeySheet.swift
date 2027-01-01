import SwiftUI
import UIKit

/// E30: the key and the data address of a new device, as on the web. The server returns them one
/// time, so a swipe does not close the sheet.
struct IPadE30DeviceKeySheet: View {
    let access: DeviceAccess

    @Environment(\.dismiss) private var dismiss
    /// The field that the user copied last.
    @State private var copied: String?

    var body: some View {
        NavigationStack {
            Form {
                Callout(tone: .warning, title: RecordText.text("device_key.warning"))
                    .accessibilityIdentifier("e30.key.warning")
                valueSection("key", access.key)
                valueSection("address", access.address)
            }
            .navigationTitle(access.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("equipment.close")) { dismiss() }
                        .accessibilityIdentifier("e30.key.close")
                }
            }
        }
        .interactiveDismissDisabled()
        .accessibilityIdentifier("screen.e30.key")
    }

    private func valueSection(_ field: String, _ value: String) -> some View {
        Section(RecordText.text("device_key.\(field)")) {
            Text(value)
                .font(.body.monospaced())
                .textSelection(.enabled)
                .accessibilityIdentifier("e30.key.\(field)")
            Button {
                UIPasteboard.general.string = value
                copied = field
            } label: {
                Label(
                    RecordText.text(copied == field ? "device_key.copied" : "device_key.copy"),
                    systemImage: copied == field ? "checkmark" : "doc.on.doc"
                )
            }
            .accessibilityIdentifier("e30.key.copy.\(field)")
        }
    }
}
