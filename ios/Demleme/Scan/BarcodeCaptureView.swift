import SwiftUI

/// Reads one barcode with the camera, or takes it from the text field (hand scanner).
/// It only returns the text; it writes nothing.
struct BarcodeCaptureView: View {
    let onCode: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var typed = ""

    init(onCode: @escaping (String) -> Void) {
        self.onCode = onCode
    }

    var body: some View {
        NavigationStack {
            Form {
                if DataScannerView.isAvailable {
                    DataScannerView { code in use(code) }
                        .frame(height: 280)
                        .accessibilityIdentifier("barcode.camera_view")
                } else {
                    Text(UiText.text("scan.camera_unavailable"))
                        .foregroundStyle(DemlemeColor.label2)
                }
                TextField(UiText.text("scan.code_label"), text: $typed)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .accessibilityIdentifier("barcode.field")
                Button(UiText.text("scan.barcode_use")) { use(typed) }
                    .disabled(typed.isEmpty)
                    .accessibilityIdentifier("barcode.use")
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("scan.cancel")) { dismiss() }
                }
            }
        }
    }

    private func use(_ code: String) {
        onCode(code)
        dismiss()
    }
}
