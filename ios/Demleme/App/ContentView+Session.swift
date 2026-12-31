import SwiftUI
import UIKit

/// Links that open the app, the sign-in, and the change of the signed-in user.
extension ContentView {
    var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    /// True when the app has no session: the server answered 401, or the user signed out
    /// (plan › Kimlik ve giriş). Fixtures and previews never show the sign-in screen.
    var needsSignIn: Bool {
        live != nil && (session.isSignedOut || store.phase == .signInRequired)
    }

    /// Shared device mode of this iPad, while it is on (E40).
    var sharedDevice: SharedDeviceMode? {
        guard let mode = live?.sharedDevice, mode.isOn else { return nil }
        return mode
    }

    /// An unknown URL does nothing.
    func openURL(_ url: URL) {
        guard let link = DeepLink(url: url) else {
            openWebLink(url)
            return
        }
        // A locked shared device shows no data of a brew day.
        if sharedDevice != nil, needsSignIn { return }
        if !BrewDayPresence.isOpen(link) { deepLink = link }
    }

    /// A universal link of a server mail: an invitation (E64) or an e-mail sign-in (E62).
    ///
    /// On a shared device a member opens a session only with a PIN (ADR-0009 rule 7), so these
    /// links do nothing there.
    func openWebLink(_ url: URL) {
        guard sharedDevice == nil else { return }
        if let link = InvitationLink(url: url, domain: SignInLink.domain()) {
            invitation = link
        } else {
            openSignInLink(url)
        }
    }

    /// The sign-in store, made on first use. It needs the live API. Call it from an event
    /// handler or a task, not from `body`.
    @discardableResult
    func ensureSignInStore() -> AccountAccessStore? {
        if let signInStore { return signInStore }
        let made = makeSignInStore()
        signInStore = made
        return made
    }

    private func makeSignInStore() -> AccountAccessStore? {
        live.map { AccountAccessStore(service: LiveAccountAccessService(api: $0.api)) }
    }

    /// Sends the token of an e-mail sign-in link to the server. With a session the store
    /// keeps the token and `SignInLinkConfirmation` asks first. Other URLs are ignored.
    private func openSignInLink(_ url: URL) {
        guard let token = SignInLink.emailToken(from: url, domain: SignInLink.domain()),
              let signInStore = ensureSignInStore()
        else { return }
        Task {
            let ok = await signInStore.receiveLink(token: token, deviceName: UIDevice.current.name)
            linkVerified(ok)
        }
    }

    /// The user confirmed the link while a session exists.
    func confirmSignInLink(_ token: String) {
        guard sharedDevice == nil, let signInStore else { return }
        Task {
            let ok = await signInStore.confirmLink(token: token, deviceName: UIDevice.current.name)
            linkVerified(ok)
        }
    }

    /// The user added the address of the waiting link to the account.
    func addSignInEmail(_ token: String) {
        guard let signInStore else { return }
        Task { _ = await signInStore.addPendingEmail(token: token, ceremonies: SystemSignInCeremonies()) }
    }

    /// The sign-in screen reports its own sign-in. Without that screen the shell does it here.
    private func linkVerified(_ verified: Bool) {
        if verified, !needsSignIn { signedIn() }
    }

    /// The server gave a new session: forget the previous user, then read the new state.
    func signedIn() {
        Task {
            await live?.workspace.reset()
            forgetUser()
            session.sessionStarted()
            await reload()
            // A purchase that could not be sent without a session goes now.
            await live?.subscriptionSync.sessionStarted()
        }
    }

    /// The session ended. The sign-in screen is open now; the data of the user goes away.
    func sessionEnded() {
        DeviceSignedInUser().save(nil)
        forgetUser()
        store.signedOut()
        if sharedDevice != nil {
            // A link that waits must not open for the next member.
            invitation = nil
            signInStore?.discardPendingLink()
        }
        // A link can start a sign-in while the old session ends. Its store stays then.
        if let signInStore, !signInStore.isVerifyingLink, signInStore.pendingLinkToken == nil {
            self.signInStore = makeSignInStore()
        }
        Task { await live?.workspace.reset() }
    }

    /// Reads the modules and the role again for the same user.
    func reload() async {
        await store.load()
        // The session of a shared device opens only the workspace of the device. Without it, for
        // example after a change to Home, the user screen tells the reason.
        if let sharedDevice, store.phase == .noWorkspace || store.phase == .notMember {
            sharedDevice.lock()
            return
        }
        await loadFieldView()
    }

    private func forgetUser() {
        scanStore.signedOut()
        batchStore.signedOut()
        brewReturn.clear()
        RetryKeys.shared.clear()
        KeychainEmailLinkRequestStore.shared.clear()
        // The alarms and the Live Activity of a brew day belong to the old user. The waiting
        // writes stay on the device for the next sign-in of that user.
        // On a shared device the alarms are for the shift: a lock in the boil must not stop them.
        if sharedDevice == nil {
            Task { await BrewDaySessionEnd().run() }
        }
        fieldView = false
        businessMode = false
        showsEquipmentStep = false
        deepLink = nil
    }

    /// Reads the mode and the role landing screen. A failed read keeps the full tab set.
    private func loadFieldView() async {
        guard let live else { return }
        let generation = session.generation
        let context = try? await live.workspace.context()
        guard generation == session.generation else { return }
        businessMode = context?.mode == "business"
        fieldView = !isPad && (context?.opensFieldView ?? false)
    }
}
