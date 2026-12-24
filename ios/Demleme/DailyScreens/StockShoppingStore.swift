import Foundation
import Observation
import OpenAPIRuntime

struct ShoppingRow: Identifiable, Equatable, Sendable {
    let id: String
    let ingredientID: String
    let name: String
    let quantity: Double
    let unit: String
    let checked: Bool
    let version: Int
}

struct StockTotalRow: Identifiable, Equatable, Sendable {
    let ingredientID: String
    let name: String
    let quantity: Double
    let unit: String

    var id: String { "\(ingredientID)-\(unit)" }
}

struct StockLotRow: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let lotCode: String
    let quantity: Double
    let unit: String
}

struct StockShopping: Equatable, Sendable {
    var shopping: [ShoppingRow]
    let totals: [StockTotalRow]
    let lots: [StockLotRow]
    /// Names of the ingredients that the server reports below zero.
    let negative: [StockTotalRow]
}

/// The input of one stock write. The user confirms it before the send.
enum StockWrite: Equatable, Sendable {
    case receive(ingredientID: String, unit: String, quantity: Double, lotCode: String)
    case count(lotID: String, quantity: Double, reason: String)
}

protocol StockShoppingService: Sendable {
    func load() async throws -> StockShopping
    func setChecked(_ checked: Bool, item: ShoppingRow) async throws -> ShoppingRow
    func write(_ write: StockWrite, idempotencyKey: String) async throws
}

/// `shopping_list`, `shopping_update`, `stock_totals` and `stock_lot_list`. A receipt and a count
/// go through the E31 service (`stock_receive`, `stock_move`).
struct LiveStockShoppingService: StockShoppingService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func load() async throws -> StockShopping {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let shopping = try await PhoneLiveRead.capture {
            var query = Operations.shopping_list.Input.Query()
            query.limit = 200
            let output = try await api.client.shopping_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let totals = try await PhoneLiveRead.capture {
            let output = try await api.client.stock_totals(.init(path: .init(workspace_id: workspaceID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let lots = try await PhoneLiveRead.capture {
            var query = Operations.stock_lot_list.Input.Query()
            query.limit = 200
            let output = try await api.client.stock_lot_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let warnings = try PhoneLiveRead.object(totals)["warnings"] as? [[String: Any]] ?? []
        return StockShopping(
            shopping: try PhoneLiveRead.items(shopping).compactMap(Self.shoppingRow),
            totals: try PhoneLiveRead.items(totals).compactMap(Self.totalRow),
            lots: try PhoneLiveRead.items(lots).compactMap(Self.lotRow),
            negative: warnings.compactMap(Self.totalRow)
        )
    }

    func setChecked(_ checked: Bool, item: ShoppingRow) async throws -> ShoppingRow {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let etag = "\"\(item.version)\""
        let patch = try OpenAPIValueContainer(unvalidatedValue: ["checked": checked] as [String: any Sendable])
        let data = try await PhoneLiveRead.capture {
            let output = try await APIClient.withHeaders(ifMatch: etag) {
                try await api.client.shopping_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: item.id),
                        headers: .init(If_hyphen_Match: etag),
                        body: .application_merge_hyphen_patch_plus_json(patch)
                    )
                )
            }
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let row = Self.shoppingRow(try PhoneLiveRead.object(data)) else {
            throw PhoneLiveAdapterError.unreadableResponse
        }
        return row
    }

    func write(_ write: StockWrite, idempotencyKey: String) async throws {
        let receiving = LiveIPadE31ReceivingService(api: api, workspace: workspace)
        switch write {
        case let .receive(ingredientID, unit, quantity, lotCode):
            let draft = ReceivingDraft(ingredientID: ingredientID, quantity: quantity, lotCode: lotCode, unit: unit)
            _ = try await receiving.receive(draft, idempotencyKey: idempotencyKey)
        case let .count(lotID, quantity, reason):
            let draft = StockMoveDraft(lotID: lotID, countedQuantity: quantity, reason: reason)
            _ = try await receiving.move(draft, idempotencyKey: idempotencyKey)
        }
    }

    static func shoppingRow(_ item: [String: Any]) -> ShoppingRow? {
        guard let id = item["id"] as? String,
              let ingredientID = item["ingredient_id"] as? String,
              let quantity = (item["quantity"] as? NSNumber)?.doubleValue,
              let version = (item["version"] as? NSNumber)?.intValue
        else { return nil }
        return ShoppingRow(
            id: id,
            ingredientID: ingredientID,
            name: item["ingredient_name"] as? String ?? id,
            quantity: quantity,
            unit: item["unit"] as? String ?? "",
            checked: item["checked"] as? Bool ?? false,
            version: version
        )
    }

    static func totalRow(_ item: [String: Any]) -> StockTotalRow? {
        guard let ingredientID = item["ingredient_id"] as? String,
              let quantity = (item["quantity"] as? NSNumber)?.doubleValue
        else { return nil }
        return StockTotalRow(
            ingredientID: ingredientID,
            name: item["ingredient_name"] as? String ?? ingredientID,
            quantity: quantity,
            unit: item["unit"] as? String ?? ""
        )
    }

    static func lotRow(_ item: [String: Any]) -> StockLotRow? {
        guard let id = item["id"] as? String,
              let quantity = (item["quantity"] as? NSNumber)?.doubleValue
        else { return nil }
        return StockLotRow(
            id: id,
            name: item["ingredient_name"] as? String ?? id,
            lotCode: item["lot_code"] as? String ?? "",
            quantity: quantity,
            unit: item["unit"] as? String ?? ""
        )
    }
}

@MainActor
@Observable
final class StockShoppingStore {
    private(set) var load: DailyLoad<StockShopping> = .loading
    private(set) var isSaving = false
    private(set) var failureMessage: String?

    @ObservationIgnored private let service: any StockShoppingService
    @ObservationIgnored private var writeKey = DraftIdentity<StockWrite, String>()

    init(service: any StockShoppingService) {
        self.service = service
    }

    func reload() async {
        load = .loading
        do {
            load = .ready(try await service.load())
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }

    func setChecked(_ checked: Bool, item: ShoppingRow) async {
        guard !isSaving, case var .ready(data) = load else { return }
        isSaving = true
        defer { isSaving = false }
        failureMessage = nil
        do {
            let saved = try await service.setChecked(checked, item: item)
            data.shopping = data.shopping.map { $0.id == saved.id ? saved : $0 }
            load = .ready(data)
        } catch {
            await fail(error)
        }
    }

    /// A new form is a new draft, also when its values are the same as before.
    func startDraft() {
        writeKey.clear()
        failureMessage = nil
    }

    /// Returns `true` when the server accepted the write.
    @discardableResult
    func send(_ write: StockWrite) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        failureMessage = nil
        let key = writeKey.identity(for: write) { UUID().uuidString.lowercased() }
        do {
            try await service.write(write, idempotencyKey: key)
            writeKey.clear()
            await refresh()
            return true
        } catch {
            if APIError.isAlreadySaved(error) {
                writeKey.clear()
                await refresh()
                return true
            }
            if APIError.isFinalRefusal(error) { writeKey.clear() }
            await fail(error)
            return false
        }
    }

    private func fail(_ error: any Error) async {
        switch APIError.unwrap(error)?.status {
        case 403: failureMessage = UiText.text("daily.denied")
        case 412: failureMessage = UiText.text("daily.stale")
        default: failureMessage = UiText.text("daily.save_failed")
        }
        await refresh()
    }

    /// Reads the data again without a loading state. A failed read keeps the old values.
    private func refresh() async {
        guard let data = try? await service.load() else { return }
        load = .ready(data)
    }
}
