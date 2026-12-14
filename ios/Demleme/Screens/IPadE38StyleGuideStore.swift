import Observation

enum IPadStyleSide: String, Equatable, Sendable {
    case left
    case right
}

enum IPadE38StyleGuidePhase: Equatable, Sendable {
    case comparison
    case loading
    case guides([IPadStyleGuideSummary])
    case guide(IPadStyleGuideDetail)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

private enum IPadE38PickAction: Equatable, Sendable {
    case none
    case guides(IPadStyleSide)
    case guide(IPadStyleGuideSummary)
    case style(IPadStyleSummary)
}

@MainActor
@Observable
final class IPadE38StyleGuideStore {
    private(set) var phase: IPadE38StyleGuidePhase = .comparison
    private(set) var left: IPadStyleColumn?
    private(set) var right: IPadStyleColumn?
    private(set) var pendingSide: IPadStyleSide = .left

    @ObservationIgnored private let service: any IPadE38StyleGuideService
    @ObservationIgnored private let recipeID: String
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var guidesCache: [IPadStyleGuideSummary] = []
    @ObservationIgnored private var guideCache: IPadStyleGuideDetail?
    @ObservationIgnored private var lastAction: IPadE38PickAction = .none

    init(service: any IPadE38StyleGuideService, recipeID: String) {
        self.service = service
        self.recipeID = recipeID
    }

    func beginPick(side: IPadStyleSide) async {
        generation += 1
        let current = generation
        pendingSide = side
        guideCache = nil
        lastAction = .guides(side)
        phase = .loading
        do {
            let guides = try await service.styleGuides()
            try Task.checkCancellation()
            guard current == generation else { return }
            guidesCache = guides
            phase = .guides(guides)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func backToGuides() {
        generation += 1
        guideCache = nil
        lastAction = .guides(pendingSide)
        phase = .guides(guidesCache)
    }

    func cancelPick() {
        generation += 1
        guideCache = nil
        lastAction = .none
        phase = .comparison
    }

    func openGuide(_ summary: IPadStyleGuideSummary) async {
        generation += 1
        let current = generation
        lastAction = .guide(summary)
        phase = .loading
        do {
            async let detail = service.styleGuide(id: summary.id)
            async let styles = service.styles(guideID: summary.id)
            var merged = try await detail
            merged.styles = try await styles
            try Task.checkCancellation()
            guard current == generation else { return }
            guideCache = merged
            phase = .guide(merged)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func selectStyle(_ style: IPadStyleSummary) async {
        guard let guide = guideCache else { return }
        let selection = IPadStyleSelection(
            guideID: guide.id,
            guideTitle: guide.title,
            styleID: style.id,
            styleTitle: style.title
        )
        generation += 1
        let current = generation
        lastAction = .style(style)
        phase = .loading
        do {
            let fit = try await service.styleFit(recipeID: recipeID, styleID: style.id)
            try Task.checkCancellation()
            guard current == generation else { return }
            let column = IPadStyleColumn(selection: selection, fit: fit)
            switch pendingSide {
            case .left:
                left = column
            case .right:
                right = column
            }
            guideCache = nil
            phase = .comparison
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func clear(side: IPadStyleSide) {
        switch side {
        case .left:
            left = nil
        case .right:
            right = nil
        }
        lastAction = .none
        phase = .comparison
    }

    func retryLastAction() async {
        switch lastAction {
        case .none:
            phase = .comparison
        case let .guides(side):
            await beginPick(side: side)
        case let .guide(summary):
            await openGuide(summary)
        case let .style(style):
            await selectStyle(style)
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .comparison
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE38StyleGuideServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            phase = .permission(failure)
        case .unavailable, .request:
            phase = .failed(failure)
        }
    }
}
