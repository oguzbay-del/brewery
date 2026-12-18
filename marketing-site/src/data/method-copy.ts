/**
 * Interface copy for the method reference summary (/technical-principles/) and the
 * per-family subpages (/technical-principles/methods/<slug>/). Family content lives in
 * methods.ts and methods.tr.ts.
 */
export type MethodCopy = {
  eyebrow: string;
  headingStart: string;
  headingEm: string;
  intro: string;
  scopeLabel: string;
  scope: string;
  listLabel: string;
  methodCount: (count: number) => string;
  openFamily: string;
  detailEyebrow: string;
  breadcrumbParent: string;
  titleSuffix: string;
  methods: string;
  facts: string;
  inputs: string;
  units: string;
  assumptions: string;
  limits: string;
  golden: string;
  scenarios: string;
  threshold: string;
  status: string;
  noScenarios: string;
  goldenHeading: string;
  goldenSteps: string[];
  goldenNote: string;
  otherFamilies: string;
  previous: string;
  next: string;
  backToSummary: string;
  footerBack: string;
};

export const methodCopy: Record<"en" | "tr", MethodCopy> = {
  en: {
    eyebrow: "METHOD REFERENCE",
    headingStart: "The methods behind the planned",
    headingEm: "calculations.",
    intro: "Five method families, each on its own page with the method names, inputs, units, assumptions, limits and golden-test status. The source is the formula specification for GRISTORA's planned calculation engine.",
    scopeLabel: "This is not a calculator",
    scope: "These pages calculate nothing and promise no numerical results. The methods are specified for the planned calculation engine and have not yet passed the golden test.",
    listLabel: "Method families",
    methodCount: (count) => `${count} methods`,
    openFamily: "Read the method reference",
    detailEyebrow: "METHOD REFERENCE",
    breadcrumbParent: "Technical principles",
    titleSuffix: "Method reference",
    methods: "Methods",
    facts: "Inputs, units, assumptions and limits",
    inputs: "Inputs",
    units: "Units",
    assumptions: "Assumptions",
    limits: "Limits",
    golden: "Golden test",
    scenarios: "Scenarios covered",
    threshold: "Proposed pass threshold (draft)",
    status: "Status",
    noScenarios: "No scenarios",
    goldenHeading: "How the golden test works",
    goldenSteps: [
      "The same recipe is built in an established reference tool and the value it shows is recorded.",
      "GRISTORA's reference implementation is run with the same inputs and the two values are compared.",
      "Where available, a real batch measurement (hydrometer with temperature correction, calibrated pH meter) goes in a separate column. Without one, the row stays a tool comparison only.",
    ],
    goldenNote: "A row outside the threshold means the formula is corrected; widening the threshold does not count as a pass. The thresholds are a draft to be confirmed once the first results are in. Test vectors produced from the formulas' own output do not replace the golden test.",
    otherFamilies: "Other method families",
    previous: "Previous",
    next: "Next",
    backToSummary: "All method families",
    footerBack: "Technical principles ↑",
  },
  tr: {
    eyebrow: "YÖNTEM REFERANSI",
    headingStart: "Planlanan hesapların",
    headingEm: "arkasındaki yöntemler.",
    intro: "Beş yöntem ailesi; her biri kendi sayfasında yöntem adları, girdiler, birimler, varsayımlar, sınırlar ve altın test durumuyla. Kaynak, GRISTORA'nın planlanan hesap motorunun formül spesifikasyonudur.",
    scopeLabel: "Bu bir hesaplayıcı değil",
    scope: "Bu sayfalar sonuç hesaplamaz ve sayısal sonuç vaat etmez. Yöntemler planlanan hesap motoru için tanımlanmıştır ve henüz altın testten geçmemiştir.",
    listLabel: "Yöntem aileleri",
    methodCount: (count) => `${count} yöntem`,
    openFamily: "Yöntem referansını oku",
    detailEyebrow: "YÖNTEM REFERANSI",
    breadcrumbParent: "Teknik ilkeler",
    titleSuffix: "Yöntem referansı",
    methods: "Yöntemler",
    facts: "Girdiler, birimler, varsayımlar ve sınırlar",
    inputs: "Girdiler",
    units: "Birimler",
    assumptions: "Varsayımlar",
    limits: "Sınırlar",
    golden: "Altın test",
    scenarios: "Kapsanan senaryolar",
    threshold: "Önerilen geçme payı (taslak)",
    status: "Durum",
    noScenarios: "Senaryo yok",
    goldenHeading: "Altın test nasıl işler",
    goldenSteps: [
      "Aynı reçete yerleşik bir referans araçta kurulur ve ekrandaki değer kaydedilir.",
      "Aynı girdilerle GRISTORA'nın referans uygulaması çalıştırılır ve iki değer karşılaştırılır.",
      "Varsa gerçek bir partinin ölçümü (sıcaklık düzeltmesiyle hidrometre, kalibre pH metre) ayrı bir sütuna yazılır. Ölçüm yoksa satır yalnız ekran karşılaştırması olarak kalır.",
    ],
    goldenNote: "Geçme payının dışında kalan satırda formül düzeltilir; pay genişletilerek geçilmiş sayılmaz. Paylar ilk sonuçlar görülünce kesinleşecek bir taslaktır. Formüllerin kendi çıktısından üretilen test vektörleri altın testin yerine geçmez.",
    otherFamilies: "Diğer yöntem aileleri",
    previous: "Önceki",
    next: "Sonraki",
    backToSummary: "Tüm yöntem aileleri",
    footerBack: "Teknik ilkeler ↑",
  },
};
