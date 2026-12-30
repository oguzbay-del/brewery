/**
 * WP-14 capability page content for the "brewery-operations" category.
 *
 * One entry for each capability page of the six features in this category:
 * planning-scheduling, inventory-costing, production-management,
 * quality-laboratory, packaging-compliance, team-notifications.
 *
 * The key is `"<feature-slug>/<capability-slug>"`. The capability slug comes from
 * `../capability-slugs.ts`, which folds the English heading of the group. This file does not
 * set a slug. The check at the end of this file compares the keys with the planned pages, so a
 * changed heading fails the build before a link breaks.
 *
 * The detail rows open up the items that already exist in `features.ts` and
 * `features.tr.ts`. This file adds no feature, stage, price or claim.
 */
import type { FeatureCategoryId } from "../categories";
import type { IconName } from "../icons";
import { capabilitySlugs, capabilityPages } from "../capability-slugs";
import { featureCategoryId } from "../categories";
import { features } from "../features";

/** One detail row on a capability page: an icon, a bold title and one or two sentences. */
export type CapabilityDetail = {
  icon: IconName;
  title: string;
  text: string;
};

/** The page copy of one capability in one language. */
export type CapabilityCopy = {
  /** One or two sentences that lead the page under the H1. */
  summary: string;
  /** One icon for the capability page header. */
  icon: IconName;
  /** Detail rows, in the order of the items of the parent group. */
  details: readonly CapabilityDetail[];
};

/** The page copy of one capability in the two site languages. */
export type CapabilityPageCopy = {
  en: CapabilityCopy;
  tr: CapabilityCopy;
};

/** The category that this file covers. */
export const capabilityCategory: FeatureCategoryId = "brewery-operations";

export const breweryOperationsCapabilities: Readonly<Record<string, CapabilityPageCopy>> = {
  "planning-scheduling/calendar-and-backward-planning": {
    en: {
      summary:
        "Set the day the beer should be ready and let the plan run backwards from it. Brew day, fermentation steps, dry hop, cooling and packaging find their place on one calendar.",
      icon: "calendar-days",
      details: [
        {
          icon: "calendar-days",
          title: "Dates from brew day to packaging",
          text: "Place brew day, each fermentation step, dry hop, cooling and packaging on the plan. The calendar then shows how much time the recipe needs before the beer is ready.",
        },
        {
          icon: "timer",
          title: "Reminders from the fermentation profile",
          text: "A fermentation profile carries its own steps and conditions, so its reminders land on the plan at the right point in time.",
        },
        {
          icon: "gauge",
          title: "Heating and cooling estimates",
          text: "The estimate uses power, volume and the cooling equipment. That shows how long a batch waits before the next step can start.",
        },
        {
          icon: "activity",
          title: "Timings that learn from your equipment",
          text: "Recorded batch timings show how your own equipment behaves. Later estimates use that history instead of a general assumption.",
        },
        {
          icon: "factory",
          title: "A tank calendar for the brewery",
          text: "In Business mode the calendar shows tank capacity and current occupancy. A conflict appears before a batch is assigned to a tank that is still in use.",
        },
      ],
    },
    tr: {
      summary:
        "Biranın hazır olacağı günü belirleyin ve planı o günden geriye doğru kurun. Demleme günü, fermantasyon adımları, kuru şerbetçiotu ekleme, soğutma ve paketleme tek takvimde yerini bulur.",
      icon: "calendar-days",
      details: [
        {
          icon: "calendar-days",
          title: "Demleme gününden paketlemeye tarihler",
          text: "Demleme gününü, her fermantasyon adımını, kuru şerbetçiotu eklemeyi, soğutmayı ve paketlemeyi plana yerleştirin. Takvim, biranın hazır olmasına kadar reçetenin istediği süreyi gösterir.",
        },
        {
          icon: "timer",
          title: "Fermantasyon profilinden hatırlatıcılar",
          text: "Fermantasyon profili kendi adımlarını ve koşullarını taşır; hatırlatıcıları plana doğru noktada düşer.",
        },
        {
          icon: "gauge",
          title: "Isıtma ve soğutma tahminleri",
          text: "Tahmin gücü, hacmi ve soğutma ekipmanını kullanır. Böylece bir partinin sonraki adıma geçmeden ne kadar bekleyeceği görünür.",
        },
        {
          icon: "activity",
          title: "Ekipmanınızdan öğrenen süreler",
          text: "Kaydedilen parti süreleri kendi ekipmanınızın nasıl davrandığını gösterir. Sonraki tahminler genel bir varsayım yerine bu geçmişi kullanır.",
        },
        {
          icon: "factory",
          title: "İşletme için tank takvimi",
          text: "İşletme modunda takvim tank kapasitesini ve mevcut doluluğu gösterir. Hâlâ kullanımda olan bir tanka parti atanmadan önce çakışma görünür.",
        },
      ],
    },
  },
  "planning-scheduling/parallel-batches": {
    en: {
      summary:
        "Most breweries run more than one batch at the same time. One view shows which batch is at which stage and what comes next.",
      icon: "workflow",
      details: [
        {
          icon: "layers",
          title: "Every active batch, by stage",
          text: "Active batches are listed by the stage they are in and the task that comes next. Work does not wait in a list that nobody reads.",
        },
        {
          icon: "check",
          title: "One Today list",
          text: "All tasks due today across every active batch sit in one list. The brewer works from that list instead of opening each batch.",
        },
        {
          icon: "calendar-days",
          title: "A weekly calendar and a daily round",
          text: "The weekly tank calendar looks ahead, and the daily tank round is printable for the production floor.",
        },
        {
          icon: "arrow-left-right",
          title: "Conflicts before assignment",
          text: "The plan shows when two batches would need the same vessel at the same time, before the assignment is made.",
        },
        {
          icon: "factory",
          title: "Tank-emptying suggestions",
          text: "In Business mode the plan suggests which tank to empty next, so the capacity that is free matches the work that is planned.",
        },
      ],
    },
    tr: {
      summary:
        "Çoğu bira üretim tesisi birden fazla partiyi aynı anda yürütür. Tek görünüm hangi partinin hangi aşamada olduğunu ve sırada ne bulunduğunu gösterir.",
      icon: "workflow",
      details: [
        {
          icon: "layers",
          title: "Her etkin parti, aşamasıyla",
          text: "Etkin partiler bulundukları aşamaya ve sıradaki göreve göre listelenir. İş, kimsenin bakmadığı bir listede beklemez.",
        },
        {
          icon: "check",
          title: "Tek Bugün listesi",
          text: "Tüm etkin partilerde bugün yapılacak işler tek listede durur. Biracı her partiyi açmak yerine bu listeden çalışır.",
        },
        {
          icon: "calendar-days",
          title: "Haftalık takvim ve günlük tur",
          text: "Haftalık tank takvimi ileriyi gösterir; günlük tank turu üretim alanı için yazdırılabilir.",
        },
        {
          icon: "arrow-left-right",
          title: "Atamadan önce çakışma",
          text: "Plan, iki partinin aynı kabı aynı anda isteyeceği zamanı atama yapılmadan önce gösterir.",
        },
        {
          icon: "factory",
          title: "Tank boşaltma önerileri",
          text: "İşletme modunda plan, sıradaki hangi tankın boşaltılması gerektiğini önerir; böylece boşalan kapasite planlanan işe denk gelir.",
        },
      ],
    },
  },
  "planning-scheduling/flexible-views": {
    en: {
      summary:
        "A brewery team does not all need the same screen. Views can be arranged for the role and for the place where the work happens.",
      icon: "layers",
      details: [
        {
          icon: "layers",
          title: "A dashboard you can arrange",
          text: "Dashboard cards can be edited and put in the order that suits the team.",
        },
        {
          icon: "users",
          title: "A default view for each role",
          text: "Each role opens on the view it uses most, so the first screen is already the useful one.",
        },
        {
          icon: "book-open",
          title: "Saved views",
          text: "Save a filter as a view, for example active fermentations only, and return to it in one step.",
        },
        {
          icon: "factory",
          title: "For the production floor",
          text: "Operators get a Today view built around their own tasks, and a display mode is made for a wall-mounted screen.",
        },
      ],
    },
    tr: {
      summary:
        "Bir üretim ekibinin her üyesi aynı ekrana ihtiyaç duymaz. Görünümler role ve işin yapıldığı yere göre düzenlenebilir.",
      icon: "layers",
      details: [
        {
          icon: "layers",
          title: "Düzenleyebileceğiniz pano",
          text: "Pano kartları düzenlenebilir ve ekibin işine uygun sıraya konabilir.",
        },
        {
          icon: "users",
          title: "Her role varsayılan görünüm",
          text: "Her rol en çok kullandığı görünümle açılır; ilk ekran zaten yararlı olan ekrandır.",
        },
        {
          icon: "book-open",
          title: "Kayıtlı görünümler",
          text: "Bir filtreyi görünüm olarak kaydedin, örneğin yalnızca etkin fermantasyonlar, ve tek adımda geri dönün.",
        },
        {
          icon: "factory",
          title: "Üretim alanı için",
          text: "Operatörler kendi görevleri etrafında kurulmuş bir Bugün görünümü alır; duvara monte ekran için bir görüntüleme modu vardır.",
        },
      ],
    },
  },
  "inventory-costing/ingredient-library": {
    en: {
      summary:
        "One ingredient library serves recipe design and purchasing. It holds the properties that calculations and stock both need.",
      icon: "book-open",
      details: [
        {
          icon: "boxes",
          title: "One catalogue for every ingredient",
          text: "Malt, fermentable additions, hops, yeast, water and miscellaneous ingredients live in one library that recipes and stock both read.",
        },
        {
          icon: "layers",
          title: "Properties and custom entries",
          text: "Each ingredient carries the properties its calculations need. An ingredient that is not in the library can be added as a custom entry.",
        },
        {
          icon: "arrow-left-right",
          title: "Substitutions that respect stock",
          text: "The library holds possible substitutions, so recipe planning can show what is available in stock before the brew.",
        },
        {
          icon: "calculator",
          title: "Units that fit the ingredient",
          text: "Each ingredient uses the unit that suits it, and the display follows the regional unit settings of the workspace.",
        },
        {
          icon: "flask-conical",
          title: "Malt analysis and COA",
          text: "In Business mode a malt entry can carry its own analysis and a certificate of analysis (COA).",
        },
      ],
    },
    tr: {
      summary:
        "Tek malzeme kütüphanesi hem reçete tasarımına hem satın almaya hizmet eder. Hesaplamaların ve stoğun birlikte ihtiyaç duyduğu özellikleri taşır.",
      icon: "book-open",
      details: [
        {
          icon: "boxes",
          title: "Her malzeme için tek katalog",
          text: "Malt, fermente edilebilir eklemeler, şerbetçiotu, maya, su ve çeşitli malzemeler; reçetelerin ve stoğun birlikte okuduğu tek kütüphanede durur.",
        },
        {
          icon: "layers",
          title: "Özellikler ve özel kayıtlar",
          text: "Her malzeme hesaplamaların ihtiyaç duyduğu özellikleri taşır. Kütüphanede olmayan bir malzeme özel kayıt olarak eklenebilir.",
        },
        {
          icon: "arrow-left-right",
          title: "Stoğu gözeten ikameler",
          text: "Kütüphane olası ikameleri tutar; reçete planlaması demlemeden önce stokta ne olduğunu gösterebilir.",
        },
        {
          icon: "calculator",
          title: "Malzemeye uyan birimler",
          text: "Her malzeme kendine uyan birimi kullanır; gösterim çalışma alanının bölgesel birim ayarlarını izler.",
        },
        {
          icon: "flask-conical",
          title: "Malt analizi ve COA",
          text: "İşletme modunda bir malt kaydı kendi analizini ve analiz sertifikasını (COA) taşıyabilir.",
        },
      ],
    },
  },
  "inventory-costing/stock-and-receiving": {
    en: {
      summary:
        "Stock handling grows with the workspace. A home list keeps quantities; a brewery keeps lots, suppliers and a movement ledger.",
      icon: "boxes",
      details: [
        {
          icon: "package",
          title: "Home stock list",
          text: "Home mode keeps the quantity on hand, a minimum level and a shopping list for what is missing.",
        },
        {
          icon: "boxes",
          title: "Lots, suppliers and reservations",
          text: "Business mode tracks stock by lot, with supplier details, reservations for planned batches and FIFO valuation.",
        },
        {
          icon: "check",
          title: "Receiving and counting",
          text: "Goods receiving records what arrived, barcode support speeds the entry up, and a stock count brings the record back to the shelf.",
        },
        {
          icon: "book-open",
          title: "One movement ledger",
          text: "Every receipt, usage, transfer and adjustment is a ledger entry, so the quantity on hand can be explained.",
        },
        {
          icon: "workflow",
          title: "What is available to brew",
          text: "Production sees which lots are available, and in what quantity, before a batch is planned.",
        },
      ],
    },
    tr: {
      summary:
        "Stok yönetimi çalışma alanıyla birlikte büyür. Ev listesi miktarları tutar; bira üretim tesisi lotları, tedarikçileri ve hareket defterini.",
      icon: "boxes",
      details: [
        {
          icon: "package",
          title: "Ev stok listesi",
          text: "Ev modu eldeki miktarı, alt sınırı ve eksik olanlar için alışveriş listesini tutar.",
        },
        {
          icon: "boxes",
          title: "Lotlar, tedarikçiler ve rezervasyonlar",
          text: "İşletme modu stoğu lot bazında izler; tedarikçi bilgileri, planlanan partiler için rezervasyonlar ve FIFO değerlemesiyle.",
        },
        {
          icon: "check",
          title: "Mal kabul ve sayım",
          text: "Mal kabul neyin geldiğini kaydeder, barkod desteği girişi hızlandırır ve stok sayımı kaydı rafa yeniden eşitler.",
        },
        {
          icon: "book-open",
          title: "Tek hareket defteri",
          text: "Her giriş, kullanım, transfer ve düzeltme bir defter kaydıdır; böylece eldeki miktar açıklanabilir.",
        },
        {
          icon: "workflow",
          title: "Üretime açık lotlar",
          text: "Üretim, parti planlanmadan önce hangi lotların ne kadar kullanılabilir olduğunu görür.",
        },
      ],
    },
  },
  "inventory-costing/recipe-and-batch-costs": {
    en: {
      summary:
        "Cost is shown at the level the workspace uses: a planned recipe in Home mode, the recorded batch and the litre in Business mode.",
      icon: "pie-chart",
      details: [
        {
          icon: "calculator",
          title: "Optional recipe cost",
          text: "Homebrewers can switch recipe costing on to see the planned material cost before they brew.",
        },
        {
          icon: "bar-chart-3",
          title: "Batch and per-litre cost",
          text: "In Business mode a batch reports its material cost and its cost per litre, taken from the FIFO lot prices that were used.",
        },
        {
          icon: "package",
          title: "Cost per bottle and per serving",
          text: "The package size turns a batch cost into a bottle or serving cost.",
        },
        {
          icon: "gauge",
          title: "Costs from recorded values",
          text: "Estimates use the lot prices in stock and the quantities recorded on the batch. They are not entered by hand.",
        },
      ],
    },
    tr: {
      summary:
        "Maliyet, çalışma alanının kullandığı düzeyde gösterilir: ev modunda planlanan reçete, işletme modunda kaydedilen parti ve litre.",
      icon: "pie-chart",
      details: [
        {
          icon: "calculator",
          title: "İsteğe bağlı reçete maliyeti",
          text: "Ev biracıları reçete maliyetini açarak demlemeden önce planlanan malzeme maliyetini görebilir.",
        },
        {
          icon: "bar-chart-3",
          title: "Parti ve litre başına maliyet",
          text: "İşletme modunda parti, kullanılan FIFO lot fiyatlarından malzeme maliyetini ve litre başına maliyetini raporlar.",
        },
        {
          icon: "package",
          title: "Şişe ve servis maliyeti",
          text: "Ambalaj boyutu parti maliyetini şişe ya da servis maliyetine çevirir.",
        },
        {
          icon: "gauge",
          title: "Kayıtlı değerlerden maliyet",
          text: "Tahminler stoktaki lot fiyatlarını ve partide kaydedilen miktarları kullanır. Elle girilmez.",
        },
      ],
    },
  },
  "production-management/production-board-and-operator-view": {
    en: {
      summary:
        "A production board shows the brewery by stage and tank, and an operator gets a task list for today.",
      icon: "factory",
      details: [
        {
          icon: "layers",
          title: "The board, by stage and tank",
          text: "The production board groups batches by the stage they are in and the tank they occupy, so the floor can be read in one look.",
        },
        {
          icon: "check",
          title: "The operator Today list",
          text: "Each operator opens a Today list of the tasks that belong to that shift.",
        },
        {
          icon: "users",
          title: "A dashboard for the role",
          text: "The dashboard and the saved views follow the role, so a brewmaster and an operator do not start on the same screen.",
        },
        {
          icon: "radio",
          title: "An operator display",
          text: "A production-floor iPad shows the operator display, with the current task and its step in view.",
        },
        {
          icon: "calendar-days",
          title: "Tank rounds and the weekly calendar",
          text: "The daily tank round records a pass through the vessels, and the weekly tank calendar prints for the wall.",
        },
      ],
    },
    tr: {
      summary:
        "Üretim panosu tesisi aşamaya ve tanka göre gösterir; operatör bugünün görev listesini alır.",
      icon: "factory",
      details: [
        {
          icon: "layers",
          title: "Pano, aşama ve tanka göre",
          text: "Üretim panosu partileri bulundukları aşamaya ve tuttukları tanka göre gruplar; saha tek bakışta okunur.",
        },
        {
          icon: "check",
          title: "Operatörün Bugün listesi",
          text: "Her operatör o vardiyaya ait görevlerin Bugün listesini açar.",
        },
        {
          icon: "users",
          title: "Role göre pano",
          text: "Pano ve kayıtlı görünümler rolü izler; baş biracı ile operatör aynı ekrandan başlamaz.",
        },
        {
          icon: "radio",
          title: "Operatör ekranı",
          text: "Üretim alanındaki iPad operatör ekranını gösterir; güncel görev ve adımı görünürdedir.",
        },
        {
          icon: "calendar-days",
          title: "Tank turları ve haftalık takvim",
          text: "Günlük tank turu kaplarda bir geçişi kaydeder; haftalık tank takvimi duvar için yazdırılır.",
        },
      ],
    },
  },
  "production-management/tank-and-batch-movements": {
    en: {
      summary:
        "Beer moves between vessels during a batch. Each transfer, split and blend is recorded with its volumes and losses.",
      icon: "arrow-left-right",
      details: [
        {
          icon: "gauge",
          title: "What a tank carries",
          text: "A tank shows its current occupancy, status, pressure limit and cleaning status.",
        },
        {
          icon: "arrow-left-right",
          title: "Transfers with volumes and losses",
          text: "A transfer records how much moved between the vessels and what was lost on the way.",
        },
        {
          icon: "layers",
          title: "Split a batch",
          text: "One batch can be split across several tanks, and each part keeps its own record.",
        },
        {
          icon: "plus",
          title: "Merge with a calculated blend",
          text: "Two batches can be merged, and the calculation engine reports the blend properties.",
        },
        {
          icon: "calendar-days",
          title: "Conflicts and scheduling",
          text: "The tank schedule checks capacity before a batch is assigned, so two batches do not claim the same vessel.",
        },
      ],
    },
    tr: {
      summary:
        "Bira parti boyunca kaplar arasında hareket eder. Her transfer, bölme ve harman hacimleri ve kayıplarıyla kaydedilir.",
      icon: "arrow-left-right",
      details: [
        {
          icon: "gauge",
          title: "Bir tankın taşıdığı",
          text: "Tank mevcut doluluğunu, durumunu, basınç sınırını ve temizlik durumunu gösterir.",
        },
        {
          icon: "arrow-left-right",
          title: "Hacim ve kayıpla transfer",
          text: "Transfer, kaplar arasında ne kadar taşındığını ve yolda ne kaybedildiğini kaydeder.",
        },
        {
          icon: "layers",
          title: "Partiyi bölmek",
          text: "Bir parti birkaç tanka bölünebilir; her parça kendi kaydını tutar.",
        },
        {
          icon: "plus",
          title: "Hesaplanan harmanla birleştirme",
          text: "İki parti birleştirilebilir; hesap motoru harman özelliklerini raporlar.",
        },
        {
          icon: "calendar-days",
          title: "Çakışma ve çizelgeleme",
          text: "Tank çizelgesi parti atanmadan önce kapasiteyi denetler; iki parti aynı kabı talep etmez.",
        },
      ],
    },
  },
  "production-management/production-records": {
    en: {
      summary:
        "The planned process and the work that actually happened stay in one record, with the operator, the deviations and the corrective decisions.",
      icon: "workflow",
      details: [
        {
          icon: "user-check",
          title: "Who did what, and what was measured",
          text: "Each completed step carries the operator identity, the completion and the actual measurement.",
        },
        {
          icon: "shield-check",
          title: "Deviations and decisions",
          text: "A deviation is recorded with the corrective decision that followed it, instead of a silent edit.",
        },
        {
          icon: "link",
          title: "Traceability from lot to packaging",
          text: "An ingredient lot can be followed to the packaging runs it reached, and a recall report lists the batches that used it.",
        },
        {
          icon: "users",
          title: "Several operators, several batches",
          text: "More than one operator can work at the same time, and several batches can be active together.",
        },
        {
          icon: "lock-keyhole",
          title: "An audit trail on closed records",
          text: "A change to a closed production record stays visible in the audit trail.",
        },
        {
          icon: "shield-check",
          title: "A warning on an unclean tank",
          text: "If a tank without a valid cleaning record is assigned to a batch, the workspace raises a warning.",
        },
        {
          icon: "arrow-right",
          title: "Shift handover",
          text: "Open alerts and production notes pass to the next shift in the handover, so nothing arrives without context.",
        },
      ],
    },
    tr: {
      summary:
        "Planlanan süreç ile gerçekte yapılan iş tek kayıtta kalır; operatör, sapmalar ve düzeltici kararlarla birlikte.",
      icon: "workflow",
      details: [
        {
          icon: "user-check",
          title: "Kim ne yaptı, ne ölçüldü",
          text: "Tamamlanan her adım operatör kimliğini, tamamlanmayı ve gerçek ölçümü taşır.",
        },
        {
          icon: "shield-check",
          title: "Sapmalar ve kararlar",
          text: "Sapma, arkasından gelen düzeltici kararla birlikte kaydedilir; sessiz düzenleme yapılmaz.",
        },
        {
          icon: "link",
          title: "Lottan paketlemeye izlenebilirlik",
          text: "Bir malzeme lotu ulaştığı paketleme çalışmalarına kadar izlenebilir; geri çağırma raporu onu kullanan partileri listeler.",
        },
        {
          icon: "users",
          title: "Birkaç operatör, birkaç parti",
          text: "Birden fazla operatör aynı anda çalışabilir ve birkaç parti birlikte etkin olabilir.",
        },
        {
          icon: "lock-keyhole",
          title: "Kapanmış kayıtlarda denetim izi",
          text: "Kapanmış bir üretim kaydındaki değişiklik denetim izinde görünür kalır.",
        },
        {
          icon: "shield-check",
          title: "Kirli tanka uyarı",
          text: "Geçerli temizlik kaydı olmayan bir tank partiye atanırsa çalışma alanı uyarı verir.",
        },
        {
          icon: "arrow-right",
          title: "Vardiya devri",
          text: "Açık uyarılar ve üretim notları vardiya devriyle bir sonraki vardiyaya geçer; hiçbir şey bağlamsız kalmaz.",
        },
      ],
    },
  },
  "quality-laboratory/product-specifications": {
    en: {
      summary:
        "A beer is released against ranges that were set before it was brewed. Specifications connect a recipe to the measurements that decide its release.",
      icon: "badge-check",
      details: [
        {
          icon: "calculator",
          title: "Ranges tied to the recipe",
          text: "ABV, OG, FG, IBU, colour and pH have target ranges that belong to the recipe and not to a separate sheet.",
        },
        {
          icon: "flask-conical",
          title: "Beyond the recipe values",
          text: "Dissolved oxygen, turbidity, diacetyl and microbiology parameters are part of the same specification.",
        },
        {
          icon: "shield-check",
          title: "Out-of-range warnings",
          text: "A measurement outside its range raises a warning and stays as a deviation record.",
        },
        {
          icon: "link",
          title: "A review tied to the version",
          text: "A quality review links to the batch and to the recipe version that the batch used.",
        },
      ],
    },
    tr: {
      summary:
        "Bir bira, demlenmeden önce belirlenen aralıklara göre serbest bırakılır. Spesifikasyonlar reçeteyi, serbest bırakmayı belirleyen ölçümlerle birleştirir.",
      icon: "badge-check",
      details: [
        {
          icon: "calculator",
          title: "Reçeteye bağlı aralıklar",
          text: "ABV, OG, FG, IBU, renk ve pH hedef aralıkları ayrı bir sayfaya değil, reçeteye aittir.",
        },
        {
          icon: "flask-conical",
          title: "Reçete değerlerinin ötesi",
          text: "Çözünmüş oksijen, bulanıklık, diasetil ve mikrobiyoloji parametreleri aynı spesifikasyonun parçasıdır.",
        },
        {
          icon: "shield-check",
          title: "Aralık dışı uyarılar",
          text: "Aralığın dışına çıkan bir ölçüm uyarı verir ve sapma kaydı olarak kalır.",
        },
        {
          icon: "link",
          title: "Sürüme bağlı inceleme",
          text: "Kalite incelemesi partiyi ve partinin kullandığı reçete sürümünü birbirine bağlar.",
        },
      ],
    },
  },
  "quality-laboratory/laboratory-and-sensory-records": {
    en: {
      summary:
        "Analytical results and tasting scores stay with the batch they describe, and a correction is recorded rather than written over.",
      icon: "flask-conical",
      details: [
        {
          icon: "flask-conical",
          title: "Laboratory results",
          text: "pH, dissolved oxygen, CO₂, ABV and microbiology results are recorded against the batch.",
        },
        {
          icon: "book-open",
          title: "Tasting and sensory score",
          text: "Tasting notes, a sensory score and descriptive attributes give the batch a sensory record beside the numbers.",
        },
        {
          icon: "shield-check",
          title: "Corrections that stay visible",
          text: "A corrected result keeps the earlier value visible as a correction record.",
        },
        {
          icon: "users",
          title: "Panel and triangle tests",
          text: "A sensory panel and a triangle test can be recorded against the batch as their own workflow.",
        },
      ],
    },
    tr: {
      summary:
        "Analitik sonuçlar ve tadım puanları, tanımladıkları partiyle birlikte kalır; düzeltme eski değerin üzerine yazılmaz, kaydedilir.",
      icon: "flask-conical",
      details: [
        {
          icon: "flask-conical",
          title: "Laboratuvar sonuçları",
          text: "pH, çözünmüş oksijen, CO₂, ABV ve mikrobiyoloji sonuçları partiye kaydedilir.",
        },
        {
          icon: "book-open",
          title: "Tadım ve duyusal puan",
          text: "Tadım notları, duyusal puan ve tanımlayıcı nitelikler partinin sayıların yanında duyusal kaydını oluşturur.",
        },
        {
          icon: "shield-check",
          title: "Görünür kalan düzeltmeler",
          text: "Düzeltilen bir sonuç, önceki değeri düzeltme kaydı olarak görünür tutar.",
        },
        {
          icon: "users",
          title: "Panel ve üçgen testler",
          text: "Duyusal panel ve üçgen test, partiye kendi akışı olarak kaydedilebilir.",
        },
      ],
    },
  },
  "quality-laboratory/release-and-process-control": {
    en: {
      summary:
        "The decision to package a batch is recorded with its reason. Quality holds, rejections and releases stay traceable to the person who made them.",
      icon: "shield-check",
      details: [
        {
          icon: "shield-check",
          title: "Hold, reject or release",
          text: "A batch can be held, rejected or released, and each decision carries the reason it was made.",
        },
        {
          icon: "check",
          title: "Approval before packaging",
          text: "In business workflows, packaging waits for the release approval.",
        },
        {
          icon: "user-check",
          title: "Checkpoints and dual sign-off",
          text: "HACCP checkpoints record a dual sign-off where the workflow asks for two people.",
        },
      ],
    },
    tr: {
      summary:
        "Bir partinin paketlenmesi kararı gerekçesiyle kaydedilir. Kalite bekletmeleri, retler ve serbest bırakmalar, kararı veren kişiye kadar izlenebilir kalır.",
      icon: "shield-check",
      details: [
        {
          icon: "shield-check",
          title: "Beklet, reddet ya da serbest bırak",
          text: "Bir parti bekletilebilir, reddedilebilir ya da serbest bırakılabilir; her karar gerekçesini taşır.",
        },
        {
          icon: "check",
          title: "Paketlemeden önce onay",
          text: "İşletme akışlarında paketleme, serbest bırakma onayını bekler.",
        },
        {
          icon: "user-check",
          title: "Kontrol noktaları ve çift imza",
          text: "HACCP kontrol noktaları, akışın istediği yerde iki kişinin imzasını kaydeder.",
        },
      ],
    },
  },
  "packaging-compliance/packaging-runs-and-containers": {
    en: {
      summary:
        "A packaging run records what was packaged, in which container and with what loss.",
      icon: "package",
      details: [
        {
          icon: "package",
          title: "Container types and sizes",
          text: "Bottle, can, keg and UK cask container types have configurable sizes.",
        },
        {
          icon: "bar-chart-3",
          title: "Quantities, litres and losses",
          text: "A run records the quantity, the litres, the loss, the packaging efficiency and the lot codes.",
        },
        {
          icon: "layers",
          title: "Several containers, one batch",
          text: "One batch can be packaged into more than one container type in the same run.",
        },
        {
          icon: "gauge",
          title: "Carbonation and conditioning guidance",
          text: "Bottle priming, keg pressure carbonation, canning from the bright beer tank and cask conditioning each have guidance at the packaging step.",
        },
        {
          icon: "boxes",
          title: "Packaging material and empty weight",
          text: "The package material and its empty weight can be recorded for packaging reporting.",
        },
      ],
    },
    tr: {
      summary:
        "Paketleme çalışması neyin, hangi kapta ve ne kadar kayıpla paketlendiğini kaydeder.",
      icon: "package",
      details: [
        {
          icon: "package",
          title: "Kap türleri ve boyutları",
          text: "Şişe, kutu, keg ve UK cask kap türlerinin yapılandırılabilir boyutları vardır.",
        },
        {
          icon: "bar-chart-3",
          title: "Miktar, litre ve kayıp",
          text: "Çalışma miktarı, litreleri, kaybı, paketleme verimini ve lot kodlarını kaydeder.",
        },
        {
          icon: "layers",
          title: "Birkaç kap, tek parti",
          text: "Bir parti aynı çalışmada birden fazla kap türüne paketlenebilir.",
        },
        {
          icon: "gauge",
          title: "Karbonasyon ve olgunlaştırma rehberi",
          text: "Şişe priming, keg basınçlı karbonasyon, BBT'den kutulama ve cask olgunlaştırma için paketleme adımında rehberlik bulunur.",
        },
        {
          icon: "boxes",
          title: "Ambalaj malzemesi ve boş ağırlık",
          text: "Ambalaj malzemesi ve boş ağırlığı paketleme raporlaması için kaydedilebilir.",
        },
      ],
    },
  },
  "packaging-compliance/cleaning-and-cellar-process": {
    en: {
      summary:
        "Cleaning records and vessel readiness are connected, so a tank is only assigned when its cleaning record is valid.",
      icon: "droplets",
      details: [
        {
          icon: "flask-conical",
          title: "A CIP record",
          text: "A CIP record holds the chemical, the concentration, the temperature, the duration and the verification.",
        },
        {
          icon: "gauge",
          title: "Cleaning status and the last record",
          text: "Each tank shows its cleaning status and the record of the last clean.",
        },
        {
          icon: "shield-check",
          title: "A warning before assignment",
          text: "Assigning a tank without a valid cleaning record raises a warning.",
        },
        {
          icon: "gauge",
          title: "Spunding and forced carbonation",
          text: "Spunding and forced carbonation can be planned as part of the cellar process.",
        },
        {
          icon: "calculator",
          title: "Cask conditioning and finings",
          text: "For the UK market, cask conditioning and finings calculations sit with the cleaning and cellar records.",
        },
      ],
    },
    tr: {
      summary:
        "Temizlik kayıtları ve kap hazırlığı birbirine bağlıdır; bir tank ancak temizlik kaydı geçerliyse atanır.",
      icon: "droplets",
      details: [
        {
          icon: "flask-conical",
          title: "CIP kaydı",
          text: "CIP kaydı kimyasalı, konsantrasyonu, sıcaklığı, süreyi ve doğrulamayı tutar.",
        },
        {
          icon: "gauge",
          title: "Temizlik durumu ve son kayıt",
          text: "Her tank temizlik durumunu ve son temizliğin kaydını gösterir.",
        },
        {
          icon: "shield-check",
          title: "Atamadan önce uyarı",
          text: "Geçerli temizlik kaydı olmayan bir tankın atanması uyarı verir.",
        },
        {
          icon: "gauge",
          title: "Spunding ve zorlamalı karbonasyon",
          text: "Spunding ve zorlamalı karbonasyon mahzen sürecinin parçası olarak planlanabilir.",
        },
        {
          icon: "calculator",
          title: "Cask olgunlaştırma ve durultucu",
          text: "İngiltere pazarı için cask olgunlaştırma ve durultucu (finings) hesaplamaları temizlik ve mahzen kayıtlarının yanında yer alır.",
        },
      ],
    },
  },
  "packaging-compliance/labels-and-regulatory-reports": {
    en: {
      summary:
        "Production-side tax and label reporting is supported per jurisdiction. It does not replace an accounting or sales system.",
      icon: "landmark",
      details: [
        {
          icon: "landmark",
          title: "Tax methods per country",
          text: "Each supported jurisdiction has its own tax calculation method and reporting template.",
        },
        {
          icon: "layers",
          title: "The reporting scope",
          text: "The reporting scope covers US TTB, UK HMRC, Australia ATO, Germany Zoll and Türkiye.",
        },
        {
          icon: "calculator",
          title: "ABV or Plato",
          text: "The tax calculation follows the jurisdiction, on ABV or on Plato.",
        },
        {
          icon: "badge-check",
          title: "Label information",
          text: "Label details such as ABV, lot code, allergens and nutrition are supported where the requirement is confirmed.",
        },
        {
          icon: "pie-chart",
          title: "Deposit and packaging reports",
          text: "Deposit-return and packaging (EPR) reports can be produced from the packaging records.",
        },
      ],
    },
    tr: {
      summary:
        "Üretim tarafı vergi ve etiket raporlaması yargı bölgesine göre desteklenir. Muhasebe ya da satış sisteminin yerini almaz.",
      icon: "landmark",
      details: [
        {
          icon: "landmark",
          title: "Ülkeye göre vergi yöntemleri",
          text: "Desteklenen her yargı bölgesinin kendi vergi hesaplama yöntemi ve rapor şablonu vardır.",
        },
        {
          icon: "layers",
          title: "Raporlama kapsamı",
          text: "Raporlama kapsamı ABD TTB, Birleşik Krallık HMRC, Avustralya ATO, Almanya Zoll ve Türkiye'yi içerir.",
        },
        {
          icon: "calculator",
          title: "ABV ya da Plato",
          text: "Vergi hesabı yargı bölgesini izler; ABV ya da Plato üzerinden yapılır.",
        },
        {
          icon: "badge-check",
          title: "Etiket bilgileri",
          text: "ABV, lot kodu, alerjenler ve besin değerleri gibi etiket ayrıntıları, gereklilik doğrulandığı yerde desteklenir.",
        },
        {
          icon: "pie-chart",
          title: "Depozito ve ambalaj raporları",
          text: "Depozito iadesi ve ambalaj (EPR) raporları paketleme kayıtlarından üretilebilir.",
        },
      ],
    },
  },
  "team-notifications/home-and-business-workspaces": {
    en: {
      summary:
        "A workspace runs in Home or Business mode. Switching modes keeps the recipes and the batch history.",
      icon: "layers",
      details: [
        {
          icon: "layers",
          title: "Chosen at the start, changed later",
          text: "The mode is chosen during onboarding and can be changed later in workspace settings.",
        },
        {
          icon: "book-open",
          title: "Business fields stay out of the way",
          text: "Home mode hides the advanced business fields, so a simple brew record stays simple.",
        },
        {
          icon: "users",
          title: "Collaborate on a recipe or batch",
          text: "In Home mode a recipe or a batch can be shared by invitation.",
        },
        {
          icon: "shield-check",
          title: "Nothing is deleted on a mode change",
          text: "A mode change keeps the recipes and the history; records that are hidden are not deleted.",
        },
      ],
    },
    tr: {
      summary:
        "Bir çalışma alanı Ev ya da İşletme modunda çalışır. Mod değiştirmek reçeteleri ve parti geçmişini korur.",
      icon: "layers",
      details: [
        {
          icon: "layers",
          title: "Başta seçilir, sonra değişir",
          text: "Mod ilk kurulumda seçilir ve daha sonra çalışma alanı ayarlarından değiştirilebilir.",
        },
        {
          icon: "book-open",
          title: "İşletme alanları görünümden uzak durur",
          text: "Ev modu gelişmiş işletme alanlarını gizler; sade bir demleme kaydı sade kalır.",
        },
        {
          icon: "users",
          title: "Reçete ya da parti üzerinde iş birliği",
          text: "Ev modunda bir reçete ya da parti davetle paylaşılabilir.",
        },
        {
          icon: "shield-check",
          title: "Mod değişiminde hiçbir şey silinmez",
          text: "Mod değişimi reçeteleri ve geçmişi korur; gizlenen kayıtlar silinmez.",
        },
      ],
    },
  },
  "team-notifications/team-roles-and-shared-devices": {
    en: {
      summary:
        "A business workspace works by role. Invitations, permissions and a shared production iPad keep the right person in the right place.",
      icon: "users",
      details: [
        {
          icon: "users",
          title: "Time-limited invitations",
          text: "A user receives an invitation that expires, and the invitation carries one or more roles.",
        },
        {
          icon: "user-check",
          title: "The role set",
          text: "Owner, brewmaster, operator, quality, warehouse and read-only auditor roles are available.",
        },
        {
          icon: "layers",
          title: "Custom roles and scope",
          text: "A role can be custom, can be copied, can join a permission group and can be limited to a vessel or an area.",
        },
        {
          icon: "badge-check",
          title: "A view per person and per role",
          text: "A person-by-permission overview shows who can do what, and each role has its own opening screen.",
        },
        {
          icon: "lock-keyhole",
          title: "A shared production iPad",
          text: "The shared iPad uses a personal PIN, fast user switching and an automatic lock, so one device serves a whole shift.",
        },
      ],
    },
    tr: {
      summary:
        "İşletme çalışma alanı rolle çalışır. Davetler, izinler ve ortak üretim iPad'i doğru kişiyi doğru yerde tutar.",
      icon: "users",
      details: [
        {
          icon: "users",
          title: "Süreli davetler",
          text: "Kullanıcı süresi dolan bir davet alır ve davet bir ya da daha fazla rol taşır.",
        },
        {
          icon: "user-check",
          title: "Rol seti",
          text: "Sahip, baş biracı, operatör, kalite, depo ve salt okunur denetçi rolleri bulunur.",
        },
        {
          icon: "layers",
          title: "Özel roller ve kapsam",
          text: "Bir rol özel olabilir, kopyalanabilir, bir izin grubuna katılabilir ve bir kap ya da alanla sınırlanabilir.",
        },
        {
          icon: "badge-check",
          title: "Kişi ve rol başına görünüm",
          text: "Kişi bazında izin özeti kimin neyi yapabildiğini gösterir; her rolün kendi açılış ekranı vardır.",
        },
        {
          icon: "lock-keyhole",
          title: "Ortak üretim iPad'i",
          text: "Ortak iPad kişisel PIN, hızlı kullanıcı geçişi ve otomatik kilit kullanır; böylece tek cihaz bütün bir vardiyaya hizmet eder.",
        },
      ],
    },
  },
  "team-notifications/notifications-and-approvals": {
    en: {
      summary:
        "One notification record stays the same across devices. It carries who acknowledged what, and which approvals are still open.",
      icon: "activity",
      details: [
        {
          icon: "radio",
          title: "One inbox, three delivery paths",
          text: "In-app inbox, push notifications and an optional daily email summary all read from the same notification record.",
        },
        {
          icon: "timer",
          title: "Priority, quiet hours and grouping",
          text: "Three priority levels, quiet hours, grouped alerts and a notification history keep the inbox usable at a busy brew day.",
        },
        {
          icon: "check",
          title: "Acknowledge, snooze or resolve",
          text: "A notification can be acknowledged, snoozed, ignored or resolved, and each action leaves an event record.",
        },
        {
          icon: "arrow-right",
          title: "Shift routing and handover",
          text: "In Business mode a notification follows shift routing, escalates to the next responsible person and passes in the handover.",
        },
        {
          icon: "user-check",
          title: "Approval queues",
          text: "Recipe approval, quality release and other role-based approvals wait in one queue beside the notifications.",
        },
      ],
    },
    tr: {
      summary:
        "Tek bildirim kaydı cihazlar arasında aynı kalır. Kimin neyi onayladığını ve hangi onayların hâlâ açık olduğunu taşır.",
      icon: "activity",
      details: [
        {
          icon: "radio",
          title: "Tek gelen kutusu, üç iletim yolu",
          text: "Uygulama içi gelen kutusu, anlık bildirimler ve isteğe bağlı günlük e-posta özeti aynı bildirim kaydını okur.",
        },
        {
          icon: "timer",
          title: "Öncelik, sessiz saatler ve gruplama",
          text: "Üç öncelik düzeyi, sessiz saatler, gruplanmış uyarılar ve bildirim geçmişi gelen kutusunu yoğun bir demleme gününde kullanılabilir tutar.",
        },
        {
          icon: "check",
          title: "Onayla, ertele ya da çöz",
          text: "Bir bildirim onaylanabilir, ertelenebilir, yok sayılabilir ya da çözülebilir; her eylem bir olay kaydı bırakır.",
        },
        {
          icon: "arrow-right",
          title: "Vardiya yönlendirmesi ve devir",
          text: "İşletme modunda bir bildirim vardiya yönlendirmesini izler, bir sonraki sorumluya yükseltilir ve vardiya devrinde aktarılır.",
        },
        {
          icon: "user-check",
          title: "Onay kuyrukları",
          text: "Reçete onayı, kalite serbest bırakma ve diğer role bağlı onaylar bildirimlerin yanında tek kuyrukta bekler.",
        },
      ],
    },
  },
};

/** The copy of one capability page. Throws when the key was never written. */
export function capabilityCopy(key: string): CapabilityPageCopy {
  const copy = breweryOperationsCapabilities[key];
  if (!copy) {
    throw new Error(`capabilities/brewery-operations.ts: no copy for "${key}".`);
  }
  return copy;
}

type CapabilitySlugSection = Parameters<typeof capabilitySlugs>[1][number];

/** Add the item count that the slug rule reads to each section of a feature. */
function toCapabilitySlugSections(
  sections: readonly (typeof features)[number]["sections"][number][],
): Parameters<typeof capabilitySlugs>[1] {
  return sections.map((section) => {
    const candidate = section as { items?: readonly unknown[]; itemCount?: number };
    const itemCount = candidate.itemCount ?? candidate.items?.length ?? 0;
    return { ...section, itemCount } as unknown as CapabilitySlugSection;
  });
}

/** The capability pages that the slug rule plans for this category, in feature order. */
const plannedKeys: readonly string[] = features
  .filter((feature) => featureCategoryId(feature.slug) === capabilityCategory)
  .flatMap((feature) =>
    capabilityPages(
      capabilitySlugs(feature.slug, toCapabilitySlugSections(feature.sections)),
    ).map((capability) => `${feature.slug}/${capability.slug}`),
  );

const writtenKeys: readonly string[] = Object.keys(breweryOperationsCapabilities);

const missingKeys = plannedKeys.filter((key) => !writtenKeys.includes(key));
const extraKeys = writtenKeys.filter((key) => !plannedKeys.includes(key));

if (missingKeys.length > 0 || extraKeys.length > 0) {
  throw new Error(
    `capabilities/brewery-operations.ts: the copy keys do not match the planned capability pages. Missing: ${missingKeys.join(", ") || "none"}. Extra: ${extraKeys.join(", ") || "none"}.`,
  );
}

for (const key of writtenKeys) {
  const copy = breweryOperationsCapabilities[key];
  if (copy && (!copy.en.summary.trim() || !copy.tr.summary.trim())) {
    throw new Error(`capabilities/brewery-operations.ts: "${key}" needs a summary in both languages.`);
  }
}
