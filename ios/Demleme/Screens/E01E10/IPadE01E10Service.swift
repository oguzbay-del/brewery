import CoreFoundation
import Foundation

protocol IPadE01E10Service: Sendable {
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot
    private func batchSectionTitle(_ screen: IPadScreenKey) -> String {
        screen == .e06 ? IPadText.section(.fermentation) : IPadText.section(.batches)
    }

    func detail(_ screen: IPadScreenKey, recordID: String) async throws -> IPadScreenSnapshot
}

enum IPadE01E10ServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE01E10Service: IPadE01E10Service {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    // This switch is the package's explicit ten-screen API map.
    // swiftlint:disable:next function_body_length
    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        // E10 runs before a workspace exists.
        if screen == .e10 {
            return try await firstLaunchOverview()
        }
        let workspaceID = try await requireWorkspace()
        switch screen {
        case .e01:
            async let equipment = loadEquipment(workspaceID)
            async let styleGuides = loadPage(
                workspaceID: workspaceID,
                call: .styleGuides,
                title: IPadText.section(.styleGuides)
            )
            async let styles = loadPage(
                workspaceID: workspaceID,
                call: .styles,
                title: IPadText.section(.styles)
            )
            let loadedEquipment = try await equipment
            let loadedGuides = try await styleGuides
            let loadedStyles = try await styles
            return IPadScreenSnapshot(
                sections: [loadedEquipment, loadedGuides, loadedStyles]
            )
        case .e02, .e03:
            return IPadScreenSnapshot(
                sections: [
                    try await loadPage(
                        workspaceID: workspaceID,
                        call: .recipes,
                        title: IPadText.section(.recipes)
                    )
                ]
            )
        case .e04, .e06:
            return IPadScreenSnapshot(
                sections: [
                    try await loadPage(
                        workspaceID: workspaceID,
                        call: .batches,
                        title: batchSectionTitle(screen)
                    )
                ]
            )
        case .e05:
            return IPadScreenSnapshot(
                sections: [
                    try await loadPage(
                        workspaceID: workspaceID,
                        call: .documents,
                        title: IPadText.section(.documents)
                    )
                ]
            )
        case .e07:
            async let totals = loadPage(
                workspaceID: workspaceID,
                call: .stockTotals,
                title: IPadText.section(.stockTotals)
            )
            async let lots = loadPage(
                workspaceID: workspaceID,
                call: .stockLots,
                title: IPadText.section(.stockLots)
            )
            async let shopping = loadPage(
                workspaceID: workspaceID,
                call: .shopping,
                title: IPadText.section(.shopping)
            )
            let loadedTotals = try await totals
            let loadedLots = try await lots
            let loadedShopping = try await shopping
            return IPadScreenSnapshot(
                sections: [loadedTotals, loadedLots, loadedShopping]
            )
        case .e08:
            async let settings = loadSettings(workspaceID)
            async let modules = loadPage(
                workspaceID: workspaceID,
                call: .modules,
                title: IPadText.section(.modules)
            )
            let loaded = try await (settings, modules)
            return IPadScreenSnapshot(sections: [loaded.0, loaded.1])
        case .e09:
            async let vessels = loadPage(
                workspaceID: workspaceID,
                call: .vessels,
                title: IPadText.section(.vessels)
            )
            async let batches = loadPage(
                workspaceID: workspaceID,
                call: .batches,
                title: IPadText.section(.batches)
            )
            let loaded = try await (vessels, batches)
            return IPadScreenSnapshot(sections: [loaded.0, loaded.1])
        case .e10:
            return try await firstLaunchOverview()
        }
    }

    func detail(_ screen: IPadScreenKey, recordID: String) async throws -> IPadScreenSnapshot {
        let workspaceID = try await requireWorkspace()
        switch screen {
        case .e02, .e03:
            let data = try await capture {
                let output = try await api.client.recipe_get(
                    .init(path: .init(workspace_id: workspaceID, id: recordID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            return IPadScreenSnapshot(
                sections: [try decodeSection(data, title: IPadText.state("details"))]
            )
        case .e04:
            return try await brewDayDetail(workspaceID: workspaceID, recordID: recordID)
        case .e05:
            let data = try await capture {
                let output = try await api.client.scanned_document_get(
                    .init(path: .init(workspace_id: workspaceID, id: recordID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            return IPadScreenSnapshot(
                sections: [try decodeSection(data, title: IPadText.section(.documents))]
            )
        case .e06:
            let data = try await capture {
                var query = Operations.measurement_list.Input.Query()
                query.limit = 200
                let output = try await api.client.measurement_list(
                    .init(path: .init(workspace_id: workspaceID, id: recordID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            return IPadScreenSnapshot(
                sections: [try decodeSection(data, title: IPadText.section(.measurements))]
            )
        case .e01, .e07, .e08, .e09, .e10:
            return try await overview(screen)
        }
    }
}

private extension LiveIPadE01E10Service {
    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE01E10ServiceError.noWorkspace
        }
        return workspaceID
    }

    private func firstLaunchOverview() async throws -> IPadScreenSnapshot {
        let data = try await capture {
            let output = try await api.client.me_session_get(.init())
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let object = try decodedObject(data) else {
            throw IPadE01E10ServiceError.unreadableResponse
        }
        var sections = [accountSection(object), try workspaceSection(object)]
        if let workspaceID = try await workspace.workspaceID() {
            sections.append(try await loadEquipment(workspaceID))
        }
        return IPadScreenSnapshot(sections: sections)
    }

    private func accountSection(_ object: [String: Any]) -> IPadScreenSection {
        let user = object["user"] as? [String: Any] ?? [:]
        let session = object["session"] as? [String: Any]
        var fields: [IPadRecordField] = []
        if let email = user["contact_email"] as? String {
            fields.append(
                IPadRecordField(label: IPadText.fieldLabel("contact_email"), value: email)
            )
        }
        if let name = user["display_name"] as? String {
            fields.append(
                IPadRecordField(label: IPadText.fieldLabel("display_name"), value: name)
            )
        }
        if let expires = session?["expires_at"] as? String {
            fields.append(
                IPadRecordField(label: IPadText.fieldLabel("expires_at"), value: expires)
            )
        }
        let title = (user["display_name"] as? String) ?? IPadText.state("account")
        let id = (user["id"] as? String) ?? IPadText.state("account")
        let summary = session == nil
            ? IPadText.state("sign_in_required")
            : IPadText.state("signed_in")
        return IPadScreenSection(
            title: IPadText.section(.account),
            records: [
                IPadScreenRecord(id: id, title: title, summary: summary, fields: fields)
            ]
        )
    }

    private func workspaceSection(_ object: [String: Any]) throws -> IPadScreenSection {
        guard let workspaces = object["workspaces"] as? [[String: Any]] else {
            throw IPadE01E10ServiceError.unreadableResponse
        }
        return try section(title: IPadText.section(.workspaces), objects: workspaces)
    }

    private func loadEquipment(_ workspaceID: String) async throws -> IPadScreenSection {
        try await loadPage(
            workspaceID: workspaceID,
            call: .equipment,
            title: IPadText.section(.equipment)
        )
    }

    private func loadSettings(_ workspaceID: String) async throws -> IPadScreenSection {
        let data = try await capturePage(workspaceID: workspaceID, call: .settings)
        guard let envelope = try decodedObject(data),
              let settings = envelope["settings"] as? [String: Any]
        else {
            throw IPadE01E10ServiceError.unreadableResponse
        }
        return try section(title: IPadText.section(.settings), objects: [settings])
    }

    private func brewDayDetail(
        workspaceID: String,
        recordID: String
    ) async throws -> IPadScreenSnapshot {
        let steps = try await capture {
            let output = try await api.client.batchstep_list(
                .init(path: .init(workspace_id: workspaceID, id: recordID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        var sections = [try decodeSection(steps, title: IPadText.section(.steps))]
        if let package = try await optionalCapture({
            let output = try await api.client.brewdaypackage_latest(
                .init(path: .init(workspace_id: workspaceID, id: recordID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }) {
            sections.append(
                try decodeSection(package, title: IPadText.section(.brewDayPackage))
            )
        }
        return IPadScreenSnapshot(sections: sections)
    }

    private enum PageCall: Sendable {
        case batches
        case documents
        case equipment
        case modules
        case recipes
        case settings
        case shopping
        case stockLots
        case stockTotals
        case styleGuides
        case styles
        case vessels
    }

    private func loadPage(
        workspaceID: String,
        call: PageCall,
        title: String
    ) async throws -> IPadScreenSection {
        let data = try await capturePage(workspaceID: workspaceID, call: call)
        return try decodeSection(data, title: title)
    }

    // This switch keeps generated client operations in one reviewable API boundary.
    // swiftlint:disable:next function_body_length cyclomatic_complexity
    private func capturePage(workspaceID: String, call: PageCall) async throws -> Data {
        try await capture {
            switch call {
            case .batches:
                var query = Operations.batch_list.Input.Query()
                query.limit = 50
                let output = try await api.client.batch_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .documents:
                var query = Operations.scanned_document_list.Input.Query()
                query.limit = 50
                let output = try await api.client.scanned_document_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .equipment:
                var query = Operations.equipment_list.Input.Query()
                query.limit = 200
                let output = try await api.client.equipment_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .modules:
                let output = try await api.client.meta_modules_get(
                    .init(query: .init(workspace_id: workspaceID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .recipes:
                var query = Operations.recipe_list.Input.Query()
                query.limit = 50
                let output = try await api.client.recipe_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .settings:
                let output = try await api.client.settings_get(
                    .init(path: .init(workspace_id: workspaceID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .shopping:
                var query = Operations.shopping_list.Input.Query()
                query.limit = 50
                let output = try await api.client.shopping_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .stockLots:
                var query = Operations.stock_lot_list.Input.Query()
                query.limit = 50
                let output = try await api.client.stock_lot_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .stockTotals:
                let output = try await api.client.stock_totals(
                    .init(path: .init(workspace_id: workspaceID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .styleGuides:
                var query = Operations.style_guide_list.Input.Query()
                query.limit = 200
                let output = try await api.client.style_guide_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .styles:
                var query = Operations.style_list.Input.Query()
                query.limit = 200
                let output = try await api.client.style_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .vessels:
                var query = Operations.vessels_list.Input.Query()
                query.limit = 50
                let output = try await api.client.vessels_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    private func optionalCapture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data? {
        do {
            return try await capture(operation)
        } catch let error {
            if APIError.unwrap(error)?.status == 404 { return nil }
            throw error
        }
    }

    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE01E10ServiceError.unreadableResponse
        }
        return data
    }

    private func decodeSection(_ data: Data, title: String) throws -> IPadScreenSection {
        let object = try JSONSerialization.jsonObject(with: data)
        let objects: [[String: Any]]
        if let page = object as? [String: Any] {
            if let records = Self.firstArray(in: page, keys: ["items", "modules", "workspaces"]) {
                objects = records
            } else {
                objects = [page]
            }
        } else if let array = object as? [[String: Any]] {
            objects = array
        } else {
            throw IPadE01E10ServiceError.unreadableResponse
        }
        return try section(title: title, objects: objects)
    }

    private func section(
        title: String,
        objects: [[String: Any]]
    ) throws -> IPadScreenSection {
        let records = objects.compactMap(IPadScreenRecord.init)
        return IPadScreenSection(title: title, records: records)
    }

    private func decodedObject(_ data: Data) throws -> [String: Any]? {
        try JSONSerialization.jsonObject(with: data) as? [String: Any]
    }

    private static func firstArray(
        in object: [String: Any],
        keys: [String]
    ) -> [[String: Any]]? {
        for key in keys {
            if let records = object[key] as? [[String: Any]] { return records }
        }
        return nil
    }
}

private extension IPadScreenRecord {
    static let titleKeys = ["name", "client_name", "title", "code", "label", "ingredient_name"]
    static let summaryKeys = ["stage", "status", "kind", "type", "method", "mode"]
    static let visibleFieldKeys = [
        "id", "stage", "status", "kind", "type", "method", "mode", "region", "code",
        "recipe_id", "batch_id", "ingredient_name", "lot_code", "quantity", "unit",
        "measured_at", "value", "source", "version", "content_version", "updated_at",
        "created_at", "checked", "read_only", "enabled", "color_unit", "gravity_unit",
        "form_type", "content_type", "size_bytes", "sha256", "legal_hold",
    ]

    init?(_ object: [String: Any]) {
        let id = Self.scalar(object["id"]) ?? Self.uuid()
        let title = Self.first(object, keys: Self.titleKeys) ?? id
        let summary = Self.first(object, keys: Self.summaryKeys)
        let fields = Self.visibleFieldKeys.compactMap { key -> IPadRecordField? in
            guard let raw = object[key] else { return nil }
            guard let value = Self.scalar(raw) else { return nil }
            return IPadRecordField(label: IPadText.fieldLabel(key), value: value)
        }
        self.init(id: id, title: title, summary: summary, fields: fields)
    }

    private static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) { return value }
        }
        return nil
    }

    private static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String: value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default: nil
        }
    }

    private static func uuid() -> String {
        UUID().uuidString
    }
}
