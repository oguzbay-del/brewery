/**
 * WP-14 capability page content.
 *
 * This file holds the page copy for capability sections, in English and in Turkish.
 * It covers one product category only: `recipes-and-process` (WP-14a). The other three
 * categories get their own entries in WP-14b (`brewing-and-fermentation`), WP-14c
 * (`brewery-operations`) and WP-14d (`platform-and-data`). A feature that has no entry
 * here keeps its raw `items` list, so no page changes today.
 *
 * One entry per feature, keyed by the feature slug. Sections are listed in the order of
 * `sections` in `./features.ts` and `./features.tr.ts`. `./features.ts` attaches the
 * English list and `./features.tr.ts` attaches the Turkish list, so both languages are
 * checked against the same section list at build time.
 *
 * Copy rules used here:
 * - Sources only. Every sentence expands an existing `intro` or `items` value of the
 *   section, or the `summary`, `question`, `capabilities`, `modes` or `note` of the parent
 *   feature. No feature, integration, number, date, price or certification is added.
 * - Planned wording stays planned. Sentences keep "may be evaluated", "planned",
 *   "candidate", "subject to validation" where the source data has them.
 * - One detail per item. `details.length` must equal `items.length`, in the same order,
 *   so a reader can always match a detail with its source item.
 * - English is written in ASD-STE100 style: short sentences, active voice, one idea each.
 * - Turkish follows `TR-GLOSSARY.md`. Meaning is translated, not word order.
 */

/** One expanded item of a capability section. */
export type CapabilityDetail = {
  /** Two to six words. Used as the label of the detail row. */
  title: string;
  /** One or two sentences in plain words for a brewer. */
  text: string;
};

/** The page copy of one capability section. */
export type CapabilityCopy = {
  /** One or two sentences. This is the lead of the capability page. */
  summary: string;
  /** One entry for every item of the section, in the order of `items`. */
  details: readonly CapabilityDetail[];
  /** One sentence: what the brewer can decide or check with this. */
  outcome: string;
};

/** The capability content of one feature. */
export type FeatureCapabilityContent = {
  /** Feature slug, the same value in `./features.ts` and `./features.tr.ts`. */
  slug: string;
  /** One entry per section, in the order of the sections of the feature. */
  sections: readonly CapabilityCopy[];
};

/**
 * English capability content for the `recipes-and-process` category.
 *
 * The three features below are the three features of that category in `./categories.ts`.
 * Every section of these features has at least three items, so every section here becomes
 * a capability page under `/features/<slug>/<capability>/`.
 */
export const capabilityContentEn: readonly FeatureCapabilityContent[] = [
  {
    slug: "recipe-design",
    sections: [
      {
        summary:
          "GRISTORA is designed to take more than one kind of start, so you can begin from nothing, from a template, or from a recipe you already have. Every path ends in the same recipe record and the same editor.",
        details: [
          {
            title: "Blank recipe with guidance",
            text: "Start from an empty recipe and add each ingredient with suggestions that follow the style you selected and the targets you set. The guidance helps you check the recipe as you build it, and it never replaces your own decisions about the formulation.",
          },
          {
            title: "Style-based starter templates",
            text: "Choose a starter template that follows a published style guide, then adapt it to your equipment and your batch size. A template is only a starting point, so you can change any value in it before you save it as a recipe of your own.",
          },
          {
            title: "Copy or create a version",
            text: "Copy an existing recipe when you want to change one part of it, or create a deliberate new version when the change is significant. Both paths keep the history readable, so you can see later what was copied and what was changed.",
          },
          {
            title: "Import paths under evaluation",
            text: "Possible import paths for BeerXML, BeerJSON, BeerSmith .bsmx, Brewfather and Brewer's Friend files may be evaluated. Each format would need its own validation and mapping of ingredients, equipment, styles and units before compatibility is claimed, so no format is presented as supported today.",
          },
        ],
        outcome:
          "You can choose the entry point that fits the work in front of you, and you can confirm which recipe and which version you are about to brew.",
      },
      {
        summary:
          "The recipe editor is designed to show what a change does before you brew. You can adjust one value and see the rest of the recipe respond, with the recipe checks in the same view.",
        details: [
          {
            title: "Every part of the recipe",
            text: "Edit fermentables, hops, yeast, miscellaneous ingredients, and the mash, boil and fermentation details in one place. The whole recipe stays in a single record, so a change to one step is visible next to the steps around it.",
          },
          {
            title: "Balanced target adjustments",
            text: "Adjust grain percentages and the targets for OG, IBU or colour while keeping the values you selected in balance. The editor shows the effect on the rest of the formulation, so you can read the trade-off before brew day.",
          },
          {
            title: "Convert and substitute",
            text: "Turn an all-grain recipe into an extract recipe and back again, substitute ingredients, and round quantities to values you can buy or measure. The conversion keeps the recipe readable instead of hiding the work you did.",
          },
          {
            title: "Scale with your equipment",
            text: "Scale a recipe by batch volume, brewhouse efficiency or your equipment profile, and let the losses be recalculated with it. The scaled numbers follow the equipment you recorded rather than a generic average.",
          },
          {
            title: "Checks and corrections",
            text: "Review recipe checks, warnings and one-step correction suggestions while you work. Each suggestion points at the value that causes the warning, so you can accept the fix or keep your own number.",
          },
        ],
        outcome:
          "You can decide which change to keep before brew day, instead of finding out on the day itself.",
      },
      {
        summary:
          "GRISTORA is designed to keep the style reference and the version history behind a recipe in one place. A published version does not change, and every batch keeps the version it used.",
        details: [
          {
            title: "Published and custom guides",
            text: "Check recipes against the BJCP 2021 guide, the BJCP mead and cider guidance and the Brewers Association style guides, and use a custom guide of your own. The guide you select sets the ranges that the recipe is measured against.",
          },
          {
            title: "Map between style guides",
            text: "Compare style ranges and map one recipe between guides, so you can see how the same beer is described in a different guide. The mapping keeps the recipe itself unchanged while the reference changes.",
          },
          {
            title: "Two versions side by side",
            text: "Compare two recipes, or two versions of one recipe, side by side and value by value. This is how you find the change that made a batch better, instead of guessing from memory.",
          },
          {
            title: "Draft, review and approval",
            text: "Published versions stay unchanged once they are published. In a business workspace a recipe moves through draft, review and approval, so the change is recorded and a second person can check it.",
          },
          {
            title: "Locked and referenced versions",
            text: "Lock a recipe against accidental edits and keep the version that each batch used. When you open a batch later, you can read the exact formulation it was brewed from.",
          },
        ],
        outcome:
          "You can say which version a batch was brewed from, and which change is worth repeating.",
      },
      {
        summary:
          "A recipe library is designed to stay useful as the collection grows. Search, filters and labels keep recipes easy to find, and the archive keeps the history without hiding it.",
        details: [
          {
            title: "Find recipes fast",
            text: "Organise recipes and batches with search, filters, folders and labels, so a recipe is a few seconds away. The same tools work on a small collection and on a large one.",
          },
          {
            title: "Your own list columns",
            text: "Pin the recipes you use often, and choose which columns appear in recipe lists. The list then shows the values you check first, and the rest of the recipe stays one step away.",
          },
          {
            title: "Beer, mead, cider and seltzer",
            text: "Beer, mead, cider and seltzer recipes are supported, including all-grain, extract, partial mash and BIAB approaches. One library holds them all, so the same workflow covers what you brew.",
          },
          {
            title: "Notes and custom fields",
            text: "Keep recipe notes, colour choices, images and custom fields with the recipe. Information that belongs to the beer stays next to the numbers instead of in a separate file.",
          },
          {
            title: "Archive without overwriting",
            text: "Archive and restore recipe history without silently overwriting published versions. Restoring brings an older recipe back as a new entry in the history, so the record stays honest.",
          },
        ],
        outcome:
          "You can find the recipe you mean, and you can show later which version of it you used.",
      },
    ],
  },
  {
    slug: "brewing-calculations",
    sections: [
      {
        summary:
          "The calculation engine is designed to produce the core recipe values from inputs you can see and check. Every result states the method behind it, so the number can be reviewed and repeated.",
        details: [
          {
            title: "Gravity, attenuation and ABV",
            text: "Original and final gravity, apparent attenuation and alcohol by volume are calculated from the recorded recipe and the readings you enter. These values describe the fermentable profile together, so they stay together in the batch summary.",
          },
          {
            title: "Bitterness with your method",
            text: "Bitterness is calculated with Tinseth as the default method, and the behaviour of late additions, whirlpool and hop stands is taken into account. You can read which additions produce the bitterness instead of seeing one number only.",
          },
          {
            title: "Colour estimates",
            text: "Colour estimates are available with a selectable calculation approach, so the result matches the reference you work with. The chosen approach is kept with the recipe, so two people read the same recipe the same way.",
          },
          {
            title: "Fermentation adjustments",
            text: "Mash temperature and yeast tolerance adjustments change the fermentation estimate, because these two factors decide how far attenuation goes in practice. The adjusted estimate stays next to the unadjusted one.",
          },
          {
            title: "Volume chain",
            text: "Batch, kettle, trub and volume-chain calculations follow the water and the wort through the steps of the brew. The result explains where volume was lost, so the target volume is not a surprise at the end of brew day.",
          },
        ],
        outcome:
          "You can check where each core number came from before you accept the recipe.",
      },
      {
        summary:
          "The engine is designed to carry specialist models beside the core set. Each model uses assumptions that you can read and change, so a specialist result stays understandable.",
        details: [
          {
            title: "Hop ageing and alpha acids",
            text: "Hop-ageing and alpha-acid adjustments work from the inputs you supply, such as the age of the hop and its stated alpha-acid value. The calculation shows the effect on bitterness, so an old hop is not treated like a fresh one.",
          },
          {
            title: "Starter growth and pitching",
            text: "Starter growth and pitching calculations help you plan a yeast starter before brew day. The result ties the starter size to the batch you plan, so the pitch becomes a decision you can explain.",
          },
          {
            title: "Carbonation and priming",
            text: "Carbonation and priming are calculated for bottles and for kegs, including keg headspace and pressure limits. The tool shows the limits it uses and the value it assumes.",
          },
          {
            title: "Mead and wine",
            text: "Mead and wine fermentation calculations include corrected handling of yeast assimilable nitrogen (YAN), which behaves differently from beer wort. The corrections are visible in the calculation instead of hidden in a default.",
          },
          {
            title: "Tools for other brews",
            text: "Extract, partial-boil, dilution and no-chill calculation tools sit in the same engine as the core set. You use them for the brew you actually plan, not for a different product.",
          },
        ],
        outcome:
          "You can plan a specialist batch with the same engine and the same explanation as a normal one.",
      },
      {
        summary:
          "Technical transparency is a product principle, so a key result can be opened and read. The engine version is stored with the result, which makes an older number reproducible.",
        details: [
          {
            title: "How it was calculated",
            text: "Key results open a “How it was calculated” view that lists the inputs and the method used. You can read the reasoning behind a number without leaving the recipe or the batch.",
          },
          {
            title: "Engine version with the result",
            text: "The calculation engine version is stored with each saved result. When the engine changes, an older result still shows the version that produced it, so the number can be reproduced later.",
          },
          {
            title: "One internal unit system",
            text: "Internal values stay SI-based, and regional display and unit conversion happen at the point where you read the value. Metric and US units therefore describe the same calculation, not two different ones.",
          },
          {
            title: "Checked at every release",
            text: "Reference test vectors and golden-recipe validation are run for every engine release. A change in a result is then a known change with a known reason, and not a silent difference between two versions.",
          },
        ],
        outcome:
          "You can decide whether to trust a number, because its inputs, its method and its engine version are all visible.",
      },
      {
        summary:
          "Some methods sit apart from the core calculation set and are selected when the brew calls for them. Method choice and defaults stay in calculation settings, so the same recipe is calculated the same way each time.",
        details: [
          {
            title: "Alternative bitterness and colour",
            text: "No-chill IBU, hop-oil ratios, BU:GU and alternative IBU and colour methods are available beside the default set. You pick the method that matches the reference you compare your recipe against.",
          },
          {
            title: "Fruit, pH and acidity",
            text: "Fruit additions, pH temperature correction and total-acidity adjustment support cider and wine work. The pH correction uses the temperature of the measurement, so a warm sample is not read as a cold one.",
          },
          {
            title: "Sour and barrel work",
            text: "Sour and mixed fermentation targets and barrel-ageing calculations support long and unusual fermentations. The targets are recorded with the recipe, so the plan is visible when the beer is reviewed later.",
          },
          {
            title: "Keg line balance",
            text: "Keg line-balance tools use hose diameter, hose length and serving pressure to describe the beer path from tank to tap. The result helps you check serving behaviour before you build the line.",
          },
          {
            title: "Method selection and defaults",
            text: "Method selection and advanced defaults live in calculation settings. A brewery can set one method once and calculate every recipe the same way, and a home workspace can keep the default it prefers.",
          },
        ],
        outcome:
          "You can compare a recipe against the method you actually use, and keep that choice recorded.",
      },
    ],
  },
  {
    slug: "water-mash-yeast",
    sections: [
      {
        summary:
          "Water planning is designed to start from your real source water and to end at a target profile you can measure. The report behind each profile stays with the recipe.",
        details: [
          {
            title: "Source and target profiles",
            text: "Save a profile for your source water and a second profile for the target style or recipe. Working with two profiles makes the gap between them visible instead of leaving it in your head.",
          },
          {
            title: "Laboratory water report",
            text: "Enter a laboratory water report and manage the ion concentrations it contains. The numbers then come from a real report, so the salt plan is built on your water and not on a city average.",
          },
          {
            title: "Salt and acid additions",
            text: "Calculate salt additions and acid adjustments from the source profile and the target profile. Each addition is shown with the value it produces, so you can change one salt and read the effect.",
          },
          {
            title: "Ion balance and hardness",
            text: "Review ion balance, hardness and regional hardness units in the same view. The units follow the region you work in, so a profile can be compared with local practice.",
          },
          {
            title: "Keep the report used",
            text: "Compare water profiles and keep the report that a recipe used. When you brew that recipe again, the water plan starts from the same facts.",
          },
        ],
        outcome:
          "You can confirm that the water plan still fits the recipe before you mix the salts.",
      },
      {
        summary:
          "The mash plan connects ingredient choices, temperatures and volumes into one schedule. It is designed to sit beside the recipe, so the plan changes when the recipe changes.",
        details: [
          {
            title: "One mash schedule",
            text: "Build a mash schedule with rests, temperatures, durations and infusion steps. The schedule reads like the work on the day, so you can check every step before you start.",
          },
          {
            title: "Mash pH estimation",
            text: "Mash pH is estimated with the model you select, and the model choice stays visible with the result. You can compare two models when the estimate matters for the brew.",
          },
          {
            title: "Decoction steps",
            text: "The decoction calculator works out the mash volume and the temperature steps for a decoction schedule. The volumes and the temperatures come from the recipe and the equipment you recorded.",
          },
          {
            title: "Water and volume targets",
            text: "Mash water, sparge water and volume calculations give the targets for the day. Losses follow the equipment profile, so the target volumes match your own setup.",
          },
          {
            title: "BIAB handling",
            text: "BIAB equipment and grain absorption are handled directly, with the absorption of the grain bill taken into account. A BIAB brew is planned as BIAB and not adjusted from another method.",
          },
        ],
        outcome:
          "You can see the temperatures and the volumes you need before the water is heated.",
      },
      {
        summary:
          "Yeast requirements and fermentation expectations are planned with the recipe instead of in a separate note. Each item shows whether it belongs to the business core or can be enabled at home.",
        details: [
          {
            title: "Yeast selection and age",
            text: "Record the yeast selection and its age details with the recipe. Age changes how a yeast behaves, so the record helps you judge a fermentation later.",
          },
          {
            title: "Starter planning",
            text: "Plan a yeast starter, including two-stage starters, from the batch you are preparing. The plan sits with the recipe, so the starter is part of the brew day plan.",
          },
          {
            title: "Pitching per hectolitre",
            text: "Dry yeast pitching guidance is given per hectolitre in business mode. The guidance follows the recorded batch size, so the pitch is worked out for the tank in front of you.",
          },
          {
            title: "Fermentation targets",
            text: "Fermentation profiles and target conditions are kept with the recipe, which gives a reference for the readings you take. A deviation is then measured against a plan rather than against memory.",
          },
          {
            title: "Harvest and generations",
            text: "Harvest and generation tracking belongs to the business core, and advanced home mode can enable yeast management. Both paths keep the yeast history readable next to the batch.",
          },
        ],
        outcome:
          "You can check that the yeast plan, the pitch and the fermentation targets fit the batch.",
      },
    ],
  },
];

/**
 * Turkish capability content for the `recipes-and-process` category.
 *
 * The order of the features, the order of the sections and the order of the details are
 * the same as in `capabilityContentEn`, so a reviewer can compare the two lists line by
 * line. Terminology follows `TR-GLOSSARY.md`: parti, reçete, mayşe, şıra, fermantasyon,
 * maya, maya aşılama, yoğunluk, demleme günü. File names, style guides, abbreviations and
 * units stay in English.
 */
export const capabilityContentTr: readonly FeatureCapabilityContent[] = [
  {
    slug: "recipe-design",
    sections: [
      {
        summary:
          "GRISTORA birden fazla başlangıç biçimini desteklemek üzere tasarlanmıştır; böylece sıfırdan, bir şablondan ya da elinizdeki bir reçeteden başlayabilirsiniz. Her yol aynı reçete kaydında ve aynı düzenleyicide biter.",
        details: [
          {
            title: "Rehberli boş reçete",
            text: "Boş bir reçete açın ve seçtiğiniz stili ile belirlediğiniz hedefleri izleyen önerilerle malzemeleri tek tek ekleyin. Öneriler, reçeteyi kurarken kontrol etmenize yardımcı olur; formülasyonla ilgili kararların yerini hiçbir zaman almaz.",
          },
          {
            title: "Stil tabanlı başlangıç şablonları",
            text: "Yayımlanmış bir stil rehberini izleyen bir başlangıç şablonu seçin, sonra ekipmanınıza ve parti hacminize uyarlayın. Şablon yalnızca bir başlangıç noktasıdır; kendi reçeteniz olarak kaydetmeden önce içindeki her değeri değiştirebilirsiniz.",
          },
          {
            title: "Kopyalayın ya da sürüm oluşturun",
            text: "Bir parçayı değiştirmek istiyorsanız mevcut reçeteyi kopyalayın, değişim büyükse bilinçli olarak yeni bir sürüm oluşturun. İki yolda da geçmiş okunabilir kalır; sonradan neyin kopyalandığını ve neyin değiştirildiğini görebilirsiniz.",
          },
          {
            title: "Değerlendirilen içe aktarma yolları",
            text: "BeerXML, BeerJSON, BeerSmith .bsmx, Brewfather ve Brewer's Friend dosyaları için olası içe aktarma yolları değerlendirilebilir. Her biçim, uyumluluk iddia edilmeden önce kendi doğrulamasını ve malzeme, ekipman, stil ile birim eşleştirmesini gerektirir; bu nedenle bugün desteklenen bir biçim sunulmaz.",
          },
        ],
        outcome:
          "İşinize uygun başlangıç noktasını seçebilir, hangi reçeteyi ve hangi sürümü üreteceğinizi doğrulayabilirsiniz.",
      },
      {
        summary:
          "Reçete düzenleyicisi, bir değişikliğin demleme gününden önce ne yaptığını göstermek üzere tasarlanmıştır. Bir değeri ayarlarsınız ve reçetenin geri kalanının buna nasıl yanıt verdi görürsünüz; kontroller aynı görünümde durur.",
        details: [
          {
            title: "Reçetenin her parçası",
            text: "Fermente edilebilir malzemeleri, şerbetçiotunu, mayayı, çeşitli malzemeleri ile mayşe, kaynatma ve fermantasyon ayrıntılarını tek bir yerde düzenleyin. Tüm reçete tek bir kayıtta kalır; bir adımdaki değişiklik yanındaki adımlarla birlikte görünür.",
          },
          {
            title: "Dengeli hedef ayarları",
            text: "Tahıl yüzdelerini ve OG, IBU veya renk hedeflerini, seçtiğiniz değerleri dengede tutarak ayarlayın. Düzenleyici, formülasyonun geri kalanına olan etkiyi gösterir; böylece demleme gününden önce dengeyi okuyabilirsiniz.",
          },
          {
            title: "Dönüştürme ve ikame",
            text: "Tam tahıl bir reçeteyi ekstrakt reçeteye çevirin ve geri dönüştürün; malzemeleri ikame edin ve miktarları satın alabileceğiniz ya da ölçebileceğiniz değerlere yuvarlayın. Dönüştürme yaptığınız işi gizlemez, reçeteyi okunabilir tutar.",
          },
          {
            title: "Ekipmanınıza göre ölçekleme",
            text: "Bir reçeteyi parti hacmine, demhane verimine ya da ekipman profilinize göre ölçekleyin ve kayıpların da yeniden hesaplanmasını sağlayın. Ölçeklenen değerler genel bir ortalamayı değil, kaydettiğiniz ekipmanı izler.",
          },
          {
            title: "Kontroller ve düzeltmeler",
            text: "Çalışırken reçete kontrollerini, uyarıları ve tek adımlık düzeltme önerilerini inceleyin. Her öneri, uyarıya yol açan değeri işaret eder; böylece düzeltmeyi kabul edebilir ya da kendi sayınızı koruyabilirsiniz.",
          },
        ],
        outcome:
          "Değişikliği demleme günü öğrenmek yerine, demleme gününden önce hangi tutacağınıza karar verebilirsiniz.",
      },
      {
        summary:
          "GRISTORA, bir reçetenin arkasındaki stil referansını ve sürüm geçmişini tek yerde tutmak üzere tasarlanmıştır. Yayımlanmış bir sürüm değişmez ve her parti kullandığı sürümü korur.",
        details: [
          {
            title: "Yayımlanmış ve özel rehberler",
            text: "Reçeteleri BJCP 2021 rehberi, BJCP bal likörü ve elma şarabı rehberliği ile Brewers Association stil rehberlerine karşı kontrol edin; kendi özel rehberinizi de kullanabilirsiniz. Seçtiğiniz rehber, reçetenin ölçüleceği aralıkları belirler.",
          },
          {
            title: "Rehberler arasında eşleştirme",
            text: "Stil aralıklarını karşılaştırın ve bir reçeteyi rehberler arasında eşleştirin; böylece aynı biranın farklı bir rehberde nasıl tanımlandığını görürsünüz. Eşleştirme, reçetenin kendisini değiştirmez, yalnızca referansı değiştirir.",
          },
          {
            title: "Yan yana iki sürüm",
            text: "İki reçeteyi ya da bir reçetenin iki sürümünü yan yana ve değer değer karşılaştırın. Böylece bir partiyi iyileştiren değişikliği hafızadan tahmin etmek yerine bulursunuz.",
          },
          {
            title: "Taslak, inceleme ve onay",
            text: "Yayımlanmış sürümler yaymlandıktan sonra değişmez. İşletme çalışma alanında bir reçete taslak, inceleme ve onay adımlarından geçer; böylece değişim kaydedilir ve ikinci bir kişi kontrol edebilir.",
          },
          {
            title: "Kilitli ve referans sürümler",
            text: "Reçeteyi yanlışlıkla yapılan düzenlemelere karşı kilitleyin ve her partinin kullandığı sürümü koruyun. Bir partiyi sonradan açtığınızda, ondan üretildiği formülasyonu okuyabilirsiniz.",
          },
        ],
        outcome:
          "Bir partinin hangi sürümden üretildiğini söyleyebilir ve hangi değişikliğin tekrarlanmaya değer olduğunu görebilirsiniz.",
      },
      {
        summary:
          "Bir reçete kütüphanesi, koleksiyon büyüdüğünde de kullanışlı kalacak şekilde tasarlanmıştır. Arama, filtreler ve etiketler reçeteleri bulmayı kolaylaştırır; arşiv geçmişi saklar ve gizlemez.",
        details: [
          {
            title: "Reçeteleri hızlı bulun",
            text: "Reçeteleri ve partileri arama, filtre, klasör ve etiketlerle düzenleyin; böylece bir reçete birkaç saniye uzaktadır. Aynı araçlar küçük bir koleksiyonda da büyük bir koleksiyonda da çalışır.",
          },
          {
            title: "Kendi liste sütunlarınız",
            text: "Sık kullandığınız reçeteleri sabitleyin ve reçete listelerinde hangi sütunların görüneceğini seçin. Liste böylece önce kontrol ettiğiniz değerleri gösterir; reçetenin geri kalanı bir adım uzaktadır.",
          },
          {
            title: "Bira, bal likörü, elma şarabı ve seltzer",
            text: "Bira, bal likörü, elma şarabı ve seltzer reçeteleri desteklenir; tam tahıl, ekstrakt, kısmi mayşe ve BIAB yaklaşımları da dâhildir. Hepsi tek bir kütüphanede durur; böylece aynı iş akışı yaptığınız her üretimi kapsar.",
          },
          {
            title: "Notlar ve özel alanlar",
            text: "Reçete notlarını, renk seçimlerini, görselleri ve özel alanları reçeteyle birlikte saklayın. Birayla ilgili bilgi, ayrı bir dosyada değil, sayıların yanında kalır.",
          },
          {
            title: "Üzerine yazmayan arşiv",
            text: "Yayımlanmış sürümlerin üzerine sessizce yazmadan reçete geçmişini arşivleyin ve geri yükleyin. Geri yükleme, eski bir reçeteyi geçmişte yeni bir kayıt olarak getirir; böylece kayıt dürüst kalır.",
          },
        ],
        outcome:
          "Kastettiğiniz reçeteyi bulabilir ve sonradan hangi sürümünü kullandığınızı gösterebilirsiniz.",
      },
    ],
  },
  {
    slug: "brewing-calculations",
    sections: [
      {
        summary:
          "Hesap motoru, temel reçete değerlerini görebileceğiniz ve kontrol edebileceğiniz girdilerden üretmek üzere tasarlanmıştır. Her sonuç arkasındaki yöntemi belirtir; böylece değer incelenir ve tekrarlanabilir.",
        details: [
          {
            title: "Yoğunluk, attenuasyon ve ABV",
            text: "Başlangıç ve son yoğunluk, görünür attenuasyon ve hacimce alkol (ABV), kayıtlı reçeteden ve girdiğiniz ölçümlerden hesaplanır. Bu değerler fermente edilebilir profili birlikte anlatır; bu yüzden parti özetinde birlikte tutulur.",
          },
          {
            title: "Kendi yönteminizle acılık",
            text: "Acılık varsayılan yöntem olarak Tinseth ile hesaplanır; geç eklemeler, whirlpool ve hop-stand davranışı da dikkate alınır. Acılığın hangi eklemelerden geldiğini okuyabilirsiniz; yalnızca tek bir sayı görmezsiniz.",
          },
          {
            title: "Renk tahminleri",
            text: "Renk tahminleri, seçilebilir bir hesaplama yaklaşımıyla sunulur; böylece sonuç çalıştığınız referansla uyumludur. Seçilen yaklaşım reçeteyle birlikte saklanır; iki kişi aynı reçeteyi aynı biçimde okur.",
          },
          {
            title: "Fermantasyon düzeltmeleri",
            text: "Mayşe sıcaklığı ve maya toleransı düzeltmeleri fermantasyon tahminini değiştirir; çünkü bu iki unsur attenuasyonun pratikte ne kadar gideceğini belirler. Düzeltilmiş tahmin, düzeltilmemişinin yanında kalır.",
          },
          {
            title: "Hacim zinciri",
            text: "Parti, kazan, tortu ve hacim zinciri hesaplamaları suyu ve şırayı üretim adımlarında izler. Sonuç, hacmin nerede kaybedildiğini açıklar; böylece hedef hacim demleme günü sonunda sürpriz olmaz.",
          },
        ],
        outcome:
          "Temel sayıların her birinin nereden geldiğini, reçeteyi kabul etmeden önce kontrol edebilirsiniz.",
      },
      {
        summary:
          "Motor, uzmanlık modellerini temel setin yanında taşımak üzere tasarlanmıştır. Her model, okuyup değiştirebileceğiniz varsayımları kullanır; böylece uzman bir sonuç anlaşılır kalır.",
        details: [
          {
            title: "Şerbetçiotu yaşlanması ve alfa asitler",
            text: "Şerbetçiotu yaşlanması ve alfa asit düzeltmeleri verdiğiniz girdilerle çalışır; örneğin şerbetçiotunun yaşı ve beyan edilen alfa asit değeri. Hesaplama bunun acılık üzerindeki etkisini gösterir; böylece eski şerbetçiotu taze şerbetçiotu gibi davranılmaz.",
          },
          {
            title: "Starter büyümesi ve maya aşılama",
            text: "Starter büyümesi ve maya aşılama hesaplamaları, demleme günü öncesi bir maya starterı planlamanıza yardımcı olur. Sonuç, starter boyutunu planladığınız partilere bağlar; böylece aşılama açıklayabileceğiniz bir karar olur.",
          },
          {
            title: "Karbonasyon ve priming",
            text: "Şişeler ve kegler için karbonasyon ve priming hesaplanır; keg üst boşluğu ve basınç sınırları da dâhildir. Araç, kullandığı basınç sınırlarını ve varsaydığı değeri gösterir.",
          },
          {
            title: "Bal likörü ve şarap",
            text: "Bal likörü ve şarap fermantasyonu hesaplamaları, bira şırasından farklı davranan maya tarafından alınan azotun (YAN) düzeltilmiş yönetimini içerir. Düzeltmeler varsayılanın içinde gizlenmez, hesaplamada görünür olur.",
          },
          {
            title: "Diğer üretimler için araçlar",
            text: "Ekstrakt, kısmi kaynatma, seyreltme ve no-chill hesaplama araçları, temel setle aynı motorun içindedir. Ayrı bir ürün için değil, gerçekten planladığınız üretim için kullanırsınız.",
          },
        ],
        outcome:
          "Uzman bir partiyi de normal bir partiyle aynı motor ve aynı açıklama ile planlayabilirsiniz.",
      },
      {
        summary:
          "Teknik şeffaflık bir ürün ilkesidir; bu yüzden önemli bir sonuç açılıp okunabilir. Motor sürümü sonuçla birlikte saklanır; böylece eski bir değer yeniden üretilebilir.",
        details: [
          {
            title: "Nasıl hesaplandı",
            text: "Önemli sonuçlar, kullanılan girdileri ve yöntemi listeleyen bir “Nasıl hesaplandı” görünümü açar. Bir sayının arkasındaki gerekçeyi, reçeteden veya partiden çıkmadan okuyabilirsiniz.",
          },
          {
            title: "Sonuçla birlikte motor sürümü",
            text: "Hesap motoru sürümü, kaydedilen her sonuçla birlikte saklanır. Motor değiştiğinde eski bir sonuç, onu üreten sürümü gösterir; böylece değer sonradan yeniden üretilebilir.",
          },
          {
            title: "Tek iç birim sistemi",
            text: "İç değerler SI tabanlı kalır; bölgesel gösterim ve birim dönüşümü değeri okuduğunuz noktada yapılır. Metrik ve ABD birimleri böylece aynı hesaplamayı anlatır, iki farklı hesaplamayı değil.",
          },
          {
            title: "Her sürümde doğrulama",
            text: "Her motor sürümü için referans test vektörleri ve altın reçete doğrulaması çalıştırılır. Bir sonuçtaki değişim böylece iki sürüm arasındaki sessiz bir fark değil, gerekçesi bilinen bir değişim olur.",
          },
        ],
        outcome:
          "Bir sayıya güvenip güvenmeyeceğinize karar verebilirsiniz; çünkü girdileri, yöntemi ve motor sürümü görünürdür.",
      },
      {
        summary:
          "Bazı yöntemler temel hesaplama setinden ayrı durur ve üretim bunu gerektirdiğinde seçilir. Yöntem seçimi ve varsayılanlar hesaplama ayarlarında kalır; böylece aynı reçete her seferinde aynı biçimde hesaplanır.",
        details: [
          {
            title: "Alternatif acılık ve renk",
            text: "No-chill IBU, şerbetçiotu yağı oranları, BU:GU ile alternatif IBU ve renk yöntemleri varsayılan setin yanında bulunur. Reçeteyi karşılaştırdığınız referansa uyan yöntemi siz seçersiniz.",
          },
          {
            title: "Meyve, pH ve asitlik",
            text: "Meyve eklemeleri, pH sıcaklık düzeltmesi ve toplam asitlik ayarı, elma şarabı ve şarap çalışmalarını destekler. pH düzeltmesi ölçümün sıcaklığını kullanır; böylece ılık bir numune soğuk bir numune gibi okunmaz.",
          },
          {
            title: "Ekşi ve fıçı çalışmaları",
            text: "Ekşi ve karma fermantasyon hedefleri ile fıçıda olgunlaştırma hesaplamaları, uzun ve sıra dışı fermantasyonları destekler. Hedefler reçeteyle birlikte kaydedilir; bira sonradan incelenirken plan görünür olur.",
          },
          {
            title: "Keg hat dengesi",
            text: "Keg hat dengesi araçları, tanktan musluğa kadar bira yolunu tarif etmek için hortum çapını, hortum uzunluğunu ve servis basıncını kullanır. Sonuç, hattı kurmadan önce servis davranışını kontrol etmenize yardımcı olur.",
          },
          {
            title: "Yöntem seçimi ve varsayılanlar",
            text: "Yöntem seçimi ve gelişmiş varsayılanlar hesaplama ayarlarında yer alır. Bir bira üreticisi yöntemi bir kez belirler ve tüm reçeteleri aynı biçimde hesaplar; ev çalışma alanı tercih ettiği varsayılanı korur.",
          },
        ],
        outcome:
          "Bir reçeteyi gerçekten kullandığınız yöntemle karşılaştırabilir ve bu seçimi kayıtlı tutabilirsiniz.",
      },
    ],
  },
  {
    slug: "water-mash-yeast",
    sections: [
      {
        summary:
          "Su planı, gerçek kaynak suyunuzdan başlar ve ölçebileceğiniz bir hedef profilde biter. Her profilin arkasındaki rapor reçeteyle birlikte kalır.",
        details: [
          {
            title: "Kaynak ve hedef profiller",
            text: "Kaynak suyunuz için bir profil, hedef stil veya reçete için ikinci bir profil kaydedin. İki profil üzerinde çalışmak, aradaki farkı zihinde bırakmak yerine görünür kılar.",
          },
          {
            title: "Laboratuvar su raporu",
            text: "Laboratuvar su raporunu girin ve içindeki iyon konsantrasyonlarını yönetin. Sayılar böylece gerçek bir rapordan gelir; tuz planı bir şehir ortalamasına değil, kendi suyunuza dayanır.",
          },
          {
            title: "Tuz ve asit eklemeleri",
            text: "Tuz eklemelerini ve asit ayarlarını kaynak profil ile hedef profilden hesaplayın. Her ekleme, ürettiği değeriyle gösterilir; böylece bir tuzu değiştirip etkiyi okuyabilirsiniz.",
          },
          {
            title: "İyon dengesi ve sertlik",
            text: "İyon dengesini, sertliği ve bölgesel sertlik birimlerini aynı görünümde inceleyin. Birimler çalıştığınız bölgeyi izler; böylece bir profil yerel uygulamayla karşılaştırılabilir.",
          },
          {
            title: "Kullanılan rapor saklanır",
            text: "Su profillerini karşılaştırın ve bir reçetede kullanılan raporu saklayın. O reçeteyi yeniden ürettiğinizde su planı aynı bilgilerden başlar.",
          },
        ],
        outcome:
          "Tuzları karıştırmadan önce su planının reçeteye hâlâ uyduğunu doğrulayabilirsiniz.",
      },
      {
        summary:
          "Mayşe planı malzeme seçimlerini, sıcaklıkları ve hacimleri tek bir çizelgede birleştirir. Reçetenin yanında durmak üzere tasarlanmıştır; reçete değiştiğinde plan da değişir.",
        details: [
          {
            title: "Tek mayşe çizelgesi",
            text: "Dinlenmeleri, sıcaklıkları, süreleri ve infüzyon adımlarını içeren bir mayşe programı kurun. Çizelge, gün içindeki işi gibi okunur; böylece her adımı başlamadan önce kontrol edebilirsiniz.",
          },
          {
            title: "Mayşe pH tahmini",
            text: "Mayşe pH tahmini, seçtiğiniz modelle yapılır ve model seçimi sonuçla birlikte görünür kalır. Tahmin üretimi etkiliyorsa iki modeli karşılaştırabilirsiniz.",
          },
          {
            title: "Dekoksiyon adımları",
            text: "Dekoksiyon hesaplayıcısı, bir dekoksiyon programı için mayşe hacmini ve sıcaklık adımlarını hesaplar. Hacim ve sıcaklıklar, kaydettiğiniz reçeteden ve ekipmandan gelir.",
          },
          {
            title: "Su ve hacim hedefleri",
            text: "Mayşe suyu, yıkama suyu ve hacim hesaplamaları gün için hedefleri verir. Kayıplar ekipman profiline göre hesaplanır; böylece hedef hacimler kendi kurulumunuzla uyumludur.",
          },
          {
            title: "BIAB yönetimi",
            text: "BIAB'a özgü ekipman ve tahıl emilimi doğrudan ele alınır; emilim, reçetedeki tahıl miktarı dikkate alınarak hesaplanır. BIAB üretimi başka bir yöntemden uyarlanmaz, BIAB olarak planlanır.",
          },
        ],
        outcome:
          "Su ısıtılmadan önce gereken sıcaklıkları ve hacimleri görebilirsiniz.",
      },
      {
        summary:
          "Maya gereksinimleri ve fermantasyon beklentileri, ayrı bir nota değil, reçetenin parçası olarak planlanır. Her madde işletme çekirdeğine mi ait, yoksa evde açılabilecek mi, bunu gösterir.",
        details: [
          {
            title: "Maya seçimi ve yaşı",
            text: "Maya seçimini ve yaş bilgilerini reçeteyle birlikte kaydedin. Yaş, mayanın davranışını değiştirir; bu kayıt, bir fermantasyonu sonradan değerlendirmenize yardımcı olur.",
          },
          {
            title: "Starter planlaması",
            text: "Hazırladığınız partiden yola çıkarak bir maya starterı planlayın; iki aşamalı starterlar da dâhildir. Plan reçetenin yanında durur; böylece starter, demleme günü planının parçası olur.",
          },
          {
            title: "Hektolitre başına aşılama",
            text: "Kuru maya aşılama rehberliği işletme modunda hektolitre başına verilir. Rehberlik kayıtlı parti hacmini izler; böylece aşılama, önünüzdeki tank için hesaplanır.",
          },
          {
            title: "Fermantasyon hedefleri",
            text: "Fermantasyon profilleri ve hedef koşullar reçeteyle birlikte saklanır; böylece aldığınız okumalar için bir referans olur. Bir sapma böylece hafızaya değil, plana göre ölçülür.",
          },
          {
            title: "Hasat ve jenerasyonlar",
            text: "Hasat ve jenerasyon takibi işletme çekirdeğindedir; gelişmiş ev modunda maya yönetimi etkinleştirilebilir. İki yolda da maya geçmişi partinin yanında okunabilir kalır.",
          },
        ],
        outcome:
          "Maya planının, aşılamanın ve fermantasyon hedeflerinin partiye uyduğunu kontrol edebilirsiniz.",
      },
    ],
  },
];

/**
 * Lookup helpers for capability copy.
 *
 * `./features.ts` attaches `capabilityContentEn` and `./features.tr.ts` attaches
 * `capabilityContentTr`. Capability pages use these helpers to read the copy of one
 * section. A feature with no entry here returns `undefined`, so a page can keep the raw
 * `items` list and stay correct.
 */

/** The English copy of one feature, or `undefined` when the feature has no entry. */
export function findCapabilityContentEn(
  slug: string,
): FeatureCapabilityContent | undefined {
  return capabilityContentEn.find((feature) => feature.slug === slug);
}

/** The Turkish copy of one feature, or `undefined` when the feature has no entry. */
export function findCapabilityContentTr(
  slug: string,
): FeatureCapabilityContent | undefined {
  return capabilityContentTr.find((feature) => feature.slug === slug);
}

/** The number of sections of one feature in one language, or `0` when there is no entry. */
export function capabilitySectionCount(
  list: readonly FeatureCapabilityContent[],
  slug: string,
): number {
  const feature = list.find((entry) => entry.slug === slug);
  return feature === undefined ? 0 : feature.sections.length;
}

/** Which list a problem was found in. */
type CapabilityLanguage = "English" | "Turkish";

/**
 * Collect the empty copy of one section, so that an empty row cannot reach a page.
 * An empty `title` or `text` renders an empty detail row, and an empty `summary` or
 * `outcome` renders an empty lead or closing line.
 */
function collectBlankCopyIssues(
  label: string,
  language: CapabilityLanguage,
  copy: CapabilityCopy,
  issues: string[],
): void {
  if (copy.summary.trim() === "") {
    issues.push(`${label}: the ${language} summary is empty.`);
  }

  if (copy.outcome.trim() === "") {
    issues.push(`${label}: the ${language} outcome is empty.`);
  }

  if (copy.details.length === 0) {
    issues.push(`${label}: the ${language} section has no details.`);
    return;
  }

  copy.details.forEach((detail, index) => {
    if (detail.title.trim() === "") {
      issues.push(`${label}: ${language} detail ${index + 1} has no title.`);
    }

    if (detail.text.trim() === "") {
      issues.push(`${label}: ${language} detail ${index + 1} has no text.`);
    }
  });
}

/**
 * A parity check for the two lists. It returns one short message per problem, and it
 * returns an empty list when English and Turkish agree.
 *
 * The build check must call this function and fail on any message. It guards four things
 * that a page cannot recover from: a section that exists in one language only, a detail
 * with no partner in the other language, a feature slug that is listed twice, and a value
 * that is empty and would render an empty row.
 *
 * It compares by position, because the copy of a section is attached to the section at the
 * same index in `./features.ts` and `./features.tr.ts`. Keep the order of `sections` and
 * the order of `details` identical in both lists.
 */
export function capabilityContentParityIssues(): readonly string[] {
  const issues: string[] = [];
  const seenEn = new Set<string>();
  const seenTr = new Set<string>();

  capabilityContentEn.forEach((feature) => {
    if (seenEn.has(feature.slug)) {
      issues.push(`Feature "${feature.slug}" is listed twice in English.`);
      return;
    }
    seenEn.add(feature.slug);

    const other = findCapabilityContentTr(feature.slug);

    if (other === undefined) {
      issues.push(`No Turkish capability content for feature "${feature.slug}".`);
      return;
    }

    if (other.sections.length !== feature.sections.length) {
      issues.push(
        `Feature "${feature.slug}" has ${feature.sections.length} English sections ` +
          `and ${other.sections.length} Turkish sections.`,
      );
      return;
    }

    feature.sections.forEach((section, index) => {
      const label = `Feature "${feature.slug}", section ${index + 1}`;
      const trSection: CapabilityCopy | undefined = other.sections[index];

      if (trSection === undefined) {
        return;
      }

      if (section.details.length !== trSection.details.length) {
        issues.push(
          `${label} has ${section.details.length} English details and ` +
            `${trSection.details.length} Turkish details.`,
        );
      }

      collectBlankCopyIssues(label, "English", section, issues);
      collectBlankCopyIssues(label, "Turkish", trSection, issues);
    });
  });

  capabilityContentTr.forEach((feature) => {
    if (seenTr.has(feature.slug)) {
      issues.push(`Feature "${feature.slug}" is listed twice in Turkish.`);
      return;
    }
    seenTr.add(feature.slug);

    if (findCapabilityContentEn(feature.slug) === undefined) {
      issues.push(`No English capability content for feature "${feature.slug}".`);
    }
  });

  return issues;
}
