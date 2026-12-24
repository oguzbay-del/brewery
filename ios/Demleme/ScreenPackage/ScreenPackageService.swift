import Foundation
// swiftlint:disable file_length

struct ScreenPackageRequest: Equatable, Sendable {
    var query: String?
    var from: String
    var to: String
    var sharedDeviceID: String?
    var sharedDeviceKey: String?

    init(
        query: String? = nil,
        from: String = "",
        to: String = "",
        sharedDeviceID: String? = nil,
        sharedDeviceKey: String? = nil
    ) {
        self.query = query
        self.from = from
        self.to = to
        self.sharedDeviceID = sharedDeviceID
        self.sharedDeviceKey = sharedDeviceKey
    }
}

protocol ScreenPackageService: Sendable {
    func load(key: ScreenPackageKey, request: ScreenPackageRequest) async throws -> ScreenPackageSnapshot
    func perform(
        key: ScreenPackageKey,
        action: String,
        values: [String: String],
        request: ScreenPackageRequest
    ) async throws
}

enum ScreenPackageServiceError: Error, Equatable, Sendable {
    case missingCalendarRange
    case missingSharedDevice
    case noWorkspace
    case invalidField(String)
    case unreadableResponse
    case unsupportedAction
    case unsupportedScreen
}

struct LiveScreenPackageService: ScreenPackageService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.retryKeys = retryKeys
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func load(key: ScreenPackageKey, request: ScreenPackageRequest) async throws -> ScreenPackageSnapshot {
        switch key {
        case .e31: return try await loadReceiving()
        case .e32: return try await loadCalendar(request)
        case .e33: return try await loadFermentedRecipes()
        case .e34: throw ScreenPackageServiceError.unsupportedScreen
        case .e35: return try await loadSubscription()
        case .e36: return try await loadSearch(request)
        case .e38: return try await loadStyleGuides()
        case .e39: return try await loadVessels()
        case .e40: return try await loadSharedDevice(request)
        case .e41: return try await loadInvitations()
        }
    }
}

extension LiveScreenPackageService {
    private func loadReceiving() async throws -> ScreenPackageSnapshot {
        let workspaceID = try await requiredWorkspaceID()
        let lots: ScreenPackagePage<StockLotDTO> = try await capture {
            try await api.client.stock_lot_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        let movements: ScreenPackagePage<StockMovementDTO> = try await capture {
            try await api.client.stock_movement_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        let lotRows = receivingRows(lots.items)
        let movementRows = receivingMovementRows(movements.items)
        return ScreenPackageSnapshot(
            metrics: [
                .init(id: "lots", title: "Lots", value: "\(lots.items.count)", unit: "", footnote: nil),
                .init(
                    id: "negative",
                    title: "Negative lots",
                    value: "\(lots.items.filter { $0.quantity < 0 }.count)",
                    unit: "",
                    footnote: nil
                ),
            ],
            sections: [
                .init(id: "lots", title: "Stock", rows: lotRows),
                .init(id: "movements", title: "Movements", rows: movementRows),
            ],
            inspectorFields: [
                .init(
                    id: "ingredient_id",
                    label: "Ingredient ID",
                    value: "",
                    placeholder: "UUID",
                    requiresWritePermission: true
                ),
                .init(
                    id: "quantity",
                    label: "Quantity",
                    value: "",
                    placeholder: "0.00",
                    requiresWritePermission: true
                ),
            ],
            actions: [
                .init(id: "receive-stock", title: "Receive stock", tone: .ok, requiresWritePermission: true),
            ],
            notice: nil
        )
    }

    private func receivingRows(_ lots: [StockLotDTO]) -> [ScreenPackageRow] {
        lots.map {
            ScreenPackageRow(
                id: $0.id,
                title: $0.ingredientName,
                detail: "\($0.lotCode) · \($0.ingredientKind)",
                value: "\(Self.number($0.quantity)) \($0.unit)",
                tone: $0.quantity < 0 ? .warning : .neutral
            )
        }
    }

    private func receivingMovementRows(_ movements: [StockMovementDTO]) -> [ScreenPackageRow] {
        movements.map {
            ScreenPackageRow(
                id: $0.id,
                title: $0.kind,
                detail: $0.occurredAt,
                value: Self.number($0.quantity),
                tone: $0.kind == "receipt" ? .ok : .info
            )
        }
    }

    private func loadCalendar(_ request: ScreenPackageRequest) async throws -> ScreenPackageSnapshot {
        guard !request.from.isEmpty, !request.to.isEmpty else {
            throw ScreenPackageServiceError.missingCalendarRange
        }
        let workspaceID = try await requiredWorkspaceID()
        let page: CalendarPageDTO = try await capture {
            try await api.client.calendar_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(from: request.from, to: request.to)
                )
            )
        }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "calendar",
                    title: "Schedule",
                    rows: page.items.map {
                        ScreenPackageRow(
                            id: $0.batchId,
                            title: $0.name,
                            detail: "\($0.code) · \($0.plannedDate)",
                            value: $0.stage,
                            tone: .info
                        )
                    }
                ),
            ],
            inspectorFields: [
                .init(
                    id: "recipe_version_id",
                    label: "Recipe version ID",
                    value: "",
                    placeholder: "UUID",
                    requiresWritePermission: true
                ),
                .init(
                    id: "ready_date",
                    label: "Ready date",
                    value: "",
                    placeholder: "YYYY-MM-DD",
                    requiresWritePermission: true
                ),
            ],
            actions: [
                .init(id: "plan-calendar", title: "Plan", tone: .ok, requiresWritePermission: true),
            ],
            notice: nil
        )
    }

    private func loadFermentedRecipes() async throws -> ScreenPackageSnapshot {
        let workspaceID = try await requiredWorkspaceID()
        let page: ScreenPackagePage<RecipeDTO> = try await capture {
            try await api.client.recipe_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        let recipes = page.items.filter { $0.kind == "mead" || $0.kind == "cider" || $0.kind == "seltzer" }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "fermented-recipes",
                    title: "Recipes",
                    rows: recipes.map {
                        ScreenPackageRow(
                            id: $0.id,
                            title: $0.name,
                            detail: $0.kind,
                            value: $0.isFavorite ? "Favorite" : nil,
                            tone: $0.isLocked ? .neutral : .info
                        )
                    }
                ),
            ],
            inspectorFields: [
                .init(
                    id: "name",
                    label: "Recipe name",
                    value: "",
                    placeholder: "Name",
                    requiresWritePermission: true
                ),
            ],
            actions: [
                .init(id: "create-recipe", title: "Create recipe", tone: .ok, requiresWritePermission: true),
            ],
            notice: nil
        )
    }
}

extension LiveScreenPackageService {
    private func loadSubscription() async throws -> ScreenPackageSnapshot {
        let workspaceID = try await requiredWorkspaceID()
        let billing: BillingDTO = try await capture {
            try await api.client.billing_get(.init(path: .init(workspace_id: workspaceID)))
        }
        let subscription: SubscriptionDTO = try await capture {
            try await api.client.subscription_get(.init(path: .init(ws: workspaceID)))
        }
        return ScreenPackageSnapshot(
            metrics: [
                .init(
                    id: "access",
                    title: "Access",
                    value: subscription.access,
                    unit: "",
                    footnote: billing.activeSource
                ),
                .init(
                    id: "seats",
                    title: "Seats",
                    value: subscription.seats.map(String.init) ?? "—",
                    unit: "",
                    footnote: subscription.planKey
                ),
            ],
            sections: [
                .init(
                    id: "subscriptions",
                    title: "Subscriptions",
                    rows: subscription.subscriptions.map {
                        ScreenPackageRow(
                            id: $0.source + $0.productKey,
                            title: $0.productKey,
                            detail: $0.source,
                            value: $0.status,
                            tone: $0.status == "active" ? .ok : .neutral
                        )
                    }
                ),
            ],
            inspectorFields: [],
            actions: [],
            notice: billing.webBillingAvailable ? nil : .init(
                title: "Web billing unavailable",
                detail: "The server does not have web checkout configured."
            )
        )
    }

    private func loadSearch(_ request: ScreenPackageRequest) async throws -> ScreenPackageSnapshot {
        let query = request.query?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let workspaceID = try await requiredWorkspaceID()
        let results: SearchResultsDTO = try await capture {
            try await api.client.search(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(q: query)
                )
            )
        }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "search-results",
                    title: "Results",
                    rows: results.items.map {
                        ScreenPackageRow(
                            id: $0.id,
                            title: $0.title,
                            detail: $0.subtitle,
                            value: $0.type,
                            tone: .neutral
                        )
                    }
                ),
            ],
            inspectorFields: [],
            actions: [],
            notice: nil
        )
    }

    private func loadStyleGuides() async throws -> ScreenPackageSnapshot {
        let workspaceID = try await requiredWorkspaceID()
        let guides: ScreenPackagePage<StyleGuideDTO> = try await capture {
            try await api.client.style_guide_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        let mappings: ScreenPackagePage<StyleMappingDTO> = try await capture {
            try await api.client.style_mapping_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        var rows = guides.items.map {
            ScreenPackageRow(
                id: $0.id,
                title: $0.name,
                detail: $0.source,
                value: $0.year.map(String.init),
                tone: .info
            )
        }
        rows.append(
            contentsOf: mappings.items.map {
                ScreenPackageRow(
                    id: $0.id,
                    title: "\($0.fromStyleName) → \($0.toStyleName)",
                    detail: $0.source,
                    value: $0.relation,
                    tone: .neutral
                )
            }
        )
        for guide in guides.items.prefix(2) {
            let styles: ScreenPackagePage<StyleDTO> = try await capture {
                try await api.client.style_guide_styles(
                    .init(
                        path: .init(workspace_id: workspaceID, id: guide.id),
                        query: .init()
                    )
                )
            }
            rows.append(
                contentsOf: styles.items.map {
                    ScreenPackageRow(
                        id: $0.id,
                        title: $0.name,
                        detail: "\(guide.source) · \($0.code ?? "—")",
                        value: range($0.abvMinPct, $0.abvMaxPct, unit: "% ABV"),
                        tone: .info
                    )
                }
            )
        }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [.init(id: "style-guides", title: "Guides and mappings", rows: rows)],
            inspectorFields: [],
            actions: [],
            notice: nil
        )
    }
}

extension LiveScreenPackageService {
    func perform(
        key: ScreenPackageKey,
        action: String,
        values: [String: String],
        request: ScreenPackageRequest
    ) async throws {
        switch (key, action) {
        case (.e31, "receive-stock"):
            try await receiveStock(values)
        case (.e32, "plan-calendar"):
            try await planCalendar(values)
        case (.e33, "create-recipe"):
            try await createRecipe(values)
        case (.e40, "switch-user"):
            try await switchUser(values, request: request)
        case (.e41, "create-invitation"):
            try await createInvitation(values)
        default:
            throw ScreenPackageServiceError.unsupportedAction
        }
    }

    private func receiveStock(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        let ingredientID = try uuid("ingredient_id", in: values)
        let quantity = try number("quantity", in: values)
        let signature = RetryKeys.Signature(
            operation: "stock_receive",
            workspaceID: workspaceID,
            values: ["ingredient_id": ingredientID, "quantity": String(quantity)]
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.stock_receive(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init(ingredient_id: ingredientID, quantity: quantity))
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func planCalendar(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        let recipeVersionID = try uuid("recipe_version_id", in: values)
        let readyDate = try value("ready_date", in: values)
        let output = try await api.client.calendar_plan(
            .init(
                path: .init(workspace_id: workspaceID),
                body: .json(.init(ready_date: readyDate, recipe_version_id: recipeVersionID))
            )
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    private func createRecipe(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        let name = try value("name", in: values)
        let signature = RetryKeys.Signature(
            operation: "recipe_create",
            workspaceID: workspaceID,
            values: ["name": name]
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.recipe_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init(name: name))
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func switchUser(
        _ values: [String: String],
        request: ScreenPackageRequest
    ) async throws {
        guard let deviceID = request.sharedDeviceID,
              let deviceKey = request.sharedDeviceKey,
              !deviceKey.isEmpty
        else {
            throw ScreenPackageServiceError.missingSharedDevice
        }
        let memberID = try uuid("member_id", in: values)
        let pin = try value("pin", in: values)
        let output = try await api.client.shareddevices_switch(
            .init(
                path: .init(id: deviceID),
                headers: .init(X_hyphen_Device_hyphen_Key: deviceKey),
                body: .json(.init(member_id: memberID, pin: pin))
            )
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    private func createInvitation(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        let email = try value("email", in: values)
        let roleID = try uuid("role_id", in: values)
        let signature = RetryKeys.Signature(
            operation: "invitations_create",
            workspaceID: workspaceID,
            values: ["email": email, "role_id": roleID]
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.invitations_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init(email: email, role_id: roleID))
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func value(_ key: String, in values: [String: String]) throws -> String {
        guard let value = values[key]?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else {
            throw ScreenPackageServiceError.invalidField(key)
        }
        return value
    }

    private func uuid(_ key: String, in values: [String: String]) throws -> String {
        let id = try value(key, in: values)
        guard UUID(uuidString: id) != nil else {
            throw ScreenPackageServiceError.invalidField(key)
        }
        return id
    }

    private func number(_ key: String, in values: [String: String]) throws -> Double {
        guard let value = DailyInput.amount(try value(key, in: values)) else {
            throw ScreenPackageServiceError.invalidField(key)
        }
        return value
    }
}

extension LiveScreenPackageService {
    private func loadVessels() async throws -> ScreenPackageSnapshot {
        let workspaceID = try await requiredWorkspaceID()
        let vessels: VesselListDTO = try await capture {
            try await api.client.vessels_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "vessels",
                    title: "Vessels",
                    rows: vessels.items.map {
                        ScreenPackageRow(
                            id: $0.id,
                            title: $0.name,
                            detail: "\($0.code) · \($0.kind)",
                            value: $0.cleaningStatus,
                            tone: $0.cleaningStatus == "sanitized" ? .ok : .warning
                        )
                    }
                ),
            ],
            inspectorFields: [],
            actions: [],
            notice: nil
        )
    }

    private func loadSharedDevice(_ request: ScreenPackageRequest) async throws -> ScreenPackageSnapshot {
        guard let deviceID = request.sharedDeviceID,
              let deviceKey = request.sharedDeviceKey,
              !deviceKey.isEmpty
        else {
            throw ScreenPackageServiceError.missingSharedDevice
        }
        let members: [SharedDeviceMemberDTO] = try await capture {
            try await api.client.shareddevices_members(
                .init(path: .init(id: deviceID), headers: .init(X_hyphen_Device_hyphen_Key: deviceKey))
            )
        }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "members",
                    title: "Members",
                    rows: members.map {
                        ScreenPackageRow(
                            id: $0.memberId,
                            title: $0.displayName,
                            detail: nil,
                            value: nil,
                            tone: .neutral
                        )
                    }
                ),
            ],
            inspectorFields: [
                .init(
                    id: "member_id",
                    label: "Member ID",
                    value: "",
                    placeholder: "UUID",
                    requiresWritePermission: true
                ),
                .init(
                    id: "pin",
                    label: "PIN",
                    value: "",
                    placeholder: "PIN",
                    requiresWritePermission: true
                ),
            ],
            actions: [
                .init(id: "switch-user", title: "Switch user", tone: .ok, requiresWritePermission: true),
            ],
            notice: nil
        )
    }

    private func loadInvitations() async throws -> ScreenPackageSnapshot {
        let workspaceID = try await requiredWorkspaceID()
        let invitations: InvitationListDTO = try await capture {
            try await api.client.invitations_list(.init(path: .init(workspace_id: workspaceID)))
        }
        return ScreenPackageSnapshot(
            metrics: [],
            sections: [
                .init(
                    id: "invitations",
                    title: "Invitations",
                    rows: invitations.items.map {
                        ScreenPackageRow(
                            id: $0.id,
                            title: $0.roleId,
                            detail: $0.expiresAt,
                            value: $0.scopeKind,
                            tone: .warning
                        )
                    }
                ),
            ],
            inspectorFields: [
                .init(
                    id: "email",
                    label: "Email",
                    value: "",
                    placeholder: "name@example.com",
                    requiresWritePermission: true
                ),
                .init(
                    id: "role_id",
                    label: "Role ID",
                    value: "",
                    placeholder: "UUID",
                    requiresWritePermission: true
                ),
            ],
            actions: [
                .init(id: "create-invitation", title: "Send invitation", tone: .ok, requiresWritePermission: true),
            ],
            notice: nil
        )
    }

    private func requiredWorkspaceID() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ScreenPackageServiceError.noWorkspace
        }
        return workspaceID
    }

    private func capture<T: Decodable & Sendable, Output: Sendable>(
        _ operation: @Sendable () async throws -> Output
    ) async throws -> T {
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture, operation: operation)
        guard let data = capture.data else { throw ScreenPackageServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw ScreenPackageServiceError.unreadableResponse
        }
    }

    private static func number(_ value: Double) -> String {
        String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), value)
    }

    private func range(_ minimum: Double?, _ maximum: Double?, unit: String) -> String? {
        guard minimum != nil || maximum != nil else { return nil }
        let lower = minimum.map(Self.number) ?? "—"
        let upper = maximum.map(Self.number) ?? "—"
        return "\(lower)–\(upper) \(unit)"
    }
}

struct UnavailableScreenPackageService: ScreenPackageService {
    let error: any Error

    func load(key _: ScreenPackageKey, request _: ScreenPackageRequest) async throws -> ScreenPackageSnapshot {
        throw error
    }

    func perform(
        key _: ScreenPackageKey,
        action _: String,
        values _: [String: String],
        request _: ScreenPackageRequest
    ) async throws {
        throw error
    }
}

#if DEBUG
struct FixtureScreenPackageService: ScreenPackageService {
    let snapshots: [ScreenPackageKey: ScreenPackageSnapshot]
    var failure: (any Error)?

    func load(key: ScreenPackageKey, request _: ScreenPackageRequest) async throws -> ScreenPackageSnapshot {
        if let failure { throw failure }
        return snapshots[key] ?? .empty
    }

    func perform(
        key _: ScreenPackageKey,
        action _: String,
        values _: [String: String],
        request _: ScreenPackageRequest
    ) async throws {
        if let failure { throw failure }
    }
}
#endif

private struct ScreenPackagePage<Item: Decodable & Sendable>: Decodable, Sendable {
    let items: [Item]
}

private struct StockLotDTO: Decodable, Sendable {
    let id: String
    let ingredientName: String
    let ingredientKind: String
    let lotCode: String
    let quantity: Double
    let unit: String
}

private struct StockMovementDTO: Decodable, Sendable {
    let id: String
    let kind: String
    let quantity: Double
    let occurredAt: String
}

private struct CalendarPageDTO: Decodable, Sendable {
    let items: [CalendarItemDTO]
}

private struct CalendarItemDTO: Decodable, Sendable {
    let batchId: String
    let code: String
    let name: String
    let plannedDate: String
    let stage: String
}

private struct RecipeDTO: Decodable, Sendable {
    let id: String
    let name: String
    let kind: String?
    let isFavorite: Bool
    let isLocked: Bool
}

private struct BillingDTO: Decodable, Sendable {
    let activeSource: String?
    let subscription: SubscriptionDTO
    let webBillingAvailable: Bool
}

private struct SubscriptionDTO: Decodable, Sendable {
    let access: String
    let planKey: String?
    let seats: Int?
    let subscriptions: [SubscriptionItemDTO]
}

private struct SubscriptionItemDTO: Decodable, Sendable {
    let source: String
    let productKey: String
    let status: String
}

private struct SearchResultsDTO: Decodable, Sendable {
    let items: [SearchResultDTO]
}

private struct SearchResultDTO: Decodable, Sendable {
    let id: String
    let type: String
    let title: String
    let subtitle: String?
}

private struct StyleGuideDTO: Decodable, Sendable {
    let id: String
    let source: String
    let name: String
    let year: Int?
}

private struct StyleMappingDTO: Decodable, Sendable {
    let id: String
    let source: String
    let fromStyleName: String
    let toStyleName: String
    let relation: String
}

private struct StyleDTO: Decodable, Sendable {
    let id: String
    let code: String?
    let name: String
    let abvMinPct: Double?
    let abvMaxPct: Double?
}

private struct VesselListDTO: Decodable, Sendable {
    let items: [VesselDTO]
}

private struct VesselDTO: Decodable, Sendable {
    let id: String
    let code: String
    let name: String
    let kind: String
    let cleaningStatus: String
}

private struct SharedDeviceMemberDTO: Decodable, Sendable {
    let memberId: String
    let displayName: String
}

private struct InvitationListDTO: Decodable, Sendable {
    let items: [InvitationDTO]
}

private struct InvitationDTO: Decodable, Sendable {
    let id: String
    let roleId: String
    let scopeKind: String?
    let expiresAt: String
}

extension ScreenPackageSnapshot {
    static let empty = ScreenPackageSnapshot(
        metrics: [],
        sections: [],
        inspectorFields: [],
        actions: [],
        notice: nil
    )
}
// swiftlint:enable file_length
