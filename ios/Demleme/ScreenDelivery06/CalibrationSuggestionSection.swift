import SwiftUI

/// E54 (`pane-cl`): the server suggestion with one accept action. The iPhone shows it in the
/// batch summary, the iPad on the calibration screen.
struct CalibrationSuggestionSection: View {
    let model: CalibrationSuggestionModel
    var idPrefix = "phone.e15"
    /// Shown when the server has no suggestion; `nil` shows no section then.
    var emptyText: String?

    var body: some View {
        if model.isVisible || (model.hasLoaded && emptyText != nil) {
            Section(UiText.text("calibration.title")) {
                if let notice = model.notice {
                    Text(UiText.text(notice.textKey))
                        .accessibilityIdentifier("\(idPrefix).calibration.notice")
                }
                if let offer = model.offer {
                    values(offer)
                    action
                } else if model.loadFailed {
                    Text(UiText.text("calibration.failed"))
                    Button(UiText.text("search.retry")) {
                        Task { await model.load() }
                    }
                    .accessibilityIdentifier("\(idPrefix).calibration.retry")
                } else if model.notice == nil, let emptyText {
                    Text(emptyText)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
        }
    }

    @ViewBuilder
    private func values(_ offer: CalibrationOffer) -> some View {
        LabeledContent(
            UiText.text("calibration.current_efficiency"),
            value: LiveCalibrationService.percent(offer.currentPct)
        )
        LabeledContent(
            UiText.text("calibration.suggested_efficiency"),
            value: LiveCalibrationService.percent(offer.suggestedPct)
        )
        LabeledContent(UiText.text("calibration.batches_used"), value: "\(offer.batchesUsed)")
    }

    @ViewBuilder
    private var action: some View {
        if model.mayEdit {
            Button(UiText.text("calibration.apply")) {
                model.requestAcceptance()
            }
            .disabled(model.coordinator.pendingActionID != nil)
            .accessibilityIdentifier("\(idPrefix).action.calibration")
        } else if model.notice != .noPermission {
            Text(UiText.text("calibration.no_permission"))
                .foregroundStyle(DemlemeColor.label2)
        }
    }
}

/// The confirmation step. The profile does not change without it.
struct CalibrationConfirmation: ViewModifier {
    let model: CalibrationSuggestionModel?

    func body(content: Content) -> some View {
        content.alert(
            model?.coordinator.pendingConfirmation?.title ?? "",
            // `confirm` and `cancelConfirmation` end the dialog. A setter that cancels could
            // remove the confirmation before the confirm task starts.
            isPresented: Binding(
                get: { model?.coordinator.pendingConfirmation != nil },
                set: { _ in }
            )
        ) {
            Button(UiText.text("calibration.apply")) {
                Task { await model?.coordinator.confirm() }
            }
            Button(UiText.text("calibration.cancel"), role: .cancel) {
                model?.coordinator.cancelConfirmation()
            }
        } message: {
            Text(model?.coordinator.pendingConfirmation?.message ?? "")
        }
    }
}
