import SwiftUI

/// The active step: its name, place, actual times and the start and finish controls.
/// `large` gives the iPhone layout with large controls for wet hands.
struct BrewDayActiveStepCard: View {
    let store: BrewDayStore
    let large: Bool
    /// Opens the reading entry. Only the iPhone sets it; the iPad shows the entry on the screen.
    var onAddReading: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            if let step = store.currentStep {
                header(step)
                if step.stepStatus == .running {
                    BrewDayTimerPanel(store: store, large: large)
                }
                times(step)
                if step.stepStatus == .running {
                    BrewDayTimerControls(store: store, controlHeight: controlHeight)
                }
                if let onAddReading {
                    Button(action: onAddReading) {
                        Label(BrewDayText.openReading, systemImage: "square.and.pencil")
                            .frame(maxWidth: .infinity, minHeight: controlHeight)
                    }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("brew_day.open_reading")
                }
                controls(step)
                if let next = store.nextStep {
                    Text("\(BrewDayText.nextStep): \(next.name)")
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("brew_day.next_step")
                }
            } else {
                Label(UiText.text("batches.brew_day_status_done"), systemImage: "checkmark.seal")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label)
                    .accessibilityIdentifier("brew_day.all_done")
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg))
        .accessibilityIdentifier("brew_day.active_step")
    }

    private func header(_ step: BrewDayStep) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack {
                Text(BrewDayText.activeStep.uppercased())
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label2)
                Spacer()
                if let number = store.currentStepNumber {
                    Text("\(number)/\(store.steps.count)")
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            Text(step.name)
                .font(large ? .largeTitle.weight(.bold) : .title2.weight(.bold))
                .foregroundStyle(DemlemeColor.label)
            Text(BrewDayText.status(step))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func times(_ step: BrewDayStep) -> some View {
        if let start = step.actualStartAt {
            LabeledContent(BrewDayText.actualStart) {
                Text(start, style: .time)
            }
            .font(.subheadline)
        }
    }

    private func controls(_ step: BrewDayStep) -> some View {
        HStack(spacing: DemlemeMetric.space3) {
            if step.stepStatus == .pending {
                Button {
                    Task { await store.start(step) }
                } label: {
                    Text(BrewDayText.start).frame(maxWidth: .infinity, minHeight: controlHeight)
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("brew_day.start")
            }
            Button {
                Task { await store.finish(step) }
            } label: {
                Text(BrewDayText.finish).frame(maxWidth: .infinity, minHeight: controlHeight)
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("brew_day.finish")
        }
        .disabled(store.isBusy)
    }

    private var controlHeight: CGFloat {
        large ? DemlemeMetric.controlHeight * 1.5 : DemlemeMetric.controlHeight
    }
}

/// Reading entry (temperature, gravity, volume, pH) and the readings entered on this screen.
struct BrewDayReadingsCard: View {
    let store: BrewDayStore
    @State private var kind: BrewDayMeasurementKind = .temperature
    @State private var value = ""
    @FocusState private var valueFocused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(BrewDayText.readings)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            Picker(BrewDayText.readingKind, selection: $kind) {
                ForEach(BrewDayMeasurementKind.allCases) { item in
                    Text(BrewDayText.kind(item)).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("brew_day.reading_kind")
            HStack(spacing: DemlemeMetric.space3) {
                TextField(BrewDayText.readingValue, text: $value)
                    .keyboardType(.decimalPad)
                    .textFieldStyle(.roundedBorder)
                    .focused($valueFocused)
                    .frame(minHeight: DemlemeMetric.controlHeight)
                    .accessibilityIdentifier("brew_day.reading_value")
                Text(BrewDayText.unit(kind))
                    .foregroundStyle(DemlemeColor.label2)
                Button(BrewDayText.addReading) {
                    Task { await submit() }
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(value.isEmpty)
                .accessibilityIdentifier("brew_day.reading_submit")
            }
            ForEach(store.recorded) { reading in
                row(reading)
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg))
        .accessibilityIdentifier("brew_day.readings")
    }

    private func row(_ reading: BrewDayMeasurement) -> some View {
        HStack {
            Text(BrewDayText.kind(reading.kind))
                .foregroundStyle(DemlemeColor.label)
            Spacer()
            Text(Self.value(reading))
                .monospacedDigit()
                .foregroundStyle(DemlemeColor.label)
            if store.rejected.contains(reading.id) {
                Label(BrewDayText.rejectedMark, systemImage: "exclamationmark.triangle")
                    .foregroundStyle(DemlemeColor.label)
            } else if store.isPending(reading) {
                Image(systemName: "icloud.slash")
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityLabel(BrewDayText.pendingMark)
            }
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("brew_day.reading.\(reading.id)")
    }

    static func value(_ reading: BrewDayMeasurement) -> String {
        let number = reading.value.formatted(.number.precision(.fractionLength(0 ... 3)))
        return "\(number)\u{00A0}\(BrewDayText.unit(reading.kind))"
    }

    private func submit() async {
        if await store.record(kind, text: value) {
            value = ""
            valueFocused = false
        }
    }
}
