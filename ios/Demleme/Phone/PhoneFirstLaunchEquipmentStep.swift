import SwiftUI

/// E10 (`pane-ob`) on the iPhone: the equipment step that follows the workspace setup.
///
/// It is the E29 wizard with a "later" button. The step is for a Home workspace only; the
/// same wizard stays in the More list, so a skipped step is not lost.
struct PhoneFirstLaunchEquipmentStep: View {
    let service: any PhoneDeliveryService
    let onDone: () -> Void

    /// True when the first launch shows the equipment step after the workspace setup.
    /// This is a user interface rule; the server checks the permission.
    static func isOffered(isPad: Bool, mode: String) -> Bool {
        !isPad
            && PhoneE01E11Key.e10.allowedActions.contains(.runEquipmentWizard)
            && PhoneMoreView.offersEquipmentWizard(mode: mode)
    }

    var body: some View {
        NavigationStack {
            PhoneEquipmentWizardDestination(service: service, onFinished: onDone)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(UiText.text("e29.later"), action: onDone)
                            .accessibilityIdentifier("phone.first_launch.equipment_later")
                    }
                }
        }
        .tint(DemlemeColor.tint)
        .accessibilityIdentifier("phone.first_launch.equipment")
    }
}
