import SwiftUI

struct PhoneE12Profile: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let fields: [PhoneE12Field]
}

struct PhoneE12Field: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let value: String
}

/// Data source of the E12 water profiles: `water_profiles_list` and `water_profiles_get`.
protocol PhoneE12WaterLoading: Sendable {
    func profiles() async throws -> [PhoneE12Profile]
    func profile(id: String) async throws -> PhoneE12Profile
}

/// E12 on the iPhone. The fields are the server values. The loader does no water chemistry.
struct LivePhoneE12Loader: PhoneE12WaterLoading {
    let api: APIClient
    let workspace: WorkspaceResolver

    /// The profile fields that the detail page shows, in this order.
    /// Each catalog key is `water_profiles.<label>`.
    static let detailFields: [(key: String, label: String)] = [
        ("kind", "kind"),
        ("calcium_mg_l", "calcium"),
        ("magnesium_mg_l", "magnesium"),
        ("sodium_mg_l", "sodium"),
        ("chloride_mg_l", "chloride"),
        ("sulfate_mg_l", "sulfate"),
        ("bicarbonate_mg_l", "bicarbonate"),
        ("alkalinity_mg_l", "alkalinity"),
        ("ph", "ph"),
        ("notes", "notes"),
    ]

    func profiles() async throws -> [PhoneE12Profile] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        var query = Operations.water_profiles_list.Input.Query()
        query.limit = 200
        let requestQuery = query
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.water_profiles_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try PhoneLiveRead.items(data).compactMap { Self.profile($0) }
    }

    func profile(id: String) async throws -> PhoneE12Profile {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.water_profiles_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let object = try PhoneLiveRead.object(data)
        guard let loaded = Self.profile(object) else {
            throw PhoneLiveAdapterError.unreadableResponse
        }
        return loaded
    }

    /// Builds one profile from its JSON. A missing or empty value is skipped.
    static func profile(_ object: [String: Any], locale: KatalogLocale = .device) -> PhoneE12Profile? {
        guard let id = object["id"] as? String else { return nil }
        let fields = detailFields.compactMap { field -> PhoneE12Field? in
            guard let value = PhoneLiveRead.text(object[field.key]) else { return nil }
            let shown = field.key == "kind"
                ? UiText.text("water_profiles.\(value)", locale: locale, fallback: value)
                : value
            let label = UiText.text("water_profiles.\(field.label)", locale: locale, fallback: field.label)
            return PhoneE12Field(id: field.key, label: label, value: shown)
        }
        return PhoneE12Profile(id: id, name: object["name"] as? String ?? id, fields: fields)
    }
}

/// Text of the load failure. The server decides the permission.
private func phoneE12Failure(_ error: any Error) -> String {
    UiText.text(APIError.unwrap(error)?.status == 403 ? "water_profiles.denied" : "water_profiles.load_error")
}

private enum PhoneE12State<Value: Equatable & Sendable>: Equatable {
    case loading
    case loaded(Value)
    case failed(String)
}

private struct PhoneE12Failure: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        Callout(
            tone: .error,
            title: message,
            action: CalloutAction(title: UiText.text("water_profiles.retry"), handler: retry)
        )
        .accessibilityIdentifier("phone.e12.error")
    }
}

/// Read-only iPhone view of the E12 water profiles (`pane-wa`): the list and the detail page.
/// It shows no create or edit action (plan › iPhone kapsamı).
struct PhoneE12CompactView: View {
    let loader: any PhoneE12WaterLoading

    @State private var state: PhoneE12State<[PhoneE12Profile]> = .loading
    @State private var attempt = 0

    var body: some View {
        List {
            content
        }
        .listStyle(.insetGrouped)
        .navigationTitle(UiText.text("water_profiles.title"))
        .accessibilityIdentifier("phone.e12.screen")
        .task(id: attempt) { await load() }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .loading:
            ProgressView(UiText.text("water_profiles.loading"))
                .accessibilityIdentifier("phone.e12.loading")
        case let .failed(message):
            PhoneE12Failure(message: message) { attempt += 1 }
        case let .loaded(profiles):
            if profiles.isEmpty {
                Text(UiText.text("water_profiles.empty"))
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("phone.e12.empty")
            } else {
                ForEach(profiles) { profile in
                    NavigationLink {
                        PhoneE12DetailView(loader: loader, profile: profile)
                    } label: {
                        Text(profile.name)
                    }
                    .accessibilityIdentifier("phone.e12.item.\(profile.id)")
                }
            }
        }
    }

    private func load() async {
        state = .loading
        do {
            state = .loaded(try await loader.profiles())
        } catch is CancellationError {
            return
        } catch {
            state = .failed(phoneE12Failure(error))
        }
    }
}

/// One water profile with the server values.
struct PhoneE12DetailView: View {
    let loader: any PhoneE12WaterLoading
    let profile: PhoneE12Profile

    @State private var state: PhoneE12State<PhoneE12Profile> = .loading
    @State private var attempt = 0

    var body: some View {
        List {
            switch state {
            case .loading:
                ProgressView(UiText.text("water_profiles.loading"))
            case let .failed(message):
                PhoneE12Failure(message: message) { attempt += 1 }
            case let .loaded(detail):
                ForEach(detail.fields) { field in
                    LabeledContent(field.label) {
                        Text(field.value)
                            .multilineTextAlignment(.trailing)
                    }
                    .accessibilityIdentifier("phone.e12.field.\(field.id)")
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(profile.name)
        .accessibilityIdentifier("phone.e12.detail")
        .task(id: attempt) { await load() }
    }

    private func load() async {
        state = .loading
        do {
            state = .loaded(try await loader.profile(id: profile.id))
        } catch is CancellationError {
            return
        } catch {
            state = .failed(phoneE12Failure(error))
        }
    }
}
