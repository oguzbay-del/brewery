import type { FeatureBase, FeatureSectionDetail } from "./features";

/**
 * WP-14, category "Platform & data": Turkish capability content.
 *
 * The Turkish sections follow the English sections in the same order, so one group of content is
 * matched by the position of the section inside the feature. This keeps both languages on one URL.
 *
 * `src/data/features.tr.ts` must call `withTurkishCapabilityContent()` on its own base array and then
 * call `assertCapabilityContent()`. Until that call is made, this file does not change any page.
 */

/** One capability group of one feature, in Turkish. */
export type CapabilityGroup = {
  /** Lead of the capability page: one or two sentences. */
  summary: string;
  /** One detail row per item of the section, in the same order as `items`. */
  details: readonly FeatureSectionDetail[];
};

/**
 * Turkish capability content per feature slug. The list of groups follows the order of `sections`.
 *
 * Only the four features of the "Platform & data" category are listed here. A feature that is not in
 * this file is left as it is, so one category can be written before the others.
 */
export const turkishCapabilityGroups: Readonly<Record<string, readonly CapabilityGroup[]>> = {
  "connect-your-ai-agent": [
    {
      summary:
        "Asistan, okuma izniyle kendi kayıtlarınızdan çalışır. İzin verdiğiniz kayıtlarda arama yapar ve okur; okuma izni tek başına hiçbir şeyi değiştirmez.",
      details: [
        {
          title: "Kayıtlarınızda arama",
          text: "Asistan reçetelerde, partilerde ve stokta arama yapacak. Arama, bağlantının bağlandığı çalışma alanındaki kendi kayıtlarınızı kapsar.",
        },
        {
          title: "Reçeteler ve sürümleri",
          text: "Bir reçeteyi ve sürümlerini okuyacak, iki sürümü karşılaştıracak. Yayınlanmış bir reçete sürümü değişmediği için karşılaştırma gerçeğe dayanır.",
        },
        {
          title: "Parti kayıtları",
          text: "Parti kayıtlarını ve fermantasyon ölçümlerini okuyacak. Böylece bir cevap, genel bir tahmin yerine tek bir partinin kayıtlı değerlerini gösterebilir.",
        },
        {
          title: "Stok ve alışveriş listesi",
          text: "Stok lotlarını ve alışveriş listesini okuyacak. Stok hareketleri GRISTORA'da kalır ve hareketleri siz veya ekibiniz yapar.",
        },
      ],
    },
    {
      summary:
        "Asistan taslak oluşturur ve ekler. Gösterdiği her sayı GRISTORA hesaplama motorundan gelir. Eklediği kayıt, siz gözden geçirene kadar taslak kalır.",
      details: [
        {
          title: "Motorla hesap ve ölçek",
          text: "Sorduğunuzda asistan, reçeteyi hesaplaması veya ölçeklemesi için GRISTORA'dan ister. Sayıları hesaplama motoru üretir; asistan kendisi hesaplamaz.",
        },
        {
          title: "Taslak reçeteler",
          text: "Taslak bir reçete ekleyecek veya düzenleyecek. Taslak, siz yayımlayana kadar taslak kalır ve yayınlanmış bir reçete sürümü değişmez.",
        },
        {
          title: "Partiye ölçüm ekleme",
          text: "Bir partiye ölçüm ekleyecek. Verdiğiniz değeri parti kaydında görürsünüz.",
        },
        {
          title: "Alışveriş listesi satırları",
          text: "Alışveriş listesi satırı ekleyecek veya düzenleyecek. Liste liste olarak kalır; bağlantı üzerinden stok hareketi yapılmaz.",
        },
      ],
    },
    {
      summary:
        "Bağlantı MCP üzerine kurulur ve bir çalışma alanına bağlanır. İzinleri siz seçersiniz ve bağlantıyı istediğiniz zaman kaldırabilirsiniz.",
      details: [
        {
          title: "MCP destekleyen asistanlar",
          text: "Bağlantı, MCP (Model Context Protocol) destekleyen asistanlar için planlanmıştır ve Home ile Business modun ikinci sürümünde gelir. Bugün mevcut değildir.",
        },
        {
          title: "Bağlantı başına bir çalışma alanı",
          text: "Her bağlantı bir çalışma alanına hizmet verecek. Aynı kişi iki çalışma alanını da açsa bile başka bir çalışma alanının kayıtları erişilemez kalır.",
        },
        {
          title: "Ayrı okuma ve yazma izinleri",
          text: "Okuma izni ile yazma izni ayrı seçimlerdir. Maliyet verisi ayrıca bir izin ister ve yalnızca o kişinin rolü maliyeti görebiliyorsa verilir.",
        },
        {
          title: "Bağlantıyı kaldırma",
          text: "Bağlantıyı istediğiniz zaman kaldırabilirsiniz. Bir çalışma alanı yöneticisi, tüm çalışma alanı için asistan bağlantılarını kapatabilecektir.",
        },
      ],
    },
  ],

  "imports-exports-tools": [
    {
      summary:
        "Reçeteleri içeri ve dışarı taşımak planlanmış bir iştir, bitmiş bir yol değildir. Yol haritası yerleşik reçete dosya biçimlerini değerlendirir ve her yol, uyumluluk ilan edilmeden önce format doğrulamasına tabidir.",
      details: [
        {
          title: "BeerXML ve BeerJSON",
          text: "Bu iki biçim için içe ve dışa aktarma yolları potansiyel çalışma olarak listelendi. Bu doğrulama tamamlanana kadar uyumluluk iddia edilmez.",
        },
        {
          title: "BeerSmith .bsmx",
          text: ".bsmx dosyası için olası bir içe aktarma yolu potansiyel çalışma olarak listelendi. Format doğrulamasına tabi olduğu için bugün açık bir yol olarak anlatılmaz.",
        },
        {
          title: "Brewfather ve Brewer's Friend",
          text: "Bu iki araç için reçete dışa aktarma yolları da potansiyel çalışma olup format doğrulamasına tabidir. Değerlendirme, bir reçete dosyasının iki ürün arasında neler taşıyabileceğini kapsar.",
        },
        {
          title: "Malzeme, ekipman, stil ve birim eşleme",
          text: "Planlanan içe aktarma eşlemesi, bir kaynak dosyadaki malzemelerin, ekipmanın, stillerin ve birimlerin GRISTORA alanlarına nasıl eşlendiğini, reçete kabul edilmeden önce değerlendirir.",
        },
        {
          title: "Kaydetmeden önce bir gözden geçirme adımı",
          text: "Planlanan bir gözden geçirme adımı, kaynak hesaplama ile GRISTORA hesabının nerede farklılaştığını gösterebilir. Böylece reçeteyi kaydetmeden önce farkı görürsünüz.",
        },
      ],
    },
    {
      summary:
        "Küçük demleme hesapları, ait oldukları reçetenin veya partinin içinde durur. Böylece bir araç, girileceği bilinmeyen ayrı bir sayfaya dönüşmez. İleriye dönük bir Home modu yolu aday olarak kalır ve uygulamaya ile doğrulamaya tabidir.",
      details: [
        {
          title: "Refraktometre düzeltmesi",
          text: "Refraktometre düzeltme ve yoğunluk araçları, bir okumayı reçetede veya parti kaydında yoğunluk değeri olarak kullanmadan önce düzeltmenize yardımcı olur.",
        },
        {
          title: "Karbonasyon ve prime",
          text: "Şişe, fanikin ve fıçı için karbonasyon ve prime hesaplayıcıları, hesabı yapılan partinin yanında durur.",
        },
        {
          title: "Seyreltme, hacim ve birimler",
          text: "Seyreltme, hacim ve birim dönüşüm araçları, hacim veya birim değişiminin hesabını yapar ve uygulamanın geri kalanıyla aynı birim gösterimini kullanır.",
        },
        {
          title: "Ekstira demleme araçları",
          text: "Kısmi kaynatma, tamamlama suyu ve LME, DME veya bal dönüşümleri için araçlar, hacimlerin ve zamanlamanın tam danadan farklı olduğu ekstira reçetelerini destekler.",
        },
        {
          title: "Dekoksion ve parti-gyle",
          text: "Dekoksion ve parti-gyle araçları, birkaç hesap adımı gerektiren iki yöntemi destekler. Parti-gyle Home modunda kullanılabilir.",
        },
        {
          title: "Soğutmasız demleme ve karbonasyon takibi",
          text: "Home modunda soğutmasız demleme IBU düzeltmesi ile şişe veya fanikin karbonasyon takibi partiyle birlikte durur. Böylece sonraki bir okuma planla karşılaştırılabilir.",
        },
        {
          title: "Kontrol cihazlarına reçete aktarma",
          text: "İleriye dönük bir Home modu yolu, seçili demleme kontrol cihazlarına reçete aktarımını değerlendirebilir. Uygulamaya ve doğrulamaya tabidir; bugün desteklenen bir yol değildir.",
        },
      ],
    },
    {
      summary:
        "Ekrandan çıkan kayıtlar kâğıtta okunabilir ve veri olarak taşınabilir kalır. Yazdırılabilir kayıt formları planın parçasıdır ve dışa aktarma kapsamı planlıdır; uygulama ile doğrulamaya tabidir.",
      details: [
        {
          title: "Yazdırılabilir kayıt formları",
          text: "Demleme formları, tank turları, fermantasyon formları ve paketleme formları yazdırılabilir kayıt olarak planlandı. Böylece aynı veri ıslak ekipmanın yanında kullanılabilir.",
        },
        {
          title: "Home modunda özel demleme formları",
          text: "Home modunda demleme formu alanları ve yerleşimi özelleştirilebilir. Böylece basılı form, demleme rutininizde kullandığınız alanları korur.",
        },
        {
          title: "Planlanan dışa aktarma kapsamı",
          text: "Planlanan dışa aktarma kapsamı; reçete, parti, ekipman, su profili, malzeme, cihaz ve destek verisini kapsayabilir. Bu, bitmiş dışa aktarma listesi değil, planlanan bir kapsamıdır.",
        },
        {
          title: "CSV ve JSON dışa aktarımları",
          text: "Olası CSV ve JSON dışa aktarımları ile taranan belgelerin ve fotoğrafların indirilebilir arşivlerde yer alması, uygulamaya ve doğrulamaya tabidir.",
        },
        {
          title: "Home modunda yarışma formları",
          text: "Home modunda ayrıca yarışma formu çıktısı ve özel reçete veya parti alanları üretilebilir. Böylece bir kayıt, bir gönderim biçimine hazırlanabilir.",
        },
        {
          title: "Laboratuvar su raporu içe aktarma",
          text: "Olası bir Home modu yolu, format doğrulamasından sonra laboratuvar su raporunun içe aktarılmasını değerlendirebilir. Böylece iyon değerleri su profiline bir kez girilir.",
        },
      ],
    },
  ],

  "platform-security-data": [
    {
      summary:
        "Her istemcinin bir işi var. iPad ve web uygulaması reçete tasarımı ile planlamayı taşır; iPhone demleme günü ile ölçümleri taşır. İki platform ise bilinçli olarak kapsam dışıdır.",
      details: [
        {
          title: "iPad",
          text: "iPad, tam özellikli yerel bir SwiftUI uygulaması çalıştırır. Reçete tasarımı ve planlama iPad ile web'de kalır.",
        },
        {
          title: "iPhone",
          text: "iPhone uygulaması demleme günü, ölçüm, fermantasyon, stok ve alışveriş işlerini kapsar ve reçeteleri yalnızca okur. Reçete tasarımı ve planlama telefona taşınmaz.",
        },
        {
          title: "Web",
          text: "Web uygulaması Mac ve PC tarayıcılar için tam özellikli bir React ve TypeScript deneyimidir. Apple uygulamalarıyla aynı API ve veri modelini kullanır.",
        },
        {
          title: "Apple Watch",
          text: "Apple Watch desteklenmez. Bir ölçüm veya demleme günü adımı saatte başlaması beklenmez.",
        },
        {
          title: "Android ve masaüstü uygulamaları",
          text: "Android ve ayrı Mac veya Windows masaüstü uygulamaları kapsam dışıdır. Bu makinelere tarayıcı yolu kapsama alınır.",
        },
      ],
    },
    {
      summary:
        "Hesaplama kodu sunucuda çalışır ve her istemci aynı API ile aynı veri modelini okur. Çevrimdışı kullanım, indirilmiş bir demleme günü paketiyle sınırlıdır; böylece parti kaydının tek bir kaynağı vardır.",
      details: [
        {
          title: "Sunucu tarafı motor",
          text: "Rust hesaplama motoru sunucuda çalışır ve hesaplama kodu istemcilere gönderilmez. Böylece aynı kurallar iPad, iPhone ve tarayıcıya hizmet eder.",
        },
        {
          title: "Tek API ve veri modeli",
          text: "Web ve Apple uygulamaları tek bir API ve tek bir veri modelini paylaşır. Bu yüzden bir kayıt her ekranda aynı şekilde okunur.",
        },
        {
          title: "Sınırlı çevrimdışı paket",
          text: "Ürün önce çevrimiçidir. Çevrimdışı zamanlayıcılar ve ölçüm girişi için sınırlı bir demleme günü paketi indirilebilir; başka bir çevrimdışı kullanım vaat edilmez.",
        },
        {
          title: "Sıraya alınan ölçümler sonra yüklenir",
          text: "Genel bir çevrimdışı eşitleme yoktur. Sıraya alınan demleme günü ölçümleri, bağlantı geri geldiğinde yüklenir.",
        },
        {
          title: "Sürümlenmiş sonuçlar",
          text: "Hesaplama sonuçları sürümlerini korur ve reçete ile parti referansları değiştirilemez kalır. Böylece bir kayıt, onu üreten değerlerle sonra okunabilir.",
        },
      ],
    },
    {
      summary:
        "Oturum açma Apple veya Google ile yapılır ve izinler sunucuda kontrol edilir. Taşınabilirlik kapsamı ve hesap silme talebi planlıdır.",
      details: [
        {
          title: "Şifresiz oturum açma",
          text: "Apple veya Google ile oturum açarsınız ve yedek yol olarak tek kullanımlık e-posta bağlantıları vardır. Şifre ile kayıt yoktur.",
        },
        {
          title: "Yöneticiler için passkey",
          text: "Business yöneticileri passkey kullanabilir; oturum yönetimi ve uzaktan oturum kapatma vardır. Böylece bir oturum başka bir cihazdan sonlandırılabilir.",
        },
        {
          title: "Ayrım ve denetim kayıtları",
          text: "Çalışma alanları ayrı kalır, izinler sunucuda kontrol edilir ve denetim kayıtları yalnızca eklenir. Böylece bir değişiklik kayıtta görünür kalır.",
        },
        {
          title: "Depolama ve destek erişimi",
          text: "Depolama şifrelidir ve dosya erişimi korunur. Destek erişimi süreli olur ve müşteri onayı ile verilir.",
        },
        {
          title: "Planlanan veri taşınabilirliği",
          text: "Planlanan taşınabilirlik kapsamı; reçete, parti, ölçüm, stok, ekipman ve dosya dışa aktarımını ile bir hesap silme talebi akışını kapsayabilir.",
        },
      ],
    },
    {
      summary:
        "Destek, görünür bir kayıt olarak yürür. Kendi taleplerinizi ve yanıtlarınızı görürsünüz; çalışma alanınıza verilen destek erişimi süreli olur ve kayda geçer.",
      details: [
        {
          title: "Yardım ve bir destek gelen kutusu",
          text: "Yardım aranabilir ve bir destek talebi bir talep gelen kutusuna düşer. Böylece bir soru tek bir kanala bağlı kalmaz.",
        },
        {
          title: "Görünür talep geçmişi",
          text: "Talep geçmişinizi ve yanıtları görürsünüz. Böylece bir talebin durumu kendi kaydınızda kalır.",
        },
        {
          title: "Süreli destek erişimi",
          text: "Destek erişimi isteğe bağlıdır ve süreli olur. Bir gerekçe taşır ve denetim geçmişinde kalır.",
        },
        {
          title: "Ayrı bir iç çalışma alanı",
          text: "İç destek çalışma alanı, müşteri uygulamasından ayrıdır. Böylece destek işi sizin kayıtlarınızın içinde yapılmaz.",
        },
        {
          title: "Durum ve teşhis",
          text: "Sistem durumu ve destek teşhisi, destek tarafına ne olduğunu gösteren bir bakış verir.",
        },
      ],
    },
    {
      summary:
        "İlk açılış, bir kayıt formu yerine bir çalışma alanı kurar. Tercihler, birimler ve dil ayarlarda durur; hesap dışa aktarma ve silme planlıdır.",
      details: [
        {
          title: "Yönlendirmeli ilk açılış",
          text: "İlk açılış yönlendirmelidir: Home veya Business modunu, veri bölgesini ve ekipman profilini seçersiniz. Önünüzde ayrı bir kayıt formu yoktur.",
        },
        {
          title: "Genel arama",
          text: "Genel arama; reçeteleri, partileri, malzemeleri ve stoku kapsar. Böylece tek bir arama alanı, en çok kullandığınız kayıt türlerine ulaşır.",
        },
        {
          title: "Bölgesel ön ayarlar ve birimler",
          text: "Bölgesel ön ayarlar, kategoriye özel birimler ve yerel sayı ile tarih biçimleri gösterimi tanıdık tutar; İngilizce ve Türkçe desteklenir.",
        },
        {
          title: "Çalışma alanı ayarları",
          text: "Tema, görünüm, bildirim, ekipman, hesaplama ve stil rehberi ayarları tek bir yerde durur. Böylece bir tercih çalışma alanı için bir kez ayarlanır.",
        },
        {
          title: "Abonelik ve erişim hakları",
          text: "Abonelik ve erişim hakları yönetimi, çalışma alanının planını tek bir görünümde tutar.",
        },
        {
          title: "Hesap kontrolleri",
          text: "Hesap bağlama, oturum yönetimi ve uzaktan oturum kapatma hesaba aittir. Hesap dışa aktarma ve silme akışları planlıdır.",
        },
      ],
    },
    {
      summary:
        "Sistem düzeyinde kolaylıklar, platform desteklediği yerde görünür. Uygulama kilidi paylaşılan cihazı güvende tutar; Watch ve Android desteklenen kümenin dışındadır.",
      details: [
        {
          title: "Live Activities ve widget'lar",
          text: "iOS'ta Live Activities, Dynamic Island, widget'lar, zaman duyarlı bildirimler ve belge tarama, sistem desteklediği yerde Apple deneyiminin parçasıdır.",
        },
        {
          title: "Siri ve Shortcuts",
          text: "Siri ve Shortcuts entegrasyonu Apple deneyiminin parçasıdır. Böylece bir ölçüm girişi sistemden başlayabilir.",
        },
        {
          title: "Kapsam dışı platformlar",
          text: "Apple Watch desteklenmez; Android ve ayrı masaüstü uygulamaları kapsam dışıdır.",
        },
        {
          title: "Uygulama kilidi",
          text: "Face ID veya PIN uygulamayı kilitler; paylaşılan bir üretim cihazı paylaşılan cihaz PIN'i kullanabilir ve yöneticiler passkey kullanabilir.",
        },
        {
          title: "Yedekler ve taşınabilirlik",
          text: "Şifreli yedekler, veri taşınabilirliği ve müşteriye açık destek erişim geçmişi aynı platform hikâyesinin parçasıdır.",
        },
      ],
    },
  ],

  "analytics-reports": [
    {
      summary:
        "Raporlama, yeni biten partiyle başlar. Plan ile kaydedilen sonuç birlikte kalır ve aynı reçeteden yapılan sonraki partiler yan yana okunabilir.",
      details: [
        {
          title: "Tek özet içinde plan ve gerçekleşen",
          text: "Parti özeti, planlanan değerleri kaydedilenlerin yanına koyar. Böylece bir fark, bir sayfa sayı yerine tek bir ekranda görünür. Tadım notları aynı kayıtta kalır.",
        },
        {
          title: "Bir reçeteden yapılan partiler",
          text: "Aynı reçeteyi paylaşan partiler birbiryle karşılaştırılabilir. Böylece aynı reçetenin iki çalışması arasında neyin değiştiği görünür ve tek bir parti tek başına değerlendirilmez.",
        },
        {
          title: "Home modunda eğilimler",
          text: "Home modunda yoğunluk, verim ve tadım puanları kendi partileriniz arasında eğilim olarak izlenebilir. Bir günde tek bir ölçümden çok, zaman içindeki yön daha kolay okunur.",
        },
      ],
    },
    {
      summary:
        "Business raporlaması üretim ve malzeme performansını kapsar. Parti kayıtlarından gelen değerleri okur: verim ve hacim kaybından malzeme maliyetine ve izlenebilirliğe.",
      details: [
        {
          title: "Verim ölçüleri",
          text: "Fıran verimi, dönüşüm verimi ve lautering verimi, partide kaydedilen değerlerden raporlanır. Böylece bir düşüş tek bir hedefe göre değil, önceki partilere karşı okunabilir.",
        },
        {
          title: "Kayıt boyunca hacim kaybı",
          text: "Hacim, demleme günü ile paketleme arasında izlenir. Rapor, hacmin nerede kaybedildiğini gösterir; böylece arama tüm programda değil tek bir aşamada başlar.",
        },
        {
          title: "Litre başına malzeme maliyeti",
          text: "Malzeme maliyeti, FIFO lot fiyatlarını ve partide kaydedilen miktarları kullanır. Litre başına maliyet aynı kayıtlı değerlerden çıkar, böylece kayıtla karşılaştırılabilir.",
        },
        {
          title: "Üretim panosu",
          text: "Tank kullanımı, parti akışı ve üretim panosu göstergeleri, kapların nasıl kullanıldığı ve kaç partinin içinden geçtiği özetler.",
        },
        {
          title: "Lot ile paketlemeye kadar geri çağırma raporu",
          text: "Geri çağırma raporu, bir malzeme lotunu onu kullanan partilere ve paketleme kayıtlarına kadar izler. Böylece bir geri çağırma için kayıtlı bir kapsam verir.",
        },
      ],
    },
  ],
};

/**
 * Adds the Turkish capability content to the Turkish feature base.
 *
 * The Turkish sections follow the English sections, so a group is matched by the position of the
 * section inside the feature. A feature that is not in this file is returned as it is, so one
 * category can be written before the others.
 *
 * Call this on the Turkish base array, then call `assertCapabilityContent()` on the same array.
 */
export function withTurkishCapabilityContent(base: readonly FeatureBase[]): FeatureBase[] {
  return base.map((feature) => {
    const groups = turkishCapabilityGroups[feature.slug];
    if (!groups) return feature;

    if (groups.length !== feature.sections.length) {
      throw new Error(
        `features.capabilities.tr.ts: feature ${feature.slug} has ${feature.sections.length} groups and ${groups.length} Turkish capability groups.`,
      );
    }

    return {
      ...feature,
      sections: feature.sections.map((section, index) => {
        const group = groups[index];
        if (!group) {
          throw new Error(`features.capabilities.tr.ts: feature ${feature.slug} has no Turkish capability group at index ${index}.`);
        }
        if (group.details.length !== section.items.length) {
          throw new Error(
            `features.capabilities.tr.ts: feature ${feature.slug}, group "${section.heading}" has ${section.items.length} items and ${group.details.length} Turkish detail rows.`,
          );
        }
        return {
          ...section,
          summary: group.summary,
          details: group.details,
        };
      }),
    };
  });
}
