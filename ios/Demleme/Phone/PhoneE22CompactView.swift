import SwiftUI

/// The E22 CIP screen for iPhone.
/// It shows the CIP steps and the complete-step action.
/// The packaging record is not in iPhone scope.
struct PhoneE22CompactView: View {
    let presentation: PhoneCompactPresentation
    let onAction: (PhoneCompactAction) -> Void

    var body: some View {
        PhoneCompactContent(
            screen: presentation.screen,
            title: presentation.title,
            sections: presentation.sections,
            actions: completionActions,
            onAction: onAction
        )
    }

    private var completionActions: [PhoneCompactAction] {
        presentation.permittedActions.filter { $0.capability == .completeCIPStep }
    }
}
