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

    /// `nil` when a necessary field is empty or not a number.
    func request(locale: Locale = .current) -> IPadE13StarterRequest? {
        guard !yeastID.isEmpty,
              let count = Int(packs.trimmingCharacters(in: .whitespaces)), count >= 0,
              let volumeL = DailyInput.positiveNumber(volume, locale: locale),
              let ogSG = DailyInput.number(og), ogSG > 0,
              let target = DailyInput.positiveNumber(targetCells, locale: locale)
        else { return nil }
        return IPadE13StarterRequest(
            yeastID: yeastID,
            packs: count,
            packagedOn: Self.day(packagedOn),
            method: method,
            volumeL: volumeL,
            ogSG: ogSG,
            targetCellsBillion: target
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

    init(service: any IPadE13StarterService) {
        self.service = service
    }

    func loadYeasts() async {
        yeasts = .loading
        do {
            yeasts = .ready(try await service.yeasts())
        } catch {
            let status = APIError.unwrap(error)?.status
            yeasts = status == 401 || status == 403 ? .denied : .failed
        }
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
            result = switch APIError.unwrap(error)?.status {
            case 401, 403: .denied
            case 400, 422: .invalid
            default: .failed
            }
        }
    }
}
