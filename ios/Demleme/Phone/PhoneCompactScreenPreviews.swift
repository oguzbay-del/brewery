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

private struct PreviewPhoneE12Loader: PhoneE12WaterLoading {
    private let sample = PhoneE12Profile(
        id: "w1",
        name: "Tap water",
        fields: [PhoneE12Field(id: "calcium_mg_l", label: "Calcium (mg/L)", value: "40")]
    )

    func profiles() async throws -> [PhoneE12Profile] { [sample] }

    func profile(id _: String) async throws -> PhoneE12Profile { sample }
}

#Preview("E12 · phone · profile list · EN · dark · accessibility 3") {
    NavigationStack {
        PhoneE12CompactView(loader: PreviewPhoneE12Loader())
    }
    .preferredColorScheme(.dark)
    .dynamicTypeSize(.accessibility3)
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

private struct PhoneE17PreviewLoader: PhoneE17IngredientLoading {
    let ingredients: [PhoneE17Ingredient]
    let details: [String: PhoneE17Detail]

    func listIngredients() async throws -> [PhoneE17Ingredient] {
        ingredients
    }

    func ingredient(id: String) async throws -> PhoneE17Detail {
        if let detail = details[id] { return detail }
        return PhoneE17Detail(id: id, name: id, fields: [])
    }
}

private let phoneE17PreviewLoader = PhoneE17PreviewLoader(
    ingredients: [
        PhoneE17Ingredient(id: "ing-1", name: "Pilsner malt"),
        PhoneE17Ingredient(id: "ing-2", name: "Cascade hops")
    ],
    details: [
        "ing-1": PhoneE17Detail(
            id: "ing-1",
            name: "Pilsner malt",
            fields: [
                PhoneE17Field(id: "category", label: "Category", value: "Malt"),
                PhoneE17Field(id: "color", label: "Color", value: "1.8 SRM")
            ]
        ),
        "ing-2": PhoneE17Detail(
            id: "ing-2",
            name: "Cascade hops",
            fields: [
                PhoneE17Field(id: "category", label: "Category", value: "Hops"),
                PhoneE17Field(id: "alpha", label: "Alpha acid", value: "5.5%")
            ]
        )
    ]
)

#Preview("E17 · phone · list · EN", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE17CompactView(loader: phoneE17PreviewLoader)
    }
}

#Preview("E17 · phone · detail · EN", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE17DetailView(
            loader: phoneE17PreviewLoader,
            ingredient: PhoneE17Ingredient(id: "ing-1", name: "Pilsner malt")
        )
    }
}

#Preview("E17 · phone · detail · dark", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE17DetailView(
            loader: phoneE17PreviewLoader,
            ingredient: PhoneE17Ingredient(id: "ing-1", name: "Pilsner malt")
        )
    }
    .preferredColorScheme(.dark)
}

#Preview("E17 · phone · detail · Dynamic Type 3", traits: .fixedLayout(width: 393, height: 852)) {
    NavigationStack {
        PhoneE17DetailView(
            loader: phoneE17PreviewLoader,
            ingredient: PhoneE17Ingredient(id: "ing-2", name: "Cascade hops")
        )
    }

    .dynamicTypeSize(.accessibility3)
}
