import SwiftUI

#Preview("E12 · phone · read-only · EN", traits: .fixedLayout(width: 393, height: 852)) {
    PhoneCompactScreen(
        presentation: PhoneCompactPresentation(
            screen: .e12,
            title: "Water and pH",
            sections: [
                PhoneCompactSection(
                    id: "profile",
                    title: "Profile",
                    fields: [
                        PhoneCompactField(id: "source", label: "Source", value: "Filtered water"),
                        PhoneCompactField(id: "ph", label: "Mash pH", value: "5.4")
                    ]
                )
            ],
            actions: [
                PhoneCompactAction(
                    id: "edit",
                    title: "Edit profile",
                    systemImage: "square.and.pencil",
                    capability: .runTool
                )
            ]
        ),
        onAction: { _ in }
    )
}

#Preview("E13 · phone · read-only · EN", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE13CompactView(provider: PhoneE13PreviewProvider())
    }
}

#Preview("E13 · phone · read-only · dark", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE13CompactView(provider: PhoneE13PreviewProvider())
    }
    .preferredColorScheme(.dark)
}

#Preview("E13 · phone · read-only · Dynamic Type 3", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE13CompactView(provider: PhoneE13PreviewProvider())
    }
    .dynamicTypeSize(.accessibility3)
}

#Preview("E15 · phone · short actions · dark", traits: .fixedLayout(width: 393, height: 852)) {
    PhoneCompactScreen(
        presentation: PhoneCompactPresentation(
            screen: .e15,
            title: "Batch summary",
            sections: [
                PhoneCompactSection(
                    id: "actuals",
                    title: "Plan and actual",
                    fields: [
                        PhoneCompactField(id: "og", label: "Original gravity", value: "1.052"),
                        PhoneCompactField(id: "volume", label: "Volume", value: "20.0 L")
                    ]
                )
            ],
            actions: [
                PhoneCompactAction(
                    id: "taste",
                    title: "Add tasting note",
                    systemImage: "wineglass",
                    capability: .addTastingNote
                ),
                PhoneCompactAction(
                    id: "calibration",
                    title: "Accept calibration",
                    systemImage: "gauge",
                    capability: .acceptCalibration
                )
            ]
        ),
        onAction: { _ in }
    )
    .preferredColorScheme(.dark)
}

#Preview("E19 · phone · Dynamic Type 3", traits: .fixedLayout(width: 393, height: 852)) {
    PhoneCompactScreen(
        presentation: PhoneCompactPresentation(
            screen: .e19,
            title: "Today",
            sections: [
                PhoneCompactSection(
                    id: "task",
                    title: "Next task",
                    fields: [
                        PhoneCompactField(id: "batch", label: "Batch", value: "Pale Ale 18"),
                        PhoneCompactField(id: "step", label: "Step", value: "Mash out")
                    ]
                )
            ],
            actions: [
                PhoneCompactAction(
                    id: "complete",
                    title: "Complete task",
                    systemImage: "checkmark.circle",
                    capability: .completeTodayTask
                ),
                PhoneCompactAction(
                    id: "edit",
                    title: "Edit Today",
                    systemImage: "slider.horizontal.3",
                    capability: .editToday
                )
            ]
        ),
        onAction: { _ in }
    )
    .dynamicTypeSize(.accessibility3)
}

private struct PhoneE13PreviewProvider: PhoneE13DataProviding {
    func mashProfiles() async throws -> [PhoneE13Profile] {
        [
            PhoneE13Profile(id: "single-infusion", name: "Single infusion, medium body", note: "Default ale profile"),
            PhoneE13Profile(id: "temperature-step", name: "Temperature step", note: nil)
        ]
    }

    func mashSteps(profileID: String) async throws -> [PhoneE13Step] {
        [
            PhoneE13Step(id: "mash-in", name: "Mash in", temperatureC: 66, durationMinutes: 60),
            PhoneE13Step(id: "mash-out", name: "Mash out", temperatureC: 76, durationMinutes: 10)
        ]
    }
}
