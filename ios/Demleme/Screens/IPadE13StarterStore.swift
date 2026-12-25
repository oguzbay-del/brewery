import Foundation
import Observation

/// The typed inputs of the starter form. The texts stay as typed, so a failure loses nothing.
struct IPadE13StarterDraft: Equatable, Sendable {
    var yeastID = ""
    var packs = "1"
    var packagedOn = Date()
    var method = Components.Schemas.StarterMethod.stir_plate
    var volume = ""
    var og = ""
    var targetCells = ""
    /// The chosen yeast has no cell count in the library.
    var needsCells = false
    var cellsPerPack = ""

    /// The typed count belongs to the package of one yeast, so another yeast clears it.
    mutating func choose(_ yeast: IPadE13Yeast?) {
        let id = yeast?.id ?? ""
        if id != yeastID { cellsPerPack = "" }
        yeastID = id
        needsCells = yeast?.needsCells ?? false
    }

    /// `nil` when a necessary field is empty or not a number.
    func request(locale: Locale = .current) -> IPadE13StarterRequest? {
        guard !yeastID.isEmpty,
              let count = Int(packs.trimmingCharacters(in: .whitespaces)), count >= 0,
              let volumeL = DailyInput.positiveNumber(volume, locale: locale),
              let ogSG = DailyInput.number(og), ogSG > 0,
              let target = DailyInput.positiveNumber(targetCells, locale: locale)
        else { return nil }
        let cells = needsCells ? DailyInput.positiveNumber(cellsPerPack, locale: locale) : nil
        guard !needsCells || cells != nil else { return nil }
        return IPadE13StarterRequest(
            yeastID: yeastID,
            packs: count,
            packagedOn: Self.day(packagedOn),
            method: method,
            volumeL: volumeL,
            ogSG: ogSG,
            targetCellsBillion: target,
            cellsPerPackBillion: cells
        )
    }

    /// The calendar day of the device, as the contract wants it (`format: date`).
    static func day(_ date: Date, timeZone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }
}

enum IPadE13YeastList: Equatable, Sendable {
    case loading
    case ready([IPadE13Yeast])
    case denied
    case failed
}

enum IPadE13StarterResult: Equatable, Sendable {
    case idle
    case calculating
    case ready(IPadE13StarterPlan)
    case denied
    /// The server refused the values (`400`, `422`).
    case invalid
    /// The library has no cell count for this yeast.
    case noCellCount
    case failed
}

@MainActor
@Observable
final class IPadE13StarterStore {
    private(set) var yeasts: IPadE13YeastList = .loading
    private(set) var result: IPadE13StarterResult = .idle

    @ObservationIgnored private let service: any IPadE13StarterService
    /// Changes with each edit, so a late answer does not show for new inputs.
    @ObservationIgnored private var revision = 0
    /// Changes with each search, so a late list does not replace a newer one.
    @ObservationIgnored private var search = 0

    init(service: any IPadE13StarterService) {
        self.service = service
    }

    /// Reads the yeasts that match `query`. The old list stays on screen while it reads.
    func loadYeasts(query: String = "") async {
        search += 1
        let current = search
        if case .ready = yeasts {} else { yeasts = .loading }
        do {
            let found = try await service.yeasts(query: query)
            if current == search { yeasts = .ready(found) }
        } catch {
            // A cancelled request arrives as `ClientError` or `URLError.cancelled`.
            guard current == search, !Task.isCancelled, !(error is CancellationError) else { return }
            let status = APIError.unwrap(error)?.status
            yeasts = status == 401 || status == 403 ? .denied : .failed
        }
    }

    /// The picker rows: the found yeasts, and the chosen one when the search does not find it.
    static func options(_ found: [IPadE13Yeast], chosen: IPadE13Yeast?) -> [IPadE13Yeast] {
        guard let chosen, !found.contains(where: { $0.id == chosen.id }) else { return found }
        return [chosen] + found
    }

    func invalidate() {
        revision += 1
        result = .idle
    }

    func calculate(_ request: IPadE13StarterRequest) async {
        guard result != .calculating else { return }
        let current = revision
        result = .calculating
        do {
            let plan = try await service.calculate(request)
            if current == revision { result = .ready(plan) }
        } catch {
            guard current == revision else { return }
            if error as? IPadE13StarterServiceError == .noCellCount {
                result = .noCellCount
                return
            }
            result = switch APIError.unwrap(error)?.status {
            case 401, 403: .denied
            case 400, 422: .invalid
            default: .failed
            }
        }
    }
}
