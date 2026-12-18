// Product tour for /how-it-works/ and /tr/how-it-works/.
// Story source: web-stratejisi/51-site-hikayesi.md. Screen choice: web-stratejisi/52 and 53.
// The sample batch (500 L target, 490 L transferred) is the same scenario as the homepage.
// The concept screens carry their own example data, so captions describe the screen itself.

export type TourLang = "en" | "tr";
export type TourScreen = "cal" | "ed" | "bd" | "fe" | "qa" | "bs" | "wiz" | "cmp";

interface Copy {
  kicker: string;
  title: string;
  body: string;
  sample?: string;
  screenTitle: string;
  caption: string;
  link: string;
}

export interface TourStep {
  id: string;
  screen: TourScreen;
  href: string;
  /** Focus area for the mobile crop (see product-tour.css). */
  focus: "top-left" | "top-right" | "upper-center" | "center";
  en: Copy;
  tr: Copy;
}

export const tourScreens: Record<TourScreen, { width: number; height: number; truncated?: boolean }> = {
  cal: { width: 1209, height: 764 },
  ed: { width: 1209, height: 842 },
  bd: { width: 1209, height: 842 },
  fe: { width: 1209, height: 842, truncated: true },
  qa: { width: 1716, height: 1017 },
  bs: { width: 1209, height: 929 },
  wiz: { width: 1209, height: 842 },
  cmp: { width: 1716, height: 677 },
};

export const businessTour: readonly TourStep[] = [
  {
    id: "tour-plan",
    screen: "cal",
    href: "features/planning-scheduling/",
    focus: "top-right",
    en: {
      kicker: "Plan",
      title: "Plan back from the ready date",
      body: "The team picks the recipe and the day the beer must be ready. The planned workflow counts back to brew day, dry hop, cold crash and packaging.",
      sample: "A pale ale with a 500-litre target.",
      screenTitle: "Backward planning",
      caption: "In this concept, an IPA that must be ready on 20 November gets its brew day on 10 November.",
      link: "Planning & scheduling",
    },
    tr: {
      kicker: "Planla",
      title: "Hazır olma tarihinden geriye planlayın",
      body: "Ekip reçeteyi ve biranın hazır olması gereken günü seçer. Planlanan iş akışı demleme gününü, kuru şerbetçiotu eklemeyi, soğutmayı ve paketlemeyi bu tarihten geriye doğru sıralar.",
      sample: "Hedefi 500 litre olan açık renkli bir ale.",
      screenTitle: "Geriye planlama",
      caption: "Bu konseptte 20 Kasım'da hazır olması gereken bir IPA için demleme günü 10 Kasım'a düşüyor.",
      link: "Planlama ve çizelgeleme",
    },
  },
  {
    id: "tour-target",
    screen: "ed",
    href: "features/recipe-design/",
    focus: "top-right",
    en: {
      kicker: "Target in the recipe",
      title: "Set the target in the recipe version",
      body: "Before brewing, the brewer checks the recipe targets against the style range. The batch then refers to this recipe version.",
      sample: "The target is 500 litres.",
      screenTitle: "Recipe editor",
      caption: "The concept example is version 3 of a 23-litre Citra Pale Ale: OG 1.052, 38 IBU, 7 SRM.",
      link: "Recipe design",
    },
    tr: {
      kicker: "Reçetede hedef",
      title: "Hedefi reçete sürümünde belirleyin",
      body: "Biracı üretime başlamadan önce reçete hedeflerini stil aralığıyla karşılaştırır. Parti bundan sonra bu reçete sürümüne bağlı kalır.",
      sample: "Hedef hacim 500 litre.",
      screenTitle: "Reçete editörü",
      caption: "Konsept örneği, 23 litrelik bir Citra Pale Ale reçetesinin 3. sürümü: OG 1.052, 38 IBU, 7 SRM.",
      link: "Reçete tasarımı",
    },
  },
  {
    id: "tour-brew-day",
    screen: "bd",
    href: "features/brew-day/",
    focus: "upper-center",
    en: {
      kicker: "Brew day",
      title: "Record what actually happened",
      body: "The operator works through the steps on the iPad and records actual volumes and readings next to the plan.",
      sample: "The team records 490 litres transferred to the fermenter.",
      screenTitle: "Brew day",
      caption: "The concept shows the boil step with its timer, the next hop addition and the pre-boil readings.",
      link: "Brew-day records",
    },
    tr: {
      kicker: "Demleme günü",
      title: "Gerçekleşeni kaydedin",
      body: "Operatör iPad'de adımları sırayla izler. Fiili hacimleri ve ölçümleri planın yanına kaydeder.",
      sample: "Ekip, fermantöre aktarılan hacmi 490 litre olarak kaydeder.",
      screenTitle: "Demleme günü",
      caption: "Konsept, kaynatma adımını zamanlayıcıyla, sıradaki şerbetçiotu eklemesini ve kaynatma öncesi ölçümleri birlikte gösteriyor.",
      link: "Demleme günü kayıtları",
    },
  },
  {
    id: "tour-fermentation",
    screen: "fe",
    href: "features/fermentation-monitoring/",
    focus: "top-left",
    en: {
      kicker: "Fermentation",
      title: "Hand the tank over to the next shift",
      body: "The next shift finds the gravity and temperature readings in the same batch record, together with the next task.",
      screenTitle: "Fermentation overview",
      caption: "In this concept, five days of gravity and temperature readings sit above the next task: dry hop.",
      link: "Fermentation",
    },
    tr: {
      kicker: "Fermantasyon",
      title: "Tankı sonraki vardiyaya devredin",
      body: "Sonraki vardiya yoğunluk ve sıcaklık ölçümlerini aynı parti kaydında, sıradaki işle birlikte bulur.",
      screenTitle: "Fermantasyon özeti",
      caption: "Bu konseptte beş günlük yoğunluk ve sıcaklık ölçümlerinin altında sıradaki iş görünüyor: kuru şerbetçiotu ekleme.",
      link: "Fermantasyon takibi",
    },
  },
  {
    id: "tour-quality",
    screen: "qa",
    href: "features/quality-laboratory/",
    focus: "top-left",
    en: {
      kicker: "Quality decision",
      title: "Decide on release with the specification in view",
      body: "Before packaging, the quality team compares each measurement with its specification. A result outside the range needs a deviation record and a decision.",
      screenTitle: "Quality control",
      caption: "In this concept, dissolved oxygen is outside the specification, so the release button stays locked until a decision is recorded.",
      link: "Quality & laboratory",
    },
    tr: {
      kicker: "Kalite kararı",
      title: "Serbest bırakma kararını spesifikasyonla verin",
      body: "Paketlemeden önce kalite ekibi her ölçümü kendi spesifikasyonuyla karşılaştırır. Aralık dışındaki bir sonuç için sapma kaydı ve karar gerekir.",
      screenTitle: "Kalite kontrolü",
      caption: "Bu konseptte çözünmüş oksijen spesifikasyon dışında. Karar kaydedilene kadar serbest bırakma düğmesi kapalı kalıyor.",
      link: "Kalite ve laboratuvar",
    },
  },
  {
    id: "tour-record",
    screen: "bs",
    href: "features/production-management/",
    focus: "top-left",
    en: {
      kicker: "Batch record",
      title: "Close the batch against the plan",
      body: "At closeout, the brewer compares the targets with the recorded results. Deviations and tasting notes stay with the batch for the next brew.",
      sample: "The 500-litre target sits next to the 490 litres transferred.",
      screenTitle: "Batch summary",
      caption: "The concept compares plan and actual for a completed 23-litre batch, with its deviations and tasting note.",
      link: "Production management",
    },
    tr: {
      kicker: "Parti kaydı",
      title: "Partiyi planla karşılaştırarak kapatın",
      body: "Kapanışta biracı hedefleri kaydedilen sonuçlarla karşılaştırır. Sapmalar ve tadım notları bir sonraki üretim için partinin kaydında kalır.",
      sample: "500 litrelik hedef, aktarılan 490 litrenin yanında durur.",
      screenTitle: "Parti özeti",
      caption: "Konsept, tamamlanmış 23 litrelik bir partide plan ile gerçekleşeni, sapmaları ve tadım notunu karşılaştırıyor.",
      link: "Üretim yönetimi",
    },
  },
];

export const homeTour: readonly TourStep[] = [
  {
    id: "tour-home-recipe",
    screen: "wiz",
    href: "features/recipe-design/",
    focus: "center",
    en: {
      kicker: "Recipe",
      title: "Start a recipe from the style",
      body: "The wizard starts the targets from the style average. The brewer then adjusts them for their own equipment.",
      screenTitle: "Recipe wizard",
      caption: "Concept targets for a 23-litre batch: OG 1.052, 38 IBU, 7 SRM.",
      link: "Recipe design",
    },
    tr: {
      kicker: "Reçete",
      title: "Reçeteyi stilden başlatın",
      body: "Sihirbaz hedefleri stil ortalamasından başlatır. Biracı bunları kendi ekipmanına göre değiştirir.",
      screenTitle: "Reçete sihirbazı",
      caption: "23 litrelik bir parti için konsept hedefleri: OG 1.052, 38 IBU, 7 SRM.",
      link: "Reçete tasarımı",
    },
  },
  {
    id: "tour-home-brew-day",
    screen: "bd",
    href: "features/brew-day/",
    focus: "upper-center",
    en: {
      kicker: "Brew day",
      title: "Follow brew day step by step",
      body: "The timer and the readings share one screen. Measured values are recorded next to the plan.",
      screenTitle: "Brew day",
      caption: "The same brew-day screen serves a home batch.",
      link: "Brew-day records",
    },
    tr: {
      kicker: "Demleme günü",
      title: "Demleme gününü adım adım izleyin",
      body: "Zamanlayıcı ve ölçümler aynı ekranda durur. Ölçülen değerler planın yanına kaydedilir.",
      screenTitle: "Demleme günü",
      caption: "Aynı demleme günü ekranı ev partisinde de kullanılır.",
      link: "Demleme günü kayıtları",
    },
  },
  {
    id: "tour-home-review",
    screen: "bs",
    href: "features/analytics-reports/",
    focus: "top-left",
    en: {
      kicker: "Batch review",
      title: "Close the batch",
      body: "Plan and actual sit side by side, and the tasting note stays with the batch.",
      screenTitle: "Batch summary",
      caption: "In this concept, 23 litres were planned and 22.6 litres reached the fermenter.",
      link: "Batch insights",
    },
    tr: {
      kicker: "Parti incelemesi",
      title: "Partiyi kapatın",
      body: "Plan ile gerçekleşen yan yana durur; tadım notu partinin kaydında kalır.",
      screenTitle: "Parti özeti",
      caption: "Bu konseptte 23 litre planlanmış, fermantöre 22,6 litre aktarılmış.",
      link: "Parti içgörüleri",
    },
  },
  {
    id: "tour-home-next",
    screen: "cmp",
    href: "features/recipe-design/",
    focus: "top-left",
    en: {
      kicker: "Next brew",
      title: "Compare the next version",
      body: "The differences between two recipe versions and the result of each batch appear in one table.",
      screenTitle: "Recipe comparison",
      caption: "In this concept, version 3 uses less crystal malt than version 2 and adds Munich.",
      link: "Recipe versions",
    },
    tr: {
      kicker: "Sonraki üretim",
      title: "Sonraki sürümü karşılaştırın",
      body: "İki reçete sürümü arasındaki farklar ve her sürümün parti sonucu tek tabloda görünür.",
      screenTitle: "Reçete karşılaştırma",
      caption: "Bu konseptte 3. sürüm, 2. sürüme göre daha az crystal malt kullanıyor ve Munich ekliyor.",
      link: "Reçete sürümleri",
    },
  },
];

export const tourText = {
  en: {
    conceptLabel: "Concept preview",
    truncated: "The source image is cut off at the bottom.",
    openFull: "Open full size",
    sampleLabel: "Sample batch",
    stepLabel: "Step",
    business: {
      eyebrow: "01 · PROFESSIONAL BREWERIES",
      title: "One batch, from plan to",
      titleEm: "batch record.",
      lead: "Each step starts with the decision the brewer makes, then shows the concept screen behind it. The numbers in the sample batch are chosen for this scenario.",
      indexLabel: "Tour steps",
      homeJump: "Brewing at home? Go to the homebrewer path",
      scopeTitle: "Scope boundary",
      scope: "GRISTORA is not a general ERP. Sales, customer orders, distribution/shipping, keg tracking at customer sites and keg deposits, CRM and accounting are outside the product scope.",
      audienceLink: "Explore the Professional Breweries page",
    },
    home: {
      eyebrow: "02 · HOMEBREWERS",
      title: "The same record, at",
      titleEm: "home scale.",
      lead: "A homebrewer makes a recipe on their own equipment, measures it and sees what to change in the next version.",
      audienceLink: "Explore the Homebrewers page",
    },
  },
  tr: {
    conceptLabel: "Konsept önizlemesi",
    truncated: "Kaynak görselin alt bölümü eksik.",
    openFull: "Tam boy aç",
    sampleLabel: "Örnek parti",
    stepLabel: "Adım",
    business: {
      eyebrow: "01 · PROFESYONEL BİRA ÜRETİCİLERİ",
      title: "Bir parti, plandan",
      titleEm: "parti kaydına.",
      lead: "Her adımda önce biracının verdiği karar, ardından bu kararın arkasındaki konsept ekranı gelir. Örnek partideki rakamlar bu senaryo için seçildi.",
      indexLabel: "Tur adımları",
      homeJump: "Evde mi bira yapıyorsunuz? Ev biracısı yoluna geçin",
      scopeTitle: "Kapsam sınırı",
      scope: "GRISTORA genel amaçlı bir ERP değildir. Satış, müşteri siparişleri, dağıtım/sevkiyat, müşterideki fıçının takibi ve depozitosu, CRM ve muhasebe ürün kapsamının dışındadır.",
      audienceLink: "Profesyonel bira üreticileri sayfasını keşfedin",
    },
    home: {
      eyebrow: "02 · EV BİRACILARI",
      title: "Aynı kayıt,",
      titleEm: "ev ölçeğinde.",
      lead: "Ev biracısı bir reçeteyi kendi ekipmanıyla yapar, ölçer ve bir sonraki sürümde neyi değiştireceğini görür.",
      audienceLink: "Ev biracıları sayfasını keşfedin",
    },
  },
} as const;
