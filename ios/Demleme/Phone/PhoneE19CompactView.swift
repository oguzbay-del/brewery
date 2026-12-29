import Foundation
import SwiftUI

/// Shows today's task and the complete-task action for the E19 iPhone screen.
/// The caller sends the `batchstep_update` API operation. The view does not calculate the step state.
@MainActor
struct PhoneE19CompactView: View {
    let presentation: PhoneCompactPresentation
    /// Default: hide the in-view title; the navigation title is the only primary title.
    static let showsInViewTitleDefault = UpliftTypography.e19ShowsInViewTitle
    /// False when the caller already sets a navigation title (`PhoneLiveCompactDestination`).
    var showsInViewTitle = Self.showsInViewTitleDefault
    let onCompleteTask: (PhoneCompactAction) async throws -> Void

    @State private var coordinator = PhoneActionCoordinator()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                if showsInViewTitle {
                    Text(presentation.title)
                        .font(.title2.bold())
                        .upliftTitleWrap()
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityIdentifier(UpliftTypography.e19InViewTitleAccessibilityID)
                }

                ForEach(presentation.sections) { section in
                    taskSection(section)
                }

                ForEach(completeActions) { action in
                    Button {
                        Task {
                            await coordinator.run(
                                id: action.id,
                                errorText: { error in
                                    error.localizedDescription
                                },
                                operation: {
                                    try await onCompleteTask(action)
                                }
                            )
                        }
                    } label: {
                        Label {
                            Text(action.title)
                                .fixedSize(horizontal: false, vertical: true)
                        } icon: {
                            if let systemImage = action.systemImage {
                                Image(systemName: systemImage)
                            }
                        }
                    }
                    .modifier(MainActionStyle(isMain: action.id == Self.mainActionID(in: completeActions)))
                    .disabled(coordinator.pendingActionID != nil)
                    .accessibilityLabel(action.title)
                    .accessibilityHint(
                        KatalogLocale.device == .tr
                            ? "Bu görevi tamamlandı olarak işaretler."
                            : "Marks this task complete."
                    )
                    .accessibilityIdentifier("phone.\(screenID).action.\(action.id)")
                }

                if let errorMessage = coordinator.errorMessage {
                    Text(errorMessage)
                        .font(.footnote)
                        .foregroundStyle(.red)
                        .accessibilityIdentifier("phone.\(screenID).error")
                }
            }
            .padding(DemlemeMetric.space4)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
        .accessibilityIdentifier("phone.\(screenID).screen")
    }

    private var screenID: String { presentation.screen.rawValue.lowercased() }

    /// A screen has one main action (design system): the first task. The other tasks are secondary.
    static func mainActionID(in actions: [PhoneCompactAction]) -> String? {
        actions.first?.id
    }

    private var completeActions: [PhoneCompactAction] {
        presentation.permittedActions.filter { $0.capability == .completeTodayTask }
    }

    @ViewBuilder
    private func taskSection(_ section: PhoneCompactSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            CompactSectionHeader(title: section.title)
            ForEach(section.fields) { field in
                CompactLabeledValue(label: field.label, value: field.value)
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("\(field.label): \(field.value)")
                    .accessibilityIdentifier("phone.\(screenID).field.\(field.id)")
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
    }
}
