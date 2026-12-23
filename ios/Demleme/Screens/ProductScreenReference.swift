import Foundation

enum ProductScreenKey: String, CaseIterable, Hashable, Sendable {
    case e42 = "E42"
    case e43 = "E43"
    case e44 = "E44"
    case e45 = "E45"
    case e46 = "E46"
    case e47 = "E47"
    case e48 = "E48"
    case e49 = "E49"
    case e50 = "E50"
    case e51 = "E51"
}

enum ProductScreenMode: String, Hashable, Sendable {
    case home
    case business
    case businessTwo
}

enum ProductScreenBlocker: Equatable, Sendable {
    case missingAuthorizedAPI
    case activeSecurityOwner
    case activePullRequest(Int)
}

enum ProductScreenAvailability: Equatable, Sendable {
    case ready
    case blocked(ProductScreenBlocker)
}

struct ProductScreenReference: Equatable, Identifiable, Sendable {
    let key: ProductScreenKey
    let conceptPanel: String
    let mode: ProductScreenMode
    let apiDependency: String
    let availability: ProductScreenAvailability
    let supportsCompactAdapter: Bool

    var id: ProductScreenKey { key }

    static let all: [ProductScreenReference] = [
        .init(
            key: .e42,
            conceptPanel: "pane-au",
            mode: .business,
            apiDependency: "No authorized audit-log read endpoint",
            availability: .blocked(.missingAuthorizedAPI),
            supportsCompactAdapter: false
        ),
        .init(
            key: .e43,
            conceptPanel: "pane-dvx",
            mode: .business,
            apiDependency: "GET /v1/workspaces/{workspace_id}/batches/{id}/deviations",
            availability: .blocked(.missingAuthorizedAPI),
            supportsCompactAdapter: false
        ),
        .init(
            key: .e44,
            conceptPanel: "pane-lb",
            mode: .businessTwo,
            apiDependency: "POST /v1/workspaces/{workspace_id}/labels; no authorized label-info read endpoint",
            availability: .blocked(.missingAuthorizedAPI),
            supportsCompactAdapter: false
        ),
        .init(
            key: .e45,
            conceptPanel: "pane-tt",
            mode: .business,
            apiDependency: "No authorized tank-round output endpoint",
            availability: .blocked(.missingAuthorizedAPI),
            supportsCompactAdapter: false
        ),
        .init(
            key: .e46,
            conceptPanel: "pane-pb",
            mode: .home,
            apiDependency: "POST /v1/workspaces/{workspace_id}/batches",
            availability: .ready,
            supportsCompactAdapter: true
        ),
        .init(
            key: .e47,
            conceptPanel: "pane-sc",
            mode: .home,
            apiDependency: "POST /v1/workspaces/{workspace_id}/recipe-versions/{id}/scale",
            availability: .ready,
            supportsCompactAdapter: false
        ),
        .init(
            key: .e48,
            conceptPanel: "pane-ac",
            mode: .home,
            apiDependency: "/v1/me/deletion and account identity endpoints",
            availability: .blocked(.activeSecurityOwner),
            supportsCompactAdapter: true
        ),
        .init(
            key: .e49,
            conceptPanel: "pane-tk",
            mode: .business,
            apiDependency: "GET /v1/workspaces/{workspace_id}/vessels/{id}",
            availability: .blocked(.activePullRequest(776)),
            supportsCompactAdapter: true
        ),
        .init(
            key: .e50,
            conceptPanel: "pane-lt",
            mode: .business,
            apiDependency: "No authorized full lot-traceability report endpoint",
            availability: .blocked(.missingAuthorizedAPI),
            supportsCompactAdapter: true
        ),
        .init(
            key: .e51,
            conceptPanel: "pane-hw",
            mode: .home,
            apiDependency: "POST /v1/workspaces/{workspace_id}/recipe-versions/{id}/calculate",
            availability: .ready,
            supportsCompactAdapter: true
        ),
    ]

    static func reference(for key: ProductScreenKey) -> ProductScreenReference {
        all.first { $0.key == key }!
    }
}

enum ProductScreenRoute: Equatable, Sendable {
    case batchStart
    case recipeScale
    case calculationResult
    case blocked(ProductScreenBlocker)
}

extension ProductScreenReference {
    var route: ProductScreenRoute {
        switch key {
        case .e46: .batchStart
        case .e47: .recipeScale
        case .e51: .calculationResult
        default:
            if case let .blocked(blocker) = availability {
                .blocked(blocker)
            } else {
                .blocked(.missingAuthorizedAPI)
            }
        }
    }
}
