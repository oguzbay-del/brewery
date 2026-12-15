import Foundation
import Testing

@testable import Demleme

@MainActor
@Suite("E17 iPad ingredient detail store")
struct IPadE17IngredientDetailStoreTests {
    @Test("The store shows the ingredient from the server")
    func loaded() async {
        let ingredient = Self.sample
        let store = IPadE17IngredientDetailStore(
            service: StubService(reply: .ingredient(ingredient))
        )

        await store.load(id: ingredient.id)

        #expect(store.phase == .loaded(ingredient))
        #expect(store.isSaving == false)
    }

    @Test("An ingredient without a value gives the empty state")
    func empty() async {
        let ingredient = IPadE17Ingredient(
            id: "ing-2",
            name: "",
            subtitle: nil,
            fields: [],
            raw: Data("{}".utf8)
        )
        let store = IPadE17IngredientDetailStore(
            service: StubService(reply: .ingredient(ingredient))
        )

        await store.load(id: "ing-2")

        #expect(store.phase == .empty)
    }

    @Test("A transport error gives the failed state")
    func failed() async {
        let store = IPadE17IngredientDetailStore(service: StubService(reply: .offline))

        await store.load(id: "ing-3")

        if case .failed = store.phase {
            // The failed state is correct.
        } else {
            Issue.record("The store must show the failed state.")
        }
    }

    @Test("A missing workspace gives the permission state")
    func noWorkspace() async {
        let store = IPadE17IngredientDetailStore(service: StubService(reply: .noWorkspace))

        await store.load(id: "ing-4")

        #expect(store.phase == .permission(.noWorkspace))
    }

    @Test("A save sends the trimmed name and shows the server answer")
    func save() async {
        let stored = Self.sample
        let saved = IPadE17Ingredient(
            id: stored.id,
            name: "Vienna",
            subtitle: stored.subtitle,
            fields: stored.fields,
            raw: stored.raw
        )
        let service = RecordingService(stored: stored, saved: saved)
        let store = IPadE17IngredientDetailStore(service: service)

        await store.load(id: stored.id)
        await store.save(name: "  Vienna  ")

        let sent = await service.sent
        #expect(sent == ["Vienna"])
        #expect(store.phase == .loaded(saved))
        #expect(store.saveFailure == nil)
    }

    @Test("A save without a change sends no request")
    func saveWithoutChange() async {
        let service = RecordingService(stored: Self.sample, saved: Self.sample)
        let store = IPadE17IngredientDetailStore(service: service)

        await store.load(id: Self.sample.id)
        await store.save(name: "Munich")

        let sent = await service.sent
        #expect(sent.isEmpty)
    }

    @Test("A failed save keeps the loaded data")
    func saveFailure() async {
        let store = IPadE17IngredientDetailStore(
            service: FailingUpdateService(loaded: Self.sample)
        )

        await store.load(id: Self.sample.id)
        await store.save(name: "Vienna")

        #expect(store.saveFailure != nil)
        #expect(store.phase == .loaded(Self.sample))
        #expect(store.isSaving == false)
    }

    private static let sample = IPadE17Ingredient(
        id: "ing-1",
        name: "Munich",
        subtitle: "Malt",
        fields: [
            IPadE17IngredientField(
                key: "origin",
                label: "Origin",
                value: "Germany",
                unit: nil,
                isMeasure: false
            ),
            IPadE17IngredientField(
                key: "color_ebc",
                label: "Colour",
                value: "25",
                unit: "EBC",
                isMeasure: true
            ),
        ],
        raw: Data(
            #"{"id":"ing-1","name":"Munich","kind":"Malt","origin":"Germany","color_ebc":25,"unit":"EBC"}"#
                .utf8
        )
    )
}

private enum SampleError: Error, Sendable {
    case offline
}

private struct StubService: IPadE17IngredientDetailService {
    enum Reply: Sendable {
        case ingredient(IPadE17Ingredient)
        case noWorkspace
        case offline
    }

    let reply: Reply

    func ingredient(id: String) async throws -> IPadE17Ingredient {
        try value()
    }

    func update(_ ingredient: IPadE17Ingredient, name: String) async throws -> IPadE17Ingredient {
        try value()
    }

    private func value() throws -> IPadE17Ingredient {
        switch reply {
        case .ingredient(let ingredient):
            return ingredient
        case .noWorkspace:
            throw IPadE17IngredientDetailServiceError.noWorkspace
        case .offline:
            throw SampleError.offline
        }
    }
}

private struct FailingUpdateService: IPadE17IngredientDetailService {
    let loaded: IPadE17Ingredient

    func ingredient(id: String) async throws -> IPadE17Ingredient {
        loaded
    }

    func update(_ ingredient: IPadE17Ingredient, name: String) async throws -> IPadE17Ingredient {
        throw SampleError.offline
    }
}

private actor RecordingService: IPadE17IngredientDetailService {
    private(set) var sent: [String] = []
    private let stored: IPadE17Ingredient
    private let saved: IPadE17Ingredient

    init(stored: IPadE17Ingredient, saved: IPadE17Ingredient) {
        self.stored = stored
        self.saved = saved
    }

    func ingredient(id: String) async throws -> IPadE17Ingredient {
        stored
    }

    func update(_ ingredient: IPadE17Ingredient, name: String) async throws -> IPadE17Ingredient {
        sent.append(name)
        return saved
    }
}
