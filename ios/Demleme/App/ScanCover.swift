import SwiftUI
import UIKit

/// The state of the app shell that decides about a waiting scan request.
struct ScanGate: Hashable, Sendable {
    let isPending: Bool
    /// False while the shell shows the sign-in gate or a setup step, or does not know yet.
    let isShellReady: Bool
    let isModuleOff: Bool

    /// - Parameters:
    ///   - isShown: the scan screen of an earlier request is open.
    ///   - isCovered: another cover, sheet or dialog is open.
    func decide(isShown: Bool, isCovered: Bool) -> ScanDecision {
        guard isPending, isShellReady else { return .wait }
        if isShown || isModuleOff { return .drop }
        return isCovered ? .wait : .present
    }
}

enum ScanDecision: Sendable, Equatable {
    /// Keep the request.
    case wait
    /// Take the request and show the scan screen.
    case present
    /// Take the request: the screen is open already, or its module is off.
    case drop
}

/// Shows the scan screen over the present tab. The screens below keep their state.
struct ScanCover: ViewModifier {
    let gate: ScanGate
    @Binding var isShown: Bool
    /// True when another screen of the shell must be in front.
    let yields: Bool
    let store: ScanStore
    let batch: BatchScanStore
    let modules: ModulesStore
    @State private var scan: ScanStore?

    func body(content: Content) -> some View {
        content
            .fullScreenCover(isPresented: $isShown) { screen }
            // A new gate restarts the task, so it never reads an old state.
            .task(id: gate) { await takeRequest() }
            .onChange(of: yields) { _, yields in
                if yields { isShown = false }
            }
    }

    @ViewBuilder
    private var screen: some View {
        if let scan {
            NavigationStack {
                ScanView(store: scan, batch: batch, modules: modules, releasesCamera: false)
                    .navigationTitle(UiText.text("scan.title"))
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(UiText.text("scan.close")) { isShown = false }
                                .accessibilityIdentifier("scan.close")
                        }
                    }
            }
            .tint(DemlemeColor.tint)
            .modifier(PhoneAppearanceModifier())
        }
    }

    /// SwiftUI does not tell when a cover of another screen closes, so the task looks again.
    private func takeRequest() async {
        while gate.isPending, !Task.isCancelled {
            switch gate.decide(isShown: isShown, isCovered: Self.isCovered) {
            case .wait:
                try? await Task.sleep(for: .milliseconds(300))
            case .present:
                guard ScanLaunch.shared.take() else { return }
                scan = store.fresh()
                isShown = true
                return
            case .drop:
                _ = ScanLaunch.shared.take()
                return
            }
        }
    }

    /// True also while no window can show the cover, for example at the start of the app.
    private static var isCovered: Bool {
        let window = UIApplication.shared.connectedScenes
            .filter { $0.activationState == .foregroundActive }
            .compactMap { ($0 as? UIWindowScene)?.keyWindow }
            .first
        guard let root = window?.rootViewController else { return true }
        return root.presentedViewController != nil
    }
}
