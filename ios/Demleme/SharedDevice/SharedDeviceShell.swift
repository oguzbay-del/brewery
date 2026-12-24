import SwiftUI
import UIKit
import UIKit.UIGestureRecognizerSubclass

/// Tells the shared device mode about touches, typing and the return to the front, for the idle
/// lock. It does nothing while the mode is off.
struct SharedDeviceWatch: ViewModifier {
    let mode: SharedDeviceMode?

    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content
            .background {
                if let mode, mode.isOn {
                    TouchProbe { mode.userWasActive() }
                        .accessibilityHidden(true)
                }
            }
            // The keyboard has its own window, so its touches do not come to the probe.
            .onReceive(NotificationCenter.default.publisher(for: UITextField.textDidChangeNotification)) { _ in
                mode?.userWasActive()
            }
            .onReceive(NotificationCenter.default.publisher(for: UITextView.textDidChangeNotification)) { _ in
                mode?.userWasActive()
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { mode?.appBecameActive() }
            }
    }
}

/// The name of the present user and "Switch user", below each screen of a shared device: every
/// record goes to this user.
struct SharedDeviceBar: ViewModifier {
    let mode: SharedDeviceMode?

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, spacing: 0) {
            if let mode, let member = mode.activeMember {
                HStack(spacing: DemlemeMetric.space3) {
                    Label(
                        UiText.text("shared_device.in_use_by", ["name": member.displayName]),
                        systemImage: "person.crop.circle"
                    )
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label)
                    Spacer(minLength: DemlemeMetric.space2)
                    Button(UiText.text("shared_device.switch_user")) { mode.lock() }
                        .buttonStyle(.gristoraSecondary)
                        .accessibilityIdentifier("shell.shared_device.switch")
                }
                .padding(.horizontal, DemlemeMetric.space4)
                .padding(.vertical, DemlemeMetric.space2)
                .background(DemlemeColor.card)
            }
        }
    }
}

/// Adds a recognizer to the window that sees each touch and never takes it. The window gets
/// also the touches of sheets and full-screen covers.
private struct TouchProbe: UIViewRepresentable {
    let onTouch: @MainActor () -> Void

    func makeUIView(context _: Context) -> TouchProbeView {
        let view = TouchProbeView()
        view.isUserInteractionEnabled = false
        view.watcher.onTouch = onTouch
        return view
    }

    func updateUIView(_ view: TouchProbeView, context _: Context) {
        view.watcher.onTouch = onTouch
    }

    static func dismantleUIView(_ view: TouchProbeView, coordinator _: ()) {
        view.watcher.view?.removeGestureRecognizer(view.watcher)
    }
}

private final class TouchProbeView: UIView {
    let watcher: TouchWatcher = {
        let watcher = TouchWatcher(target: nil, action: nil)
        watcher.cancelsTouchesInView = false
        watcher.delaysTouchesEnded = false
        return watcher
    }()

    override func didMoveToWindow() {
        super.didMoveToWindow()
        // A full-screen cover takes this view out of its window. The recognizer stays there.
        guard let window, watcher.view !== window else { return }
        watcher.view?.removeGestureRecognizer(watcher)
        window.addGestureRecognizer(watcher)
    }
}

private final class TouchWatcher: UIGestureRecognizer {
    var onTouch: (@MainActor () -> Void)?

    override func touchesBegan(_: Set<UITouch>, with _: UIEvent) {
        onTouch?()
        state = .failed
    }
}
