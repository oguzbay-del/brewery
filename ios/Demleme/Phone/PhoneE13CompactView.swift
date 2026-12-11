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
        .navigationTitle("Mash profile")
        .accessibilityIdentifier("\(rootID).screen")
        .task { await loadIfNeeded() }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .idle, .loading:
            ProgressView()
                .accessibilityIdentifier("\(rootID).loading")
        case .failed(let message):
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text("Could not load the mash profiles.")
                    .font(.headline)
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .accessibilityIdentifier("\(rootID).error")
        case .loaded:
            profilesSection
            stepsSection
        }
    }

    private var profilesSection: some View {
        Section("Mash profiles") {
            if profiles.isEmpty {
                Text("No mash profile.")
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
        Section("Mash steps") {
            if steps.isEmpty {
                Text("No mash step.")
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("\(rootID).steps.empty")
            } else {
                ForEach(steps) { step in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                        Text(step.name)
                            .font(.headline)
                        LabeledContent("Temperature", value: temperatureText(step.temperatureC))
                        LabeledContent("Duration", value: durationText(step.durationMinutes))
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
        "\(minutes) min"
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
            state = .failed(error.localizedDescription)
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
            state = .failed(error.localizedDescription)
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
        let profiles = try await api.client.mashProfilesList()
        return profiles.map { profile in
            PhoneE13Profile(id: profile.id, name: profile.name, note: nil)
        }
    }

    func mashSteps(profileID: String) async throws -> [PhoneE13Step] {
        let api = try makeClient()
        let profile = try await api.client.mashProfilesGet(id: profileID)
        return profile.steps.map { step in
            PhoneE13Step(
                id: step.id,
                name: step.name,
                temperatureC: step.temperatureC,
                durationMinutes: step.durationMinutes
            )
        }
    }
}
