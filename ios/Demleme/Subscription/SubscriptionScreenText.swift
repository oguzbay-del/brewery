import Foundation

/// User text of the purchase part of the subscription screen, from the text catalog.
enum SubscriptionScreenText {
    static func offer(_ offer: SubscriptionOffer) -> String? {
        switch offer {
        case .business: UiText.text("subscription.business_web")
        case .webSource: UiText.text("subscription.web_source")
        case .appStore: UiText.text("subscription.app_store_notice")
        case .noPermission: UiText.text("subscription.no_permission")
        case .unavailable: UiText.text("subscription.not_available")
        case .productsFailed: UiText.text("subscription.products_failed")
        case .hidden, .waiting, .loadingProducts, .purchase: nil
        }
    }

    static func notice(_ notice: SubscriptionNotice) -> String {
        switch notice {
        case .processing: UiText.text("subscription.processing")
        case .pending: UiText.text("subscription.ask_to_buy")
        case .nothingToRestore: UiText.text("subscription.nothing_to_restore")
        case .otherWorkspace: UiText.text("subscription.restored_elsewhere")
        }
    }

    static func failure(_ failure: SubscriptionFailure) -> String {
        switch failure {
        case .otherSourceActive: UiText.text("subscription.failure_other_source")
        case .workspaceMismatch: UiText.text("subscription.failure_mismatch")
        case .billingUnavailable: UiText.text("subscription.billing_unavailable")
        case .network: UiText.text("subscription.failure_network")
        case .forbidden: UiText.text("subscription.failure_forbidden")
        case .signedOut: UiText.text("subscription.failure_signed_out")
        case .refused: UiText.text("subscription.failure_refused")
        case .paidElsewhere: UiText.text("subscription.failure_paid_elsewhere")
        default: purchaseFailure(failure)
        }
    }

    /// The failures that the device finds, and the workspace of the Apple ID.
    private static func purchaseFailure(_ failure: SubscriptionFailure) -> String {
        switch failure {
        case .otherWorkspace: UiText.text("subscription.failure_other_workspace")
        case .unlinked: UiText.text("subscription.failure_unlinked")
        case .unconfirmed: UiText.text("subscription.failure_unconfirmed")
        case .stateChanged: UiText.text("subscription.failure_state_changed")
        case .unverified: UiText.text("subscription.failure_unverified")
        default: UiText.text("subscription.failure_store")
        }
    }

    /// The renewal period of a product.
    static func period(_ period: StorePeriod) -> String {
        let one = period.count == 1
        let count = ["count": String(period.count)]
        switch period.unit {
        case .day:
            return one ? UiText.text("subscription.renews_daily") : UiText.text("subscription.renews_days", count)
        case .week:
            return one ? UiText.text("subscription.renews_weekly") : UiText.text("subscription.renews_weeks", count)
        case .month:
            return one ? UiText.text("subscription.renews_monthly") : UiText.text("subscription.renews_months", count)
        case .year:
            return one ? UiText.text("subscription.renews_yearly") : UiText.text("subscription.renews_years", count)
        }
    }
}
