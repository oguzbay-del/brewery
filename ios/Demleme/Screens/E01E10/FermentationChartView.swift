import Charts
import SwiftUI

/// Text of the E06 fermentation chart (T3.19).
enum FermentationChartText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let values: [String: (tr: String, en: String)] = [
            "title": ("Yoğunluk ve sıcaklık", "Gravity and temperature"),
            "range": ("Zaman aralığı", "Time range"),
            "day": ("Gün", "Day"),
            "week": ("Hafta", "Week"),
            "month": ("Ay", "Month"),
            "all": ("Tümü", "All"),
            "gravity": ("Yoğunluk (SG)", "Gravity (SG)"),
            "temperature": ("Sıcaklık (°C)", "Temperature (°C)"),
            "time": ("Zaman", "Time"),
            "target": ("Profil hedefi", "Profile target"),
            "no_data": (
                "Henüz yoğunluk veya sıcaklık ölçümü yok.",
                "No gravity or temperature measurement yet."
            ),
            "target_missing": (
                "Tarif sürümünde fermantasyon profili yok. Grafik hedef göstermiyor.",
                "The recipe version has no fermentation profile. The chart shows no target."
            ),
            "target_unavailable": (
                "Fermantasyon profili yüklenemedi. Grafik hedef göstermiyor.",
                "The fermentation profile could not be loaded. The chart shows no target."
            ),
            "latest_gravity": ("Son yoğunluk {value}.", "Latest gravity {value}."),
            "latest_temperature": ("Son sıcaklık {value} °C.", "Latest temperature {value} °C."),
            "no_gravity": ("Yoğunluk ölçümü yok.", "No gravity reading."),
            "no_temperature": ("Sıcaklık ölçümü yok.", "No temperature reading."),
            "count": ("Bu aralıkta {count} ölçüm.", "{count} readings in this range."),
        ]
        let value = values[key] ?? (tr: key, en: key)
        return IPadText.localized("ipad.e06.chart.\(key)", tr: value.tr, en: value.en, locale: locale)
    }

    static func rangeLabel(_ range: FermentationChartRange) -> String {
        text(range.rawValue)
    }

    static func gravity(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(3)))
    }

    static func temperature(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0 ... 1)))
    }

    /// Text summary of the visible readings for VoiceOver and for all readers.
    static func summary(_ data: FermentationChartData, range: FermentationChartRange) -> String {
        let visible = data.visiblePoints(in: range)
        let gravity = visible.last { $0.series == .gravity }
        let temperature = visible.last { $0.series == .temperature }
        let gravityText = gravity.map {
            text("latest_gravity").replacingOccurrences(of: "{value}", with: Self.gravity($0.value))
        } ?? text("no_gravity")
        let temperatureText = temperature.map {
            text("latest_temperature").replacingOccurrences(of: "{value}", with: Self.temperature($0.value))
        } ?? text("no_temperature")
        return [
            gravityText,
            temperatureText,
            text("count").replacingOccurrences(of: "{count}", with: String(visible.count)),
        ].joined(separator: " ")
    }
}

/// Gravity and temperature over time with the profile target band (E06, `pane-fe`).
/// Gravity and temperature have their own chart, on one shared time axis.
struct FermentationChartView: View {
    let data: FermentationChartData
    @State private var range: FermentationChartRange = .all

    private var gravity: [FermentationChartPoint] {
        data.visiblePoints(in: range).filter { $0.series == .gravity }
    }

    private var temperature: [FermentationChartPoint] {
        data.visiblePoints(in: range).filter { $0.series == .temperature }
    }

    private var targets: [FermentationTargetSegment] { data.visibleTargets(in: range) }

    /// The time domain. A single reading gets one hour on each side.
    private var domain: ClosedRange<Date> {
        guard let window = data.window(for: range) else { return Date() ... Date() }
        if window.lowerBound == window.upperBound {
            let hour: TimeInterval = 3600
            return window.lowerBound.addingTimeInterval(-hour) ... window.upperBound.addingTimeInterval(hour)
        }
        return window
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            header
            if data.isEmpty {
                Text(FermentationChartText.text("no_data"))
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                if !gravity.isEmpty { gravityChart }
                if !temperature.isEmpty || !targets.isEmpty { temperatureChart }
                legend
                Text(FermentationChartText.summary(data, range: range))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("ipad.e06.chart.summary")
            }
            targetNote
        }
        .padding(DemlemeMetric.space4)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("ipad.e06.chart")
    }

    private var header: some View {
        ViewThatFits(in: .horizontal) {
            HStack {
                title
                Spacer()
                rangePicker.frame(maxWidth: 320)
            }
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                title
                rangePicker
            }
        }
    }

    private var title: some View {
        Label(FermentationChartText.text("title"), systemImage: "chart.xyaxis.line")
            .font(.headline)
            .foregroundStyle(DemlemeColor.label)
            .accessibilityAddTraits(.isHeader)
    }

    private var rangePicker: some View {
        Picker(FermentationChartText.text("range"), selection: $range) {
            ForEach(FermentationChartRange.allCases) { value in
                Text(FermentationChartText.rangeLabel(value)).tag(value)
            }
        }
        .pickerStyle(.segmented)
        .accessibilityIdentifier("ipad.e06.chart.range")
    }

    private var gravityChart: some View {
        Chart(gravity) { point in
            LineMark(
                x: .value(FermentationChartText.text("time"), point.date),
                y: .value(FermentationChartText.text("gravity"), point.value)
            )
            .foregroundStyle(DemlemeColor.chart1)
            .lineStyle(StrokeStyle(lineWidth: 2.5))
            PointMark(
                x: .value(FermentationChartText.text("time"), point.date),
                y: .value(FermentationChartText.text("gravity"), point.value)
            )
            .symbol(.circle)
            .foregroundStyle(DemlemeColor.chart1)
            .accessibilityLabel(Text(verbatim: point.date.formatted(date: .abbreviated, time: .shortened)))
            .accessibilityValue(Text(verbatim: FermentationChartText.gravity(point.value)))
        }
        .chartXScale(domain: domain)
        .chartYScale(domain: .automatic(includesZero: false))
        .chartYAxisLabel(FermentationChartText.text("gravity"))
        .frame(minHeight: 180)
        .accessibilityLabel(FermentationChartText.text("gravity"))
        .accessibilityIdentifier("ipad.e06.chart.gravity")
    }

    private var temperatureChart: some View {
        Chart {
            ForEach(targets) { segment in
                RectangleMark(
                    xStart: .value(FermentationChartText.text("time"), segment.start),
                    xEnd: .value(FermentationChartText.text("time"), segment.end),
                    y: .value(FermentationChartText.text("target"), segment.temperatureC),
                    height: .fixed(12)
                )
                .foregroundStyle(DemlemeColor.green.opacity(0.2))
                .accessibilityLabel(Text(verbatim: FermentationChartText.text("target")))
                .accessibilityValue(Text(verbatim: targetValue(segment)))
            }
            ForEach(temperature) { point in
                LineMark(
                    x: .value(FermentationChartText.text("time"), point.date),
                    y: .value(FermentationChartText.text("temperature"), point.value)
                )
                .foregroundStyle(DemlemeColor.chart2)
                PointMark(
                    x: .value(FermentationChartText.text("time"), point.date),
                    y: .value(FermentationChartText.text("temperature"), point.value)
                )
                .symbol(.square)
                .foregroundStyle(DemlemeColor.chart2)
                .accessibilityLabel(Text(verbatim: point.date.formatted(date: .abbreviated, time: .shortened)))
                .accessibilityValue(Text(verbatim: "\(FermentationChartText.temperature(point.value)) °C"))
            }
        }
        .chartXScale(domain: domain)
        .chartYScale(domain: .automatic(includesZero: false))
        .chartYAxisLabel(FermentationChartText.text("temperature"))
        .frame(minHeight: 140)
        .accessibilityLabel(FermentationChartText.text("temperature"))
        .accessibilityIdentifier("ipad.e06.chart.temperature")
    }

    private func targetValue(_ segment: FermentationTargetSegment) -> String {
        let temperature = "\(FermentationChartText.temperature(segment.temperatureC)) °C"
        return segment.name.isEmpty ? temperature : "\(segment.name), \(temperature)"
    }

    private var legend: some View {
        HStack(spacing: DemlemeMetric.space4) {
            legendItem("gravity", symbol: "circle.fill", color: DemlemeColor.chart1)
            legendItem("temperature", symbol: "square.fill", color: DemlemeColor.chart2)
            if !targets.isEmpty {
                legendItem("target", symbol: "rectangle.fill", color: DemlemeColor.green)
            }
        }
        .font(.footnote)
        .foregroundStyle(DemlemeColor.label)
        .accessibilityElement(children: .combine)
    }

    private func legendItem(_ key: String, symbol: String, color: Color) -> some View {
        Label {
            Text(FermentationChartText.text(key))
        } icon: {
            Image(systemName: symbol).foregroundStyle(color)
        }
    }

    @ViewBuilder
    private var targetNote: some View {
        switch data.targetState {
        case .ready:
            EmptyView()
        case .missing:
            Text(FermentationChartText.text("target_missing"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        case .unavailable:
            Text(FermentationChartText.text("target_unavailable"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
    }
}

#Preview("E06 chart") {
    let start = Date(timeIntervalSince1970: 1_796_000_000)
    let day: TimeInterval = 24 * 60 * 60
    let points = (0 ..< 6).flatMap { index -> [FermentationChartPoint] in
        let date = start.addingTimeInterval(Double(index) * day)
        return [
            FermentationChartPoint(
                id: "sg-\(index)", series: .gravity, date: date, value: 1.052 - Double(index) * 0.007
            ),
            FermentationChartPoint(
                id: "t-\(index)", series: .temperature, date: date, value: 18 + Double(index) * 0.4
            ),
        ]
    }
    return FermentationChartView(
        data: FermentationChartData(
            points: points,
            targets: FermentationChartMapper.segments(
                [FermentationTargetStep(name: "Primary", days: 7, temperatureC: 18)],
                start: start
            ),
            targetState: .ready
        )
    )
    .padding()
}
