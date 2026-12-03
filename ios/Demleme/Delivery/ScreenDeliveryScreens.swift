import SwiftUI

struct WaterProfileDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        api: APIClient,
        workspaceID: String,
        labels: ScreenDeliveryLabels,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(
            service: LiveScreenDeliveryService(api: api, workspaceID: workspaceID, source: .waterProfiles)
        ))
        self.labels = labels
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: .water,
            access: access,
            onSelect: onSelect
        )
    }
}

struct MashProfileDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        api: APIClient,
        workspaceID: String,
        labels: ScreenDeliveryLabels,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(
            service: LiveScreenDeliveryService(api: api, workspaceID: workspaceID, source: .mashProfiles)
        ))
        self.labels = labels
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: .mash,
            access: access,
            onSelect: onSelect
        )
    }
}

struct ImportMappingDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        api: APIClient,
        workspaceID: String,
        importID: String,
        labels: ScreenDeliveryLabels,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(
            service: LiveScreenDeliveryService(
                api: api,
                workspaceID: workspaceID,
                source: .importPreview(id: importID)
            )
        ))
        self.labels = labels
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: .importMapping,
            access: access,
            onSelect: onSelect
        )
    }
}

struct BatchSummaryDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        api: APIClient,
        workspaceID: String,
        batchID: String,
        labels: ScreenDeliveryLabels,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(
            service: LiveScreenDeliveryService(
                api: api,
                workspaceID: workspaceID,
                source: .batchSummary(id: batchID)
            )
        ))
        self.labels = labels
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: .batchSummary,
            access: access,
            onSelect: onSelect
        )
    }
}

struct IngredientDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        api: APIClient,
        workspaceID: String,
        labels: ScreenDeliveryLabels,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(
            service: LiveScreenDeliveryService(api: api, workspaceID: workspaceID, source: .ingredients)
        ))
        self.labels = labels
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: .ingredient,
            access: access,
            onSelect: onSelect
        )
    }
}

struct RecipeComparisonDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        api: APIClient,
        workspaceID: String,
        leftVersionID: String,
        rightVersionID: String,
        labels: ScreenDeliveryLabels,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(
            service: LiveScreenDeliveryService(
                api: api,
                workspaceID: workspaceID,
                source: .recipeComparison(leftID: leftVersionID, rightID: rightVersionID)
            )
        ))
        self.labels = labels
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: .comparison,
            access: access,
            onSelect: onSelect
        )
    }
}

struct HostedScreenDeliveryScreen: View {
    @State private var store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let presentation: ScreenDeliveryPresentation
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    init(
        service: any ScreenDeliveryService,
        labels: ScreenDeliveryLabels,
        presentation: ScreenDeliveryPresentation,
        access: ScreenDeliveryAccess = .allowed,
        onSelect: @escaping (ScreenDeliveryRecord) -> Void = { _ in }
    ) {
        _store = State(initialValue: ScreenDeliveryStore(service: service))
        self.labels = labels
        self.presentation = presentation
        self.access = access
        self.onSelect = onSelect
    }

    var body: some View {
        ScreenDeliveryView(
            store: store,
            labels: labels,
            presentation: presentation,
            access: access,
            onSelect: onSelect
        )
    }
}
