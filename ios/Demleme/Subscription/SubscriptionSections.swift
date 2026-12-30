import StoreKit
import SwiftUI

/// The subscription sections of a `Form`: the state of the server, then purchase, restore and
/// manage. The iPhone settings and the iPad E35 screen use it. The container adds
/// `SubscriptionLifecycle`.
struct SubscriptionSections: View {
    let store: SubscriptionStore
    @State private var showsManage = false

    init(store: SubscriptionStore) {
        self.store = store
    }

    var body: some View {
        Section(UiText.text("subscription.title")) {
            PhoneSubscriptionSection(state: store.state) {
                Task { await store.load() }
            }
        }
        if store.offer != .hidden || store.failure != nil || store.notice != nil {
            Section {
                messages
                offerRows
                controls
            }
        }
        LegalLinksSection()
    }

    @ViewBuilder
    private var messages: some View {
        if let notice = store.notice {
            Text(SubscriptionScreenText.notice(notice))
                .accessibilityIdentifier("subscription.notice")
        }
        if let failure = store.failure {
            Label(SubscriptionScreenText.failure(failure), systemImage: "exclamationmark.triangle")
                .accessibilityIdentifier("subscription.failure")
        }
        if store.hasUndelivered, store.failure?.promisesResend != false {
            Text(UiText.text("subscription.undelivered"))
                .accessibilityIdentifier("subscription.undelivered")
        }
    }

    @ViewBuilder
    private var offerRows: some View {
        if let note = SubscriptionScreenText.offer(store.offer) {
            Text(note)
                .accessibilityIdentifier("subscription.offer_note")
        }
        if store.offer == .loadingProducts || store.isBusy {
            ProgressView(UiText.text("daily.loading"))
                .accessibilityLabel(UiText.text("subscription.pending"))
        }
        if store.offer == .purchase {
            ForEach(store.products) { product in
                productButton(product)
            }
            Text(UiText.text("subscription.renewal_note"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func productButton(_ product: StoreProduct) -> some View {
        let period = product.period.map(SubscriptionScreenText.period)
        return Button {
            Task { await store.purchase(product) }
        } label: {
            VStack(alignment: .leading) {
                Text(product.displayName)
                Text(product.displayPrice).font(.headline)
                if let period {
                    Text(period).font(.footnote)
                }
            }
            .frame(maxWidth: .infinity, minHeight: DemlemeMetric.tapMin, alignment: .leading)
        }
        .disabled(store.isBusy)
        .accessibilityLabel(
            [product.displayName, product.displayPrice, period].compactMap { $0 }.joined(separator: ", ")
        )
        .accessibilityIdentifier("subscription.purchase.\(product.id)")
    }

    @ViewBuilder
    private var controls: some View {
        if store.offer == .appStore {
            actionButton(UiText.text("subscription.portal"), id: "subscription.manage") {
                showsManage = true
            }
            .manageSubscriptionsSheet(isPresented: $showsManage)
            .onChange(of: showsManage) { _, isShown in
                if !isShown { Task { await store.reload() } }
            }
        }
        if store.showsRefresh {
            actionButton(UiText.text("subscription.refresh"), id: "subscription.refresh") {
                Task { await store.refresh() }
            }
        }
        if store.showsRestore {
            actionButton(UiText.text("subscription.restore"), id: "subscription.restore") {
                Task { await store.restore() }
            }
        }
        if store.showsRetry || store.offer == .productsFailed {
            actionButton(UiText.text("subscription.retry"), id: "subscription.retry") {
                Task { await store.retry() }
            }
        }
    }

    private func actionButton(_ title: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .frame(maxWidth: .infinity, minHeight: DemlemeMetric.tapMin, alignment: .leading)
        }
        .disabled(store.isBusy)
        .accessibilityIdentifier(id)
    }
}

/// Loads the store when the screen opens and when the app returns to the foreground, and shows
/// the transactions that arrive while the screen is open.
struct SubscriptionLifecycle: ViewModifier {
    private let store: SubscriptionStore
    @Environment(\.scenePhase) private var scenePhase

    init(store: SubscriptionStore) {
        self.store = store
    }

    func body(content: Content) -> some View {
        content
            .task { await store.load() }
            .task { await store.observeUpdates() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { Task { await store.reload() } }
            }
    }
}
