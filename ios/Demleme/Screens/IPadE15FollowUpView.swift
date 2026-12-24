import PhotosUI
import SwiftUI
import UIKit

/// "Brew again", "add photo" and "make draft change" under the batch summary. The server checks each one.
struct IPadE15FollowUpView: View {
    private let summary: IPadE15BatchSummary
    private let batchStart: any BatchStartService
    @State private var store: IPadE15FollowUpStore
    @State private var photo: PhotosPickerItem?
    @State private var startsBatch = false

    init(followUp: IPadE15FollowUp, summary: IPadE15BatchSummary) {
        self.summary = summary
        batchStart = followUp.batchStart
        _store = State(initialValue: IPadE15FollowUpStore(service: followUp.service))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            if summary.recipeVersionID != nil {
                brewAgain
            }
            addPhoto
            if let recipeID = summary.recipeID, let versionID = summary.recipeVersionID {
                draftChange(recipeID: recipeID, versionID: versionID)
            }
            if let notice = store.notice {
                Text(notice.text())
                    .font(.footnote)
                    .foregroundStyle(notice.isError ? DemlemeColor.red : DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("e15.follow_up.notice")
            }
        }
        .sheet(isPresented: $startsBatch) { startSheet }
        .onChange(of: photo) { _, picked in
            guard let picked else { return }
            photo = nil
            Task { await upload(picked) }
        }
    }

    private var brewAgain: some View {
        Button {
            startsBatch = true
        } label: {
            label("ipad.e15.brew_again", systemImage: "arrow.clockwise")
        }
        .buttonStyle(.borderedProminent)
        .accessibilityIdentifier("e15.brew_again")
    }

    /// The title initializer: the label closure of `PhotosPicker` cannot read this view.
    private var addPhoto: some View {
        PhotosPicker(UiText.text("ipad.e15.add_photo"), selection: $photo, matching: .images)
            .buttonStyle(.bordered)
            .controlSize(.large)
            .disabled(store.isBusy)
            .accessibilityIdentifier("e15.add_photo")
    }

    private func draftChange(recipeID: String, versionID: String) -> some View {
        Button {
            Task { await store.makeDraft(recipeID: recipeID, fromVersionID: versionID) }
        } label: {
            label("ipad.e15.draft_change", systemImage: "square.and.pencil")
        }
        .buttonStyle(.bordered)
        .disabled(store.isBusy)
        .accessibilityIdentifier("e15.draft_change")
    }

    private func label(_ key: String, systemImage: String) -> some View {
        Label(UiText.text(key), systemImage: systemImage)
            .fixedSize(horizontal: false, vertical: true)
            .frame(minHeight: 44)
    }

    @ViewBuilder
    private var startSheet: some View {
        if let versionID = summary.recipeVersionID {
            NavigationStack {
                BatchStartScreen(recipeVersionID: versionID, service: batchStart)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(UiText.text("ipad.e15.close")) { startsBatch = false }
                        }
                    }
            }
        }
    }

    /// The server takes JPEG; a library photo can have another format.
    private func upload(_ item: PhotosPickerItem) async {
        let data = try? await item.loadTransferable(type: Data.self)
        let jpeg = data.flatMap { UIImage(data: $0)?.jpegData(compressionQuality: 0.8) }
        await store.addPhoto(jpeg, batchID: summary.batchID)
    }
}
