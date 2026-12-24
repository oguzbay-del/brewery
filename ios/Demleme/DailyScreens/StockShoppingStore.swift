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
enum StockWrite: Hashable, Sendable {
    case receive(ingredientID: String, unit: String, quantity: Double, lotCode: String, expiresOn: String? = nil)
    case count(lotID: String, quantity: Double, reason: String)
    /// An amount that leaves the lot (`stock_move` with `kind: "consume"`).
    case consume(lotID: String, quantity: Double, reason: String)
}

/// The answer of the user when a write equals one that got no clear answer.
enum StockRepeat: Sendable {
    /// The same write again, with the same key: the server records it one time only.
    case retry
    /// A separate movement, with a new key.
    case newMovement
}

protocol StockShoppingService: Sendable {
    func load() async throws -> StockShopping
    func setChecked(_ checked: Bool, item: ShoppingRow) async throws -> ShoppingRow
    func write(_ write: StockWrite, idempotencyKey: String) async throws
    /// All lots with this lot code.
    func lots(code: String) async throws -> [StockLotRow]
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
        case let .receive(ingredientID, unit, quantity, lotCode, expiresOn):
            let draft = ReceivingDraft(
                ingredientID: ingredientID,
                quantity: quantity,
                lotCode: lotCode,
                unit: unit,
                expiresOn: expiresOn
            )
            _ = try await receiving.receive(draft, idempotencyKey: idempotencyKey)
        case let .count(lotID, quantity, reason):
            let draft = StockMoveDraft(lotID: lotID, countedQuantity: quantity, reason: reason)
            _ = try await receiving.move(draft, idempotencyKey: idempotencyKey)
        case let .consume(lotID, quantity, reason):
            let draft = StockMoveDraft(lotID: lotID, countedQuantity: quantity, reason: reason, isConsumption: true)
            _ = try await receiving.move(draft, idempotencyKey: idempotencyKey)
        }
    }

    /// `q` of `stock_lot_list` also matches names and suppliers, so only an equal lot code counts.
    func lots(code: String) async throws -> [StockLotRow] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        var found: [StockLotRow] = []
        var cursor: String?
        repeat {
            let current = cursor
            let data = try await PhoneLiveRead.capture {
                var query = Operations.stock_lot_list.Input.Query()
                query.q = code
                query.limit = 200
                query.cursor = current
                let output = try await api.client.stock_lot_list(
                    .init(path: .init(workspace_id: workspaceID), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            found += try PhoneLiveRead.items(data).compactMap(Self.lotRow)
                .filter { $0.lotCode.caseInsensitiveCompare(code) == .orderedSame }
            let next = try PhoneLiveRead.object(data)["next_cursor"] as? String
            cursor = next == current ? nil : next
        } while cursor != nil
        return found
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
    /// The writes without a clear answer. A new form does not drop them.
    @ObservationIgnored private let register: UnansweredWrites

    init(service: any StockShoppingService, register: UnansweredWrites? = nil) {
        self.service = service
        self.register = register ?? UnansweredWrites()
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

    /// True when an equal write got no clear answer: the screen asks the user before it sends.
    func isUnanswered(_ write: StockWrite) -> Bool {
        register.stock[write] != nil
    }

    /// Forgets the writes of the user that signed out.
    func forgetWrites() {
        register.clear()
        startDraft()
    }

    /// Returns `true` when the server accepted the write.
    @discardableResult
    func send(_ write: StockWrite, repeating: StockRepeat? = nil) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        failureMessage = nil
        if repeating == .newMovement {
            register.stock[write] = nil
            writeKey.clear()
        }
        let kept = repeating == .retry ? register.stock[write] : nil
        let key = kept ?? writeKey.identity(for: write) { UUID().uuidString.lowercased() }
        do {
            try await service.write(write, idempotencyKey: key)
        } catch where APIError.isAlreadySaved(error) {
            // Saved on the server: the lists show the result.
        } catch {
            if APIError.isFinalRefusal(error) {
                writeKey.clear()
                register.stock[write] = nil
            } else {
                register.stock[write] = key
            }
            await fail(error)
            return false
        }
        writeKey.clear()
        register.stock[write] = nil
        await refresh()
        return true
    }

    /// The lots that a barcode names; `nil` when the read failed (`failureMessage`).
    func lots(barcode: String) async -> [StockLotRow]? {
        failureMessage = nil
        guard let code = SupplierBarcode.read(barcode).lotCode else { return [] }
        do {
            return try await service.lots(code: code)
        } catch {
            failureMessage = LoadFailureText.message(error)
            return nil
        }
    }

    private func fail(_ error: any Error) async {
        failureMessage = UiText.text(ShortWriteFailure.textKey(error))
        await refresh()
    }

    /// Reads the data again without a loading state. A failed read keeps the old values.
    private func refresh() async {
        guard let data = try? await service.load() else { return }
        load = .ready(data)
    }
}
