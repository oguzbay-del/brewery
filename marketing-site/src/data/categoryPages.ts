/**
 * WP-12 category landing page copy.
 *
 * One entry for each of the four product categories, in English and Turkish.
 * The category title and summary come from `./categories.ts`. This file adds
 * only page-level framing, diagram metadata and CTA labels. It adds no feature,
 * availability or pricing claim.
 */
import type { FeatureCategoryId } from "./categories";
import type { FeatureModule } from "./features";
import type { PhotoKey } from "./photos";

export type CategoryPageDiagram = {
  file: string;
  alt: string;
  caption: string;
};

export type CategoryPageCopy = {
  eyebrow: string;
  question: string;
  heroPhoto: PhotoKey;
  heroCtaLabel: string;
  featuresEyebrow: string;
  featuresHeading: string;
  featuresLead: string;
  featureLinkLabel: string;
  diagramEyebrow: string;
  diagramTitle: string;
  diagramLead: string;
  diagram: CategoryPageDiagram;
  modulesEyebrow: string;
  modulesHeading: string;
  modulesLead: string;
  cta: {
    eyebrow: string;
    title: string;
    lead: string;
    primaryLabel: string;
    primaryPath: string;
    secondaryLabel: string;
    secondaryPath: string;
  };
};

export const categoryPageCopy: Record<"en" | "tr", Record<FeatureCategoryId, CategoryPageCopy>> = {
  en: {
    "recipes-and-process": {
      eyebrow: "RECIPES & PROCESS",
      question: "Can you design a recipe and trust the numbers behind it?",
      heroPhoto: "feature-recipe-design",
      heroCtaLabel: "Explore features",
      featuresEyebrow: "FEATURES",
      featuresHeading: "What you can plan in this category",
      featuresLead:
        "These planned features cover recipe design, brewing calculations, and the water, mash and yeast plan. They share one calculation engine and one recipe history.",
      featureLinkLabel: "Explore feature",
      diagramEyebrow: "EXAMPLE",
      diagramTitle: "Target and actual, side by side",
      diagramLead:
        "A recipe target is only useful when the recorded batch can be compared with it. The calculation engine keeps the inputs and the version behind each result.",
      diagram: {
        file: "target-vs-actual-example.svg",
        alt: "A diagram comparing a recipe target with the recorded batch values.",
        caption: "Concept diagram. Not live data.",
      },
      modulesEyebrow: "MODULES",
      modulesHeading: "Modules in this category",
      modulesLead:
        "Each feature belongs to one or more modules. See the module matrix for the full coverage.",
      cta: {
        eyebrow: "NEXT STEP",
        title: "See the whole planned product",
        lead: "Compare the four categories and the modules behind them.",
        primaryLabel: "Get started",
        primaryPath: "get-started/",
        secondaryLabel: "Compare paths",
        secondaryPath: "compare/",
      },
    },
    "brewing-and-fermentation": {
      eyebrow: "BREWING & FERMENTATION",
      question: "Can a brew day and its fermentation stay in one record?",
      heroPhoto: "feature-fermentation-monitoring",
      heroCtaLabel: "Explore features",
      featuresEyebrow: "FEATURES",
      featuresHeading: "What you can record in this category",
      featuresLead:
        "These planned features cover brew-day and production records, fermentation and batch tracking, equipment and calibration, and connected devices.",
      featureLinkLabel: "Explore feature",
      diagramEyebrow: "EXAMPLE",
      diagramTitle: "A fermentation profile, step by step",
      diagramLead:
        "A fermentation profile sets the planned steps and target conditions. Readings from a device or manual entry sit on the same batch timeline.",
      diagram: {
        file: "fermentation-profile-example.svg",
        alt: "A diagram of an example fermentation profile with temperature steps.",
        caption: "Concept diagram. Not live data.",
      },
      modulesEyebrow: "MODULES",
      modulesHeading: "Modules in this category",
      modulesLead:
        "Each feature belongs to one or more modules. See the module matrix for the full coverage.",
      cta: {
        eyebrow: "NEXT STEP",
        title: "See the whole planned product",
        lead: "Compare the four categories and the modules behind them.",
        primaryLabel: "Get started",
        primaryPath: "get-started/",
        secondaryLabel: "Compare paths",
        secondaryPath: "compare/",
      },
    },
    "brewery-operations": {
      eyebrow: "BREWERY OPERATIONS",
      question: "Can the team see what needs attention today and where each beer is?",
      heroPhoto: "feature-production-management",
      heroCtaLabel: "Explore features",
      featuresEyebrow: "FEATURES",
      featuresHeading: "What you can run in this category",
      featuresLead:
        "These planned features cover planning and scheduling, production, stock, quality, packaging and compliance, and teams and notifications.",
      featureLinkLabel: "Explore feature",
      diagramEyebrow: "EXAMPLE",
      diagramTitle: "The batch record from brew day to packaging",
      diagramLead:
        "A production record connects steps, measurements, transfers and release decisions to the same batch.",
      diagram: {
        file: "business-batch-timeline.svg",
        alt: "A diagram of a business batch timeline from brew day to packaging.",
        caption: "Concept diagram. Not live data.",
      },
      modulesEyebrow: "MODULES",
      modulesHeading: "Modules in this category",
      modulesLead:
        "Each feature belongs to one or more modules. See the module matrix for the full coverage.",
      cta: {
        eyebrow: "NEXT STEP",
        title: "See the whole planned product",
        lead: "Compare the four categories and the modules behind them.",
        primaryLabel: "Get started",
        primaryPath: "get-started/",
        secondaryLabel: "Compare paths",
        secondaryPath: "compare/",
      },
    },
    "platform-and-data": {
      eyebrow: "PLATFORM & DATA",
      question: "Can you read your own records, export them and connect the tools you use?",
      heroPhoto: "feature-imports-exports-tools",
      heroCtaLabel: "Explore features",
      featuresEyebrow: "FEATURES",
      featuresHeading: "What you can connect and report",
      featuresLead:
        "These planned features cover reports and insights, imports and exports, agent connections, and platform, security and data ownership.",
      featureLinkLabel: "Explore feature",
      diagramEyebrow: "EXAMPLE",
      diagramTitle: "Every reading keeps its source",
      diagramLead:
        "A measurement is more useful when its source, calibration context and batch are visible together.",
      diagram: {
        file: "measurement-source-context.svg",
        alt: "A diagram showing a measurement with its source and calibration context.",
        caption: "Concept diagram. Not live data.",
      },
      modulesEyebrow: "MODULES",
      modulesHeading: "Modules in this category",
      modulesLead:
        "Each feature belongs to one or more modules. See the module matrix for the full coverage.",
      cta: {
        eyebrow: "NEXT STEP",
        title: "See the whole planned product",
        lead: "Compare the four categories and the modules behind them.",
        primaryLabel: "Get started",
        primaryPath: "get-started/",
        secondaryLabel: "Compare paths",
        secondaryPath: "compare/",
      },
    },
  },
  tr: {
    "recipes-and-process": {
      eyebrow: "REÇETE VE PROSES",
      question: "Bir reçeteyi tasarlayıp arkasındaki sayılara güvenebilir misiniz?",
      heroPhoto: "feature-recipe-design",
      heroCtaLabel: "Özellikleri keşfedin",
      featuresEyebrow: "ÖZELLİKLER",
      featuresHeading: "Bu kategoride neler planlayabilirsiniz?",
      featuresLead:
        "Bu planlanan özellikler reçete tasarımını, bira hesaplamalarını; su, mayşe ve maya planını kapsar. Ortak bir hesap motoru ve tek bir reçete geçmişi kullanırlar.",
      featureLinkLabel: "Özelliği keşfedin",
      diagramEyebrow: "ÖRNEK",
      diagramTitle: "Hedef ve gerçekleşen yan yana",
      diagramLead:
        "Reçete hedefi, kaydedilen partiyle karşılaştırılabildiğinde anlamlı olur. Hesap motoru her sonucun girdilerini ve sürümünü saklar.",
      diagram: {
        file: "target-vs-actual-example.svg",
        alt: "Reçete hedefini kaydedilen parti değerleriyle karşılaştıran bir diyagram.",
        caption: "Konsept diyagram. Canlı veri değil.",
      },
      modulesEyebrow: "MODÜLLER",
      modulesHeading: "Bu kategorideki modüller",
      modulesLead:
        "Her özellik bir ya da daha fazla modüle aittir. Tam kapsam için modül matrisine bakın.",
      cta: {
        eyebrow: "SONRAKİ ADIM",
        title: "Planlanan ürünün tamamını görün",
        lead: "Dört kategoriyi ve arkalarındaki modülleri karşılaştırın.",
        primaryLabel: "Başlayın",
        primaryPath: "get-started/",
        secondaryLabel: "Karşılaştırma",
        secondaryPath: "compare/",
      },
    },
    "brewing-and-fermentation": {
      eyebrow: "BİRA ÜRETİMİ VE FERMANTASYON",
      question: "Demleme günü ve fermantasyonu tek bir kayıtta tutabilir misiniz?",
      heroPhoto: "feature-fermentation-monitoring",
      heroCtaLabel: "Özellikleri keşfedin",
      featuresEyebrow: "ÖZELLİKLER",
      featuresHeading: "Bu kategoride neler kaydedebilirsiniz?",
      featuresLead:
        "Bu planlanan özellikler demleme günü ve üretim kayıtlarını, fermantasyon ve parti takibini, ekipman ve kalibrasyonu ve bağlı cihazları kapsar.",
      featureLinkLabel: "Özelliği keşfedin",
      diagramEyebrow: "ÖRNEK",
      diagramTitle: "Adım adım bir fermantasyon profili",
      diagramLead:
        "Fermantasyon profili planlanan adımları ve hedef koşulları belirler. Cihazdan ya da elle girilen okumalar aynı parti zaman çizelgesinde yer alır.",
      diagram: {
        file: "fermentation-profile-example.svg",
        alt: "Sıcaklık adımlarıyla örnek bir fermantasyon profilini gösteren diyagram.",
        caption: "Konsept diyagram. Canlı veri değil.",
      },
      modulesEyebrow: "MODÜLLER",
      modulesHeading: "Bu kategorideki modüller",
      modulesLead:
        "Her özellik bir ya da daha fazla modüle aittir. Tam kapsam için modül matrisine bakın.",
      cta: {
        eyebrow: "SONRAKİ ADIM",
        title: "Planlanan ürünün tamamını görün",
        lead: "Dört kategoriyi ve arkalarındaki modülleri karşılaştırın.",
        primaryLabel: "Başlayın",
        primaryPath: "get-started/",
        secondaryLabel: "Karşılaştırma",
        secondaryPath: "compare/",
      },
    },
    "brewery-operations": {
      eyebrow: "ÜRETİM OPERASYONU",
      question: "Ekip bugün neyin ilgi istediğini ve her biranın nerede olduğunu görebilir mi?",
      heroPhoto: "feature-production-management",
      heroCtaLabel: "Özellikleri keşfedin",
      featuresEyebrow: "ÖZELLİKLER",
      featuresHeading: "Bu kategoride neleri yönetebilirsiniz?",
      featuresLead:
        "Bu planlanan özellikler planlama ve çizelgelemeyi, üretimi, stoğu, kaliteyi, paketleme ve uyumluluğu; ekipler ve bildirimleri kapsar.",
      featureLinkLabel: "Özelliği keşfedin",
      diagramEyebrow: "ÖRNEK",
      diagramTitle: "Demleme gününden paketlemeye parti kaydı",
      diagramLead:
        "Üretim kaydı adımları, ölçümleri, transferleri ve serbest bırakma kararlarını aynı partiye bağlar.",
      diagram: {
        file: "business-batch-timeline.svg",
        alt: "Demleme gününden paketlemeye işletme parti zaman çizelgesini gösteren diyagram.",
        caption: "Konsept diyagram. Canlı veri değil.",
      },
      modulesEyebrow: "MODÜLLER",
      modulesHeading: "Bu kategorideki modüller",
      modulesLead:
        "Her özellik bir ya da daha fazla modüle aittir. Tam kapsam için modül matrisine bakın.",
      cta: {
        eyebrow: "SONRAKİ ADIM",
        title: "Planlanan ürünün tamamını görün",
        lead: "Dört kategoriyi ve arkalarındaki modülleri karşılaştırın.",
        primaryLabel: "Başlayın",
        primaryPath: "get-started/",
        secondaryLabel: "Karşılaştırma",
        secondaryPath: "compare/",
      },
    },
    "platform-and-data": {
      eyebrow: "PLATFORM VE VERİ",
      question: "Kendi kayıtlarınızı okuyabilir, dışa aktarabilir ve kullandığınız araçları bağlayabilir misiniz?",
      heroPhoto: "feature-imports-exports-tools",
      heroCtaLabel: "Özellikleri keşfedin",
      featuresEyebrow: "ÖZELLİKLER",
      featuresHeading: "Neleri bağlayabilir ve raporlayabilirsiniz?",
      featuresLead:
        "Bu planlanan özellikler raporlar ve içgörüleri, içe ve dışa aktarmayı, ajan bağlantılarını; platform, güvenlik ve veri sahipliğini kapsar.",
      featureLinkLabel: "Özelliği keşfedin",
      diagramEyebrow: "ÖRNEK",
      diagramTitle: "Her okuma kaynağını korur",
      diagramLead:
        "Bir ölçüm, kaynağı, kalibrasyon bağlamı ve partisiyle birlikte görüldüğünde daha yararlıdır.",
      diagram: {
        file: "measurement-source-context.svg",
        alt: "Bir ölçümü kaynağı ve kalibrasyon bağlamıyla gösteren diyagram.",
        caption: "Konsept diyagram. Canlı veri değil.",
      },
      modulesEyebrow: "MODÜLLER",
      modulesHeading: "Bu kategorideki modüller",
      modulesLead:
        "Her özellik bir ya da daha fazla modüle aittir. Tam kapsam için modül matrisine bakın.",
      cta: {
        eyebrow: "SONRAKİ ADIM",
        title: "Planlanan ürünün tamamını görün",
        lead: "Dört kategoriyi ve arkalarındaki modülleri karşılaştırın.",
        primaryLabel: "Başlayın",
        primaryPath: "get-started/",
        secondaryLabel: "Karşılaştırma",
        secondaryPath: "compare/",
      },
    },
  },
};

/** Module labels for the category page module links. */
export const moduleLabels: Record<"en" | "tr", Record<FeatureModule, string>> = {
  en: {
    core: "Core",
    devices: "Devices",
    stock: "Stock",
    production: "Production",
    quality: "Quality",
    "cost-reports": "Cost and reports",
    "tax-compliance": "Tax and compliance",
    team: "Team",
    connections: "Connections",
  },
  tr: {
    core: "Çekirdek",
    devices: "Cihazlar",
    stock: "Stok",
    production: "Üretim",
    quality: "Kalite",
    "cost-reports": "Maliyet ve raporlar",
    "tax-compliance": "Vergi ve uyumluluk",
    team: "Ekip",
    connections: "Bağlantılar",
  },
};
