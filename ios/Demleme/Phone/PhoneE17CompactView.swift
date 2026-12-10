import SwiftUI

struct PhoneE17Ingredient: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
}

struct PhoneE17Field: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let value: String
}

struct PhoneE17Detail: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let fields: [PhoneE17Field]
}

/// Data source for the E17 ingredient library.
/// The app provides the adapter for the generated client operations `ingredient_list` and `ingredient_get`.
protocol PhoneE17IngredientLoading: Sendable {
    func listIngredients() async throws -> [PhoneE17Ingredient]
    func ingredient(id: String) async throws -> PhoneE17Detail
}

enum PhoneE17ListState: Equatable {
    case loading
    case loaded([PhoneE17Ingredient])
    case empty
    case failed(String)
}

enum PhoneE17DetailState: Equatable {
    case loading
    case loaded(PhoneE17Detail)
    case failed(String)
}

/// Read-only iPhone view for the E17 ingredient library.
/// The view shows the ingredient list and the detail page.
/// It shows no edit or create action and it does no calculation.
struct PhoneE17CompactView: View {
    let loader: PhoneE17IngredientLoading

    @State private var state: PhoneE17ListState = .loading

    var body: some View {
        List {
            content
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Ingredients")
        .accessibilityIdentifier("phone.e17.screen")
        .task { await load() }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .loading:
            ProgressView()
                .accessibilityIdentifier("phone.e17.list.loading")
        case .empty:
            Text("No ingredients")
                .foregroundStyle(.secondary)
                .accessibilityIdentifier("phone.e17.list.empty")
        case .failed(let message):
            VStack(alignment: .leading, spacing: 8) {
                Text("Could not load ingredients")
                    .font(.headline)
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                Button("Retry") {
                    Task { await load() }
                }
                .accessibilityIdentifier("phone.e17.list.retry")
            }
            .accessibilityIdentifier("phone.e17.list.error")
        case .loaded(let ingredients):
            ForEach(ingredients) { ingredient in
                NavigationLink {
                    PhoneE17DetailView(loader: loader, ingredient: ingredient)
                } label: {
                    Text(ingredient.name)
                }
                .accessibilityIdentifier("phone.e17.list.item.\(ingredient.id)")
            }
        }
    }

    @MainActor
    private func load() async {
        state = .loading
        do {
            let ingredients = try await loader.listIngredients()
            state = ingredients.isEmpty ? .empty : .loaded(ingredients)
        } catch {
            state = .failed(error.localizedDescription)
        }
    }
}

/// Read-only detail page for one E17 ingredient.
/// The view shows the fields that the server returns. It does no calculation.
struct PhoneE17DetailView: View {
    let loader: PhoneE17IngredientLoading
    let ingredient: PhoneE17Ingredient

    @State private var state: PhoneE17DetailState = .loading

    var body: some View {
        Group {
            switch state {
            case .loading:
                ProgressView()
                    .accessibilityIdentifier("phone.e17.detail.loading")
            case .failed(let message):
                VStack(alignment: .leading, spacing: 8) {
                    Text("Could not load ingredient")
                        .font(.headline)
                    Text(message)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    Button("Retry") {
                        Task { await load() }
                    }
                    .accessibilityIdentifier("phone.e17.detail.retry")
                }
                .padding()
                .accessibilityIdentifier("phone.e17.detail.error")
            case .loaded(let detail):
                List {
                    Section {
                        ForEach(detail.fields) { field in
                            LabeledContent(field.label) {
                                Text(field.value)
                                    .multilineTextAlignment(.trailing)
                            }
                            .accessibilityIdentifier("phone.e17.detail.field.\(field.id)")
                        }
                    }
                }
                .listStyle(.insetGrouped)
                .accessibilityIdentifier("phone.e17.detail.screen")
            }
        }
        .navigationTitle(ingredient.name)
        .task { await load() }
    }

    @MainActor
    private func load() async {
        state = .loading
        do {
            state = .loaded(try await loader.ingredient(id: ingredient.id))
        } catch {
            state = .failed(error.localizedDescription)
        }
    }
}
