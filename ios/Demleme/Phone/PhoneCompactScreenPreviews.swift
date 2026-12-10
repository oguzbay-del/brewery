import SwiftUI

private func phoneE16Presentation() -> PhoneCompactPresentation {
    PhoneCompactPresentation(
        screen: .e16,
        title: "Tools",
        sections: [
            PhoneCompactSection(
                id: "refractometer",
                title: "Refractometer",
                fields: [
                    PhoneCompactField(
                        id: "refractometer_result",
                        label: "Refractometer",
                        value: "1.012"
                    )
                ]
            ),
            PhoneCompactSection(
                id: "carbonation",
                title: "Carbonation",
                fields: [
                    PhoneCompactField(
                        id: "carbonation_result",
                        label: "Carbonation",
                        value: "2.4 volumes"
                    )
                ]
            ),
            PhoneCompactSection(
                id: "dilution",
                title: "Dilution",
                fields: [
                    PhoneCompactField(
                        id: "dilution_result",
                        label: "Dilution",
                        value: "18.4 L"
                    )
                ]
            ),
            PhoneCompactSection(
                id: "gravity",
                title: "Unit converter",
                fields: [
                    PhoneCompactField(
                        id: "gravity_result",
                        label: "Unit converter",
                        value: "12.0 °P"
                    )
                ]
            )
        ],
        actions: []
    )
}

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

#Preview("E16 · phone · tools · EN", traits: .fixedLayout(width: 393, height: 852)) {
    PhoneCompactScreen(
        presentation: phoneE16Presentation(),
        onToolRequest: { _ in },
        onAction: { _ in }
    )
}

#Preview("E16 · phone · tools · dark", traits: .fixedLayout(width: 393, height: 852)) {
    PhoneCompactScreen(
        presentation: phoneE16Presentation(),
        onToolRequest: { _ in },
        onAction: { _ in }
    )
    .preferredColorScheme(.dark)
}

#Preview("E16 · phone · tools · Dynamic Type 3", traits: .fixedLayout(width: 393, height: 852)) {
    PhoneCompactScreen(
        presentation: phoneE16Presentation(),
        onToolRequest: { _ in },
        onAction: { _ in }
    )
    .dynamicTypeSize(.accessibility3)
}
