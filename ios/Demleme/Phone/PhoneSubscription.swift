import SwiftUI

/// The subscription details of a workspace, as `subscription_get` returns them.
///
/// The server decides the access level. The device only shows the values.
struct PhoneSubscriptionSummary: Equatable, Sendable {
    /// `full` or `read_only`.
    var access: String
    /// `trial`, `subscription`, `promo`, `manual` or `none`.
    var accessSource: String
    /// `home` or `business`; `nil` when the server sends no plan.
    var planKey: String?
    /// End of the trial.
    var trialEndsAt: Date
    /// End of the entitlement that gives access now; `nil` for the trial.
    var validUntil: Date?
    /// The subscriptions, oldest first.
    var subscriptions: [PhoneSubscriptionEntry]
}

/// One entry of the subscription list.
struct PhoneSubscriptionEntry: Equatable, Sendable {
    /// `app_store` or `web`.
    var source: String
    /// Product key of the purchase.
    var productKey: String
    /// `trial`, `active`, `grace`, `expired` or `cancelled`.
    var status: String
    /// End of the paid period.
    var periodEndsAt: Date?
}

/// State of the subscription section.
enum PhoneSubscriptionState: Equatable {
    case loading
    case loaded(PhoneSubscriptionSummary)
    case failed
}

/// Reads the subscription details. The app shell passes a live loader.
typealias PhoneSubscriptionLoad = @Sendable () async throws -> PhoneSubscriptionSummary

enum PhoneSubscriptionError: Error, Equatable {
    /// The screen was opened without a loader.
    case notConfigured
    /// The server answered with a status code that the contract does not declare.
    case unexpectedStatus(Int)
}

/// User text of the subscription section, from the text catalog.
///
/// An unknown server value is shown as the server sent it, so no fact is lost.
enum PhoneSubscriptionText {
    /// Text of an access level (`full` or `read_only`).
    static func access(_ value: String) -> String {
        switch value {
        case "full":
            return UiText.text("subscription.access_full")
        case "read_only":
            return UiText.text("subscription.access_read_only")
        default:
            return value
        }
    }

    /// Text of an access source (`trial`, `subscription`, `promo`, `manual` or `none`).
    static func accessSource(_ value: String) -> String {
        switch value {
        case "trial":
            return UiText.text("subscription.source_trial")
        case "subscription":
            return UiText.text("subscription.source_subscription")
        case "promo":
            return UiText.text("subscription.source_promo")
        case "manual":
            return UiText.text("subscription.source_manual")
        case "none":
            return UiText.text("subscription.source_none")
        default:
            return value
        }
    }

    /// Text of a plan key (`home` or `business`).
    static func plan(_ value: String?) -> String {
        switch value {
        case .some("home"):
            return UiText.text("subscription.plan_home")
        case .some("business"):
            return UiText.text("subscription.plan_business")
        case .some(let other):
            return other
        case .none:
            return UiText.text("subscription.plan_none")
        }
    }

    /// Text of a subscription status.
    static func status(_ value: String) -> String {
        switch value {
        case "trial":
            return UiText.text("subscription.status_trial")
        case "active":
            return UiText.text("subscription.status_active")
        case "grace":
            return UiText.text("subscription.status_grace")
        case "expired":
            return UiText.text("subscription.status_expired")
        case "cancelled":
            return UiText.text("subscription.status_cancelled")
        default:
            return value
        }
    }

    /// Text of a subscription source (`app_store` or `web`).
    static func store(_ value: String) -> String {
        switch value {
        case "app_store":
            return UiText.text("subscription.store_app_store")
        case "web":
            return UiText.text("subscription.store_web")
        default:
            return value
        }
    }

    /// Date for people, in the locale of the device.
    static func date(_ value: Date) -> String {
        value.formatted(date: .abbreviated, time: .omitted)
    }
}

/// Read-only subscription section of the phone settings screen.
///
/// There is no purchase control. The purchase flow is a later task and needs
/// owner approval (billing). The section shows the values of the server only.
struct PhoneSubscriptionSection: View {
    /// Identifiers of the elements in this section. A test reads this list.
    static let identifiers: [String] = [
        "phone.settings.subscription.loading",
        "phone.settings.subscription.error",
        "phone.settings.subscription.reload",
        "phone.settings.subscription.access",
        "phone.settings.subscription.source",
        "phone.settings.subscription.plan",
        "phone.settings.subscription.trial_end",
        "phone.settings.subscription.valid_until",
        "phone.settings.subscription.empty",
    ]

    /// Identifiers of the controls that a person can tap. A test reads this list.
    static let controlIdentifiers: [String] = ["phone.settings.subscription.reload"]

    let state: PhoneSubscriptionState
    let reload: () -> Void

    var body: some View {
        switch state {
        case .loading:
            HStack(spacing: DemlemeMetric.space2) {
                ProgressView()
                Text(UiText.text("subscription.loading"))
            }
            .accessibilityIdentifier("phone.settings.subscription.loading")
        case .failed:
            Label(UiText.text("subscription.error"), systemImage: "exclamationmark.triangle")
                .accessibilityIdentifier("phone.settings.subscription.error")
            Button(UiText.text("subscription.reload"), action: reload)
                .accessibilityIdentifier("phone.settings.subscription.reload")
        case .loaded(let summary):
            details(summary)
        }
    }

    @ViewBuilder
    private func details(_ summary: PhoneSubscriptionSummary) -> some View {
        LabeledContent(
            UiText.text("subscription.access"),
            value: PhoneSubscriptionText.access(summary.access)
        )
        .accessibilityIdentifier("phone.settings.subscription.access")
        LabeledContent(
            UiText.text("subscription.source"),
            value: PhoneSubscriptionText.accessSource(summary.accessSource)
        )
        .accessibilityIdentifier("phone.settings.subscription.source")
        LabeledContent(
            UiText.text("subscription.plan"),
            value: PhoneSubscriptionText.plan(summary.planKey)
        )
        .accessibilityIdentifier("phone.settings.subscription.plan")
        LabeledContent(
            UiText.text("subscription.trial_end"),
            value: PhoneSubscriptionText.date(summary.trialEndsAt)
        )
        .accessibilityIdentifier("phone.settings.subscription.trial_end")
        if let validUntil = summary.validUntil {
            LabeledContent(
                UiText.text("subscription.valid_until"),
                value: PhoneSubscriptionText.date(validUntil)
            )
            .accessibilityIdentifier("phone.settings.subscription.valid_until")
        }
        if summary.subscriptions.isEmpty {
            Text(UiText.text("subscription.list_empty"))
                .accessibilityIdentifier("phone.settings.subscription.empty")
        } else {
            ForEach(Array(summary.subscriptions.enumerated()), id: \.offset) { _, entry in
                entryRow(entry)
            }
        }
    }

    @ViewBuilder
    private func entryRow(_ entry: PhoneSubscriptionEntry) -> some View {
        LabeledContent(UiText.text("subscription.entry_product"), value: entry.productKey)
        LabeledContent(
            UiText.text("subscription.entry_source"),
            value: PhoneSubscriptionText.store(entry.source)
        )
        LabeledContent(
            UiText.text("subscription.entry_status"),
            value: PhoneSubscriptionText.status(entry.status)
        )
        if let periodEndsAt = entry.periodEndsAt {
            LabeledContent(
                UiText.text("subscription.entry_period_end"),
                value: PhoneSubscriptionText.date(periodEndsAt)
            )
        }
    }
}

/// Loaders for the subscription section.
enum PhoneSubscriptionLoader {
    /// A loader that reports that the app shell did not configure one.
    static let unconfigured: PhoneSubscriptionLoad = {
        throw PhoneSubscriptionError.notConfigured
    }

    /// Reads `subscription_get` for one workspace.
    ///
    /// The server decides the access level. This function only copies the values.
    static func server(workspaceID: String, client: Client) -> PhoneSubscriptionLoad {
        {
            let output = try await client.subscriptionGet(path: .init(ws: workspaceID))
            switch output {
            case .ok(let response):
                let state = try response.body.json
                return PhoneSubscriptionSummary(state)
            case .undocumented(let statusCode, _):
                throw PhoneSubscriptionError.unexpectedStatus(statusCode)
            }
        }
    }
}

extension PhoneSubscriptionSummary {
    /// Copies the values of the server. The device does not decide the entitlement.
    init(_ state: Components.Schemas.SubscriptionState) {
        self.init(
            access: state.access.rawValue,
            accessSource: state.accessSource.rawValue,
            planKey: state.planKey,
            trialEndsAt: state.trialEndsAt,
            validUntil: state.validUntil,
            subscriptions: state.subscriptions.map { (entry: Components.Schemas.SubscriptionView) in
                PhoneSubscriptionEntry(
                    source: entry.source,
                    productKey: entry.productKey,
                    status: entry.status,
                    periodEndsAt: entry.periodEndsAt
                )
            }
        )
    }
}
