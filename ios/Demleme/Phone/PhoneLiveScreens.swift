import SwiftUI

/// One compact iPhone screen with its live loader: loading, error with retry, empty and ready
/// states. A completed E19 task loads the screen again, so the list shows the server state.
struct PhoneLiveCompactDestination: View {
    let screen: PhoneMoreScreen
    let loader: any PhonePresentationLoading
    var completer: (any PhoneTodayTaskCompleting)?
    /// E15 only: the calibration suggestion of the batch (E54).
    var calibration: PhoneCalibrationSource?

    @State private var calibrationModel: CalibrationSuggestionModel?
    @State private var phase: Phase = .loading
    @State private var attempt = 0

    enum Phase: Equatable {
        case loading
        case ready(PhoneCompactPresentation)
        case failed
    }

    var body: some View {
        content
            .navigationTitle(PhoneMoreText.title(screen))
            .task(id: attempt) { await load() }
            .refreshable { await load() }
    }

    @ViewBuilder
    private var content: some View {
        switch phase {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("phone.\(screen.rawValue).loading")
        case .failed:
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .error,
                    title: PhoneMoreText.text("error"),
                    actionTitle: PhoneMoreText.text("retry")
                ),
                action: { attempt += 1 }
            )
            .accessibilityIdentifier("phone.\(screen.rawValue).error")
        case .ready(let presentation):
            if presentation.sections.isEmpty {
                PhoneStateView(
                    content: PhoneStateContent(
                        kind: .empty,
                        title: PhoneMoreText.text("empty_\(screen.rawValue)"),
                        message: PhoneMoreText.text("empty_message")
                    ),
                    action: nil
                )
                .accessibilityIdentifier("phone.\(screen.rawValue).empty")
            } else {
                PhoneCompactScreen(
                    presentation: presentation,
                    onAction: { _ in },
                    onCompleteTodayTask: completeTask,
                    calibration: calibrationModel
                )
            }
        }
    }

    private var completeTask: ((PhoneCompactAction) async throws -> Void)? {
        guard let completer else { return nil }
        return { @MainActor action in
            try await completer.complete(action)
            attempt += 1
        }
    }

    private func load() async {
        if case .ready = phase {} else { phase = .loading }
        if calibrationModel == nil, let calibration {
            calibrationModel = CalibrationSuggestionModel(
                subject: .batch(calibration.batchID), service: calibration.service
            )
        }
        do {
            phase = .ready(try await loader.load())
            await calibrationModel?.load()
        } catch is CancellationError {
            return
        } catch {
            phase = .failed
        }
    }
}

/// E61 (`pane-bk`): the notification inbox with the live service. An action loads the list again.
struct PhoneLiveNotificationsDestination: View {
    let service: any PhoneNotificationsLoading

    @State private var items: [PhoneNotificationItem] = []
    @State private var historySelected = false
    @State private var coordinator = PhoneActionCoordinator()
    @State private var loadFailed = false

    var body: some View {
        PhoneNotificationsView(
            text: PhoneNotificationsText(
                title: PhoneMoreText.title(.e61),
                activeTab: PhoneMoreText.text("notifications_active"),
                historyTab: PhoneMoreText.text("notifications_history"),
                emptyMessage: PhoneMoreText.text(loadFailed ? "error" : "empty_e61"),
                errorTitle: PhoneMoreText.text("error")
            ),
            items: items,
            historySelected: $historySelected,
            coordinator: coordinator,
            errorText: { _ in PhoneMoreText.text("error") },
            perform: { @MainActor id, action in
                try await service.perform(notificationID: id, action: action)
                await load()
            }
        )
        .task(id: historySelected) { await load() }
        .refreshable { await load() }
    }

    private func load() async {
        do {
            items = try await service.items(history: historySelected)
            loadFailed = false
        } catch is CancellationError {
            return
        } catch {
            items = []
            loadFailed = true
        }
    }
}
