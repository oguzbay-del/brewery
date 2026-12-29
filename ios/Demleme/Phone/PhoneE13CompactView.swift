import Foundation
import SwiftUI

/// A mash profile for the read-only E13 iPhone screen.
struct PhoneE13Profile: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let note: String?
}

/// A mash step for the read-only E13 iPhone screen.
struct PhoneE13Step: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let temperatureC: Double
    let durationMinutes: Int
}

enum PhoneE13LoadState: Equatable {
    case idle
    case loading
    case loaded
    case failed(String)
}

/// Supplies E13 data. The live implementation maps the generated
/// `mash_profiles_list` and `mash_profiles_get` operations.
protocol PhoneE13DataProviding: Sendable {
    func mashProfiles() async throws -> [PhoneE13Profile]
    func mashSteps(profileID: String) async throws -> [PhoneE13Step]
}

/// Read-only mash profile and mash step view for the iPhone.
///
/// The view shows server data only. It does not calculate mash values.
/// The yeast starter is out of scope here (see #1008).
struct PhoneE13CompactView: View {
    let provider: PhoneE13DataProviding

    @State private var profiles: [PhoneE13Profile] = []
    @State private var steps: [PhoneE13Step] = []
    @State private var selectedProfileID: String?
    @State private var state: PhoneE13LoadState = .idle

    private let rootID = "phone.e13"

    init(provider: PhoneE13DataProviding = LivePhoneE13Provider()) {
        self.provider = provider
    }

    var body: some View {
        List {
            content
        }
        .listStyle(.insetGrouped)
        .navigationTitle(UiText.text("phone_more.title_e13"))
        .accessibilityIdentifier("\(rootID).screen")
        .task { await loadIfNeeded() }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .idle, .loading:
            ProgressView(UiText.text("daily.loading"))
                .accessibilityIdentifier("\(rootID).loading")
        case .failed(let message):
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text(message)
                    .font(.headline)
            }
            .accessibilityIdentifier("\(rootID).error")
        case .loaded:
            profilesSection
            stepsSection
        }
    }

    private var profilesSection: some View {
        Section(UiText.text("mash_profiles.profiles")) {
            if profiles.isEmpty {
                Text(UiText.text("mash_profiles.empty"))
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("\(rootID).profiles.empty")
            } else {
                ForEach(profiles) { profile in
                    Button {
                        Task { await select(profile) }
                    } label: {
                        profileRow(for: profile)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("\(rootID).profile.\(profile.id)")
                }
            }
        }
    }

    private func profileRow(for profile: PhoneE13Profile) -> some View {
        HStack(spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text(profile.name)
                if let note = profile.note, !note.isEmpty {
                    Text(note)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            Spacer(minLength: 0)
            if profile.id == selectedProfileID {
                Image(systemName: "checkmark")
                    .accessibilityHidden(true)
            }
        }
    }

    private var stepsSection: some View {
        Section(UiText.text("mash_profiles.steps")) {
            if steps.isEmpty {
                Text(UiText.text("mash_profiles.no_steps"))
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("\(rootID).steps.empty")
            } else {
                ForEach(steps) { step in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                        Text(step.name)
                            .font(.headline)
                        LabeledContent(
                            UiText.text("mash_profiles.temperature"),
                            value: temperatureText(step.temperatureC)
                        )
                        LabeledContent(UiText.text("mash_profiles.duration"), value: durationText(step.durationMinutes))
                    }
                    .accessibilityIdentifier("\(rootID).step.\(step.id)")
                }
            }
        }
    }

    // Display formatting only. No mash calculation runs on the client.
    private func temperatureText(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0...1))) + " °C"
    }

    private func durationText(_ minutes: Int) -> String {
        UiText.quantity(Double(minutes), unitCode: "min")
    }

    private func loadIfNeeded() async {
        guard state == .idle else { return }
        await load()
    }

    private func load() async {
        state = .loading
        do {
            let loaded = try await provider.mashProfiles()
            profiles = loaded
            if let first = loaded.first {
                selectedProfileID = first.id
                steps = try await provider.mashSteps(profileID: first.id)
            } else {
                selectedProfileID = nil
                steps = []
            }
            state = .loaded
        } catch {
            state = .failed(LoadFailureText.message(error, errorKey: "mash_profiles.error"))
        }
    }

    private func select(_ profile: PhoneE13Profile) async {
        guard profile.id != selectedProfileID else { return }
        selectedProfileID = profile.id
        do {
            steps = try await provider.mashSteps(profileID: profile.id)
            state = .loaded
        } catch {
            steps = []
            state = .failed(LoadFailureText.message(error, errorKey: "mash_profiles.error"))
        }
    }
}

/// Live provider. It maps the generated `mash_profiles_list` and
/// `mash_profiles_get` operations. The view only shows the returned data.
struct LivePhoneE13Provider: PhoneE13DataProviding {
    private let makeClient: @Sendable () throws -> APIClient

    /// Uses the production client: base URL from `Info.plist`, `URLSession` transport.
    init() {
        self.init(makeClient: { try APIClient() })
    }

    /// Uses a caller-supplied client, for example a client with a test transport.
    init(client: APIClient) {
        self.init(makeClient: { client })
    }

    init(makeClient: @escaping @Sendable () throws -> APIClient) {
        self.makeClient = makeClient
    }

    func mashProfiles() async throws -> [PhoneE13Profile] {
        let api = try makeClient()
        let workspaceID = try await requiredWorkspaceID(api)
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.mash_profiles_list(
                .init(path: .init(workspace_id: workspaceID), query: .init())
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let page: PhoneE13ProfilePageDTO = try Self.decode(capture)
        return page.items.map { PhoneE13Profile(id: $0.id, name: $0.name, note: $0.notes) }
    }

    func mashSteps(profileID: String) async throws -> [PhoneE13Step] {
        let api = try makeClient()
        let workspaceID = try await requiredWorkspaceID(api)
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.mash_profiles_get(
                .init(path: .init(workspace_id: workspaceID, id: profileID))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let profile: PhoneE13ProfileDTO = try Self.decode(capture)
        return (profile.steps ?? []).enumerated().map { index, step in
            PhoneE13Step(
                id: "\(profileID)-\(index)",
                name: step.name ?? step.kind,
                temperatureC: step.tempC,
                durationMinutes: Int(step.timeMin.rounded())
            )
        }
    }

    private func requiredWorkspaceID(_ api: APIClient) async throws -> String {
        guard let id = try await WorkspaceResolver(api: api).workspaceID() else {
            throw PhoneDeliveryServiceError.noWorkspace
        }
        return id
    }

    private static func decode<Value: Decodable>(_ capture: APIResponseCapture) throws -> Value {
        guard let data = capture.data else {
            throw PhoneDeliveryServiceError.unreadableResponse
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(Value.self, from: data)
    }
}

private struct PhoneE13ProfilePageDTO: Decodable {
    let items: [PhoneE13ProfileDTO]
}

private struct PhoneE13ProfileDTO: Decodable {
    let id: String
    let name: String
    let notes: String?
    let steps: [PhoneE13StepDTO]?
}

private struct PhoneE13StepDTO: Decodable {
    let kind: String
    let name: String?
    let tempC: Double
    let timeMin: Double
}
