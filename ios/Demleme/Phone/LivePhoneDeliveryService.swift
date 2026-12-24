import Foundation

struct LivePhoneDeliveryService: PhoneDeliveryService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.retryKeys = retryKeys
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func load(
        route: PhoneDeliveryRoute,
        request: PhoneDeliveryRequest
    ) async throws -> PhoneDeliverySnapshot {
        let rows: [PhoneDeliveryRow]
        switch route.screen {
        case .e26:
            throw PhoneDeliveryServiceError.noReportContract
        case .e27:
            rows = try await loadFermentationProfiles()
        case .e29, .e34:
            rows = []
        case .e30:
            rows = try await loadDevices()
        case .e31:
            rows = try await loadStockLots()
        case .e32:
            rows = try await loadCalendar(request)
        case .e33:
            rows = try await loadFermentedRecipes(request)
        case .e35:
            rows = try await loadSubscription()
        case .e36:
            rows = try await loadSearch(request)
        }
        return PhoneDeliverySnapshot(route: route, rows: rows)
    }

    func perform(
        route: PhoneDeliveryRoute,
        operation: String,
        values: [String: String]
    ) async throws {
        guard PhoneDeliveryActionPolicy.permits(operation: operation, for: route.screen) else {
            throw PhoneDeliveryServiceError.unsupportedAction
        }
        switch operation {
        case "equipment_wizard":
            try await submitEquipment(values)
        case "device_create":
            try await createDevice(values)
        case "stock_receive":
            try await receiveStock(values)
        default:
            throw PhoneDeliveryServiceError.unsupportedAction
        }
    }
}

extension LivePhoneDeliveryService {
    private func loadFermentationProfiles() async throws -> [PhoneDeliveryRow] {
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.fermentation_profiles_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let page: PhonePage<PhoneFermentationProfileDTO> = try decode(capture)
        return page.items.map {
            PhoneDeliveryRow(
                id: $0.id,
                title: $0.name ?? $0.id,
                detail: $0.notes,
                value: String($0.steps.count)
            )
        }
    }

    private func loadDevices() async throws -> [PhoneDeliveryRow] {
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.device_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let page: PhonePage<PhoneDeviceDTO> = try decode(capture)
        return page.items.map {
            PhoneDeliveryRow(
                id: $0.id,
                title: $0.name,
                detail: $0.batchId,
                value: $0.kind
            )
        }
    }

    private func loadStockLots() async throws -> [PhoneDeliveryRow] {
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.stock_lot_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let page: PhonePage<PhoneStockLotDTO> = try decode(capture)
        return page.items.map {
            PhoneDeliveryRow(
                id: $0.id,
                title: $0.ingredientName,
                detail: "\($0.lotCode) · \($0.ingredientKind)",
                value: UiText.quantity($0.quantity, unitCode: $0.unit)
            )
        }
    }

    private func loadCalendar(_ request: PhoneDeliveryRequest) async throws -> [PhoneDeliveryRow] {
        guard !request.from.isEmpty, !request.to.isEmpty else {
            throw PhoneDeliveryServiceError.missingCalendarRange
        }
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.calendar_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(from: request.from, to: request.to)
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let page: PhonePage<PhoneCalendarDTO> = try decode(capture)
        return page.items.map {
            PhoneDeliveryRow(
                id: $0.batchId,
                title: $0.name,
                detail: "\($0.code) · \($0.plannedDate ?? "—")",
                value: $0.stage
            )
        }
    }

    private func loadFermentedRecipes(
        _ request: PhoneDeliveryRequest
    ) async throws -> [PhoneDeliveryRow] {
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.recipe_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(kind: request.kind)
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let page: PhonePage<PhoneRecipeDTO> = try decode(capture)
        return page.items.compactMap {
            guard ["mead", "cider", "seltzer"].contains($0.kind ?? "") else { return nil }
            return PhoneDeliveryRow(
                id: $0.id,
                title: $0.name,
                detail: $0.kind,
                value: $0.isFavorite ? "★" : nil
            )
        }
    }

    private func loadSubscription() async throws -> [PhoneDeliveryRow] {
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.subscription_get(
                .init(path: .init(ws: workspaceID))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let dto: PhoneSubscriptionDTO = try decode(capture)
        var rows = [
            PhoneDeliveryRow(
                id: "access",
                title: dto.accessSource,
                detail: dto.trialEndsAt,
                value: dto.access
            ),
        ]
        rows.append(contentsOf: dto.subscriptions.map {
            PhoneDeliveryRow(
                id: "\($0.source):\($0.productKey)",
                title: $0.productKey,
                detail: $0.periodEndsAt,
                value: $0.status
            )
        })
        return rows
    }

    private func loadSearch(_ request: PhoneDeliveryRequest) async throws -> [PhoneDeliveryRow] {
        let workspaceID = try await requiredWorkspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.search(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(q: request.query)
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let results: PhoneSearchDTO = try decode(capture)
        return results.items.map {
            PhoneDeliveryRow(
                id: "\($0.type):\($0.id)",
                title: $0.title,
                detail: $0.subtitle,
                value: $0.type
            )
        }
    }
}

extension LivePhoneDeliveryService {
    private func submitEquipment(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        // The wizard sends numbers with a decimal point (`requestValues`), so this is not an
        // amount that a user typed: "20.125" is not a grouped number.
        let batchVolume = try number("batch_volume_l", in: values)
        let kettleVolume = try number("kettle_volume_l", in: values)
        let efficiency = try optionalNumber("efficiency_pct", in: values)
        guard let method = Components.Schemas.EquipmentWizardRequest.methodPayload(
            rawValue: try required("method", in: values)
        ) else {
            throw PhoneDeliveryServiceError.unsupportedAction
        }
        var sent = [
            "batch_volume_l": String(batchVolume),
            "kettle_volume_l": String(kettleVolume),
            "method": method.rawValue,
        ]
        sent["efficiency_pct"] = efficiency.map { String($0) }
        sent["name"] = values["name"]
        let signature = RetryKeys.Signature(operation: "equipment_wizard", workspaceID: workspaceID, values: sent)
        let api = api
        let body = Components.Schemas.EquipmentWizardRequest(
            batch_volume_l: batchVolume,
            efficiency_pct: efficiency,
            kettle_volume_l: kettleVolume,
            method: method,
            name: values["name"]
        )
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.equipment_wizard(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func createDevice(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        let output = try await api.client.device_create(
            .init(
                path: .init(workspace_id: workspaceID),
                body: .json(
                    .init(
                        batch_id: values["batch_id"],
                        calibration: nil,
                        kind: try required("kind", in: values),
                        name: try required("name", in: values)
                    )
                )
            )
        )
        guard case .created = output else { throw APIError.unexpected(status: 0) }
    }

    private func receiveStock(_ values: [String: String]) async throws {
        let workspaceID = try await requiredWorkspaceID()
        let ingredientID = try required("ingredient_id", in: values)
        guard let quantity = DailyInput.amount(try required("quantity", in: values)) else {
            throw PhoneDeliveryServiceError.unsupportedAction
        }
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
}

extension LivePhoneDeliveryService {
    private func requiredWorkspaceID() async throws -> String {
        guard let id = try await workspace.workspaceID() else {
            throw PhoneDeliveryServiceError.noWorkspace
        }
        return id
    }

    private func decode<Value: Decodable>(_ capture: APIResponseCapture) throws -> Value {
        guard let data = capture.data else {
            throw PhoneDeliveryServiceError.unreadableResponse
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(Value.self, from: data)
        } catch {
            throw PhoneDeliveryServiceError.unreadableResponse
        }
    }

    private func required(_ key: String, in values: [String: String]) throws -> String {
        guard let value = values[key]?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty
        else {
            throw PhoneDeliveryServiceError.unsupportedAction
        }
        return value
    }

    private func number(_ key: String, in values: [String: String]) throws -> Double {
        guard let value = DailyInput.number(try required(key, in: values)) else {
            throw PhoneDeliveryServiceError.unsupportedAction
        }
        return value
    }

    private func optionalNumber(_ key: String, in values: [String: String]) throws -> Double? {
        guard let raw = values[key]?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty
        else {
            return nil
        }
        guard let value = DailyInput.number(raw) else {
            throw PhoneDeliveryServiceError.unsupportedAction
        }
        return value
    }
}

private struct PhonePage<Item: Decodable>: Decodable {
    let items: [Item]
}

private struct PhoneFermentationProfileDTO: Decodable {
    let id: String
    let name: String?
    let notes: String?
    let steps: [PhoneFermentationStepDTO]
}

private struct PhoneFermentationStepDTO: Decodable {
    let tempC: Double
    let durationMin: Double
}

private struct PhoneDeviceDTO: Decodable {
    let id: String
    let kind: String
    let name: String
    let batchId: String?
}

private struct PhoneStockLotDTO: Decodable {
    let id: String
    let ingredientName: String
    let ingredientKind: String
    let lotCode: String
    let quantity: Double
    let unit: String
}

private struct PhoneCalendarDTO: Decodable {
    let batchId: String
    let code: String
    let name: String
    let stage: String
    let plannedDate: String?
}

private struct PhoneRecipeDTO: Decodable {
    let id: String
    let name: String
    let kind: String?
    let isFavorite: Bool
}

private struct PhoneSubscriptionDTO: Decodable {
    let access: String
    let accessSource: String
    let trialEndsAt: String
    let subscriptions: [PhoneSubscriptionItemDTO]
}

private struct PhoneSubscriptionItemDTO: Decodable {
    let source: String
    let productKey: String
    let status: String
    let periodEndsAt: String?
}

private struct PhoneSearchDTO: Decodable {
    let items: [PhoneSearchItemDTO]
}

private struct PhoneSearchItemDTO: Decodable {
    let id: String
    let title: String
    let subtitle: String?
    let type: String
}
