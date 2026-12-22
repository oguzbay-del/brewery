import { withStories } from "./features.ts";
import type { FeatureAudience, FeatureBase, FeaturePage, FeatureStage, FeatureStory } from "./features";

export const audienceLabelTr: Record<FeatureAudience, string> = {
  Breweries: "Bira üreticileri",
  Homebrewers: "Ev biracıları",
};

export const stageLabelTr: Record<FeatureStage, string> = {
  "Homebrew MVP": "Ev biracılığı ilk sürüm",
  "Homebrew second release": "Ev biracılığı ikinci sürüm",
  "Business core": "İşletme çekirdeği",
  "Business second release": "İşletme ikinci sürüm",
  Later: "Daha sonra",
  "Under consideration": "Değerlendirmede",
};

const featureBaseTr: FeatureBase[] = [
  {
    slug: "recipe-design",
    modules: ["core"],
    title: "Reçete tasarımı ve yönetimi",
    eyebrow: "REÇETELER",
    summary: "Rehberli ilk reçeteden derinlemesine yapılandırılabilen profesyonel formülasyona kadar GRISTORA, reçeteleri sürümden sürüme anlaşılır tutar.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Size uygun yoldan başlayın", intro: "Dört giriş noktası tek bir tutarlı reçete akışına çıkar.", items: ["Stil ve hedef odaklı malzeme önerileriyle boş bir reçeteden başlayın", "Stil tabanlı başlangıç şablonlarını kullanın ve ekipmanınıza ve parti hacminize uyarlayın", "Mevcut bir reçeteyi kopyalayın ya da bilinçli olarak yeni bir sürüm oluşturun", "BeerXML, BeerJSON, BeerSmith .bsmx, Brewfather ve Brewer's Friend için olası içe aktarma yolları; biçim doğrulaması ve malzeme, ekipman, stil ve birim eşleştirmesi sonrasında değerlendirilebilir."] },
      { heading: "Yinelemeye uygun bir reçete düzenleyicisi", intro: "Düzenleyici, değişiklikleri ve sonuçlarını görünür kılmak için tasarlanmıştır.", items: ["Fermente edilebilir malzemeleri, şerbetçiotunu, mayayı, çeşitli malzemeleri, mayşeyi, kaynatmayı ve fermantasyon ayrıntılarını düzenleyin", "Seçili değerleri dengede tutarak tahıl yüzdelerini ve hedef OG, IBU ya da rengi ayarlayın", "Tam tahıl reçetelerini ekstrakta, ekstrakt reçetelerini tekrar tam tahıla çevirin; malzemeleri ikame edin ve miktarları yuvarlayın", "Kayıpları yeniden hesaplayarak parti hacmine, demhane verimine ya da ekipmana göre ölçekleyin", "Reçete kontrollerini, uyarıları ve tek adımlık düzeltme önerilerini inceleyin"] },
      { heading: "Stiller, sürümler ve iş birliği", intro: "Bir reçetenin arkasındaki referansı ve geçmişi net tutun.", items: ["BJCP 2021, BJCP bal likörü/elma şarabı ve Brewers Association stil rehberleri; özel rehber desteğiyle", "Stil aralıklarını karşılaştırın ve bir reçeteyi rehberler arasında eşleştirin", "İki reçeteyi ya da sürümü yan yana karşılaştırın", "Yayımlanmış sürümleri değiştirilemez biçimde saklayın; işletme reçeteleri taslak, inceleme ve onay aşamalarından geçer", "Reçeteyi yanlışlıkla yapılan düzenlemelere karşı kilitleyin ve her partinin kullandığı sürümü koruyun"] },
      { heading: "Reçete kütüphanesi ve desteklenen üretim türleri", intro: "Büyüyen bir reçete koleksiyonunu düzenli ve kullanışlı tutun.", items: ["Reçeteleri ve partileri arama, filtre, klasör ve etiketlerle düzenleyin", "Favorileri sabitleyin ve reçete listelerinde hangi sütunların görüneceğini seçin", "Tam tahıl, ekstrakt, kısmi mayşe ve BIAB yaklaşımları dahil bira, bal likörü, elma şarabı ve seltzer reçetelerini destekleyin", "Reçete notlarını, renk seçimlerini, görselleri ve özel alanları saklayın", "Yayımlanmış sürümlerin üzerine sessizce yazmadan reçete geçmişini arşivleyin ve geri yükleyin"] }
    ]
  },
  {
    slug: "brewing-calculations",
    modules: ["core"],
    title: "Bira hesaplamaları",
    eyebrow: "HESAP MOTORU",
    summary: "Ortak ve sunucu tarafında çalışan bir hesap motoru web ve Apple uygulamalarına hizmet eder; girdiler nettir, birimler tutarlıdır ve her sonucun arkasında bir açıklama bulunur.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Temel reçete hesaplamaları", intro: "Geniş bir hesaplama seti formülasyonu ve incelemeyi destekler.", items: ["Başlangıç ve son yoğunluk (OG / FG), görünür attenuasyon ve hacimce alkol (ABV)", "Varsayılan olarak Tinseth ile acılık (IBU); geç eklemeler, whirlpool ve hop-stand davranışı dahil", "Seçilebilir hesaplama yaklaşımıyla renk tahminleri", "Fermantasyon tahminlerinde mayşe sıcaklığı ve maya toleransı düzeltmeleri", "Parti, kazan, tortu ve hacim zinciri hesaplamaları"] },
      { heading: "Gelişmiş üretim modelleri", intro: "Motor, uzmanlık yöntemlerini ve yapılandırılabilir varsayımları içerir.", items: ["Sağlanan girdilerle şerbetçiotu yaşlanması ve alfa asit düzeltmeleri", "Starter büyümesi ve maya aşılama hesaplamaları", "Şişeler ve kegler için karbonasyon ve priming; keg üst boşluğu ve basınç sınırları dahil", "Düzeltilmiş YAN yönetimiyle bal likörü ve şarap fermantasyonu hesaplamaları", "Ekstrakt, kısmi kaynatma, seyreltme ve no-chill hesaplama araçları"] },
      { heading: "Açıklanabilir sonuçlar", intro: "Teknik şeffaflık bir ürün ilkesidir.", items: ["Temel sonuçlar için “Nasıl hesaplandı” görünümü", "Kaydedilen her sonuçla birlikte saklanan hesap motoru sürümü", "Bölgesel gösterim ve birim dönüşümüyle tutarlı, SI tabanlı iç değerler", "Her motor sürümü için referans test vektörleri ve altın reçete doğrulaması"] },
      { heading: "Uzman yöntemler", intro: "Ek yöntemler temel hesaplama setinden ayrı durur.", items: ["No-chill IBU, şerbetçiotu yağı oranları, BU:GU ile alternatif IBU ve renk yöntemleri", "Elma şarabı ve şarap için meyve eklemeleri, pH sıcaklık düzeltmesi ve toplam asitlik ayarı", "Ekşi ve karma fermantasyon hedefleri ile fıçıda olgunlaştırma hesaplamaları", "Hortum çapı, uzunluğu ve servis basıncı için keg hat dengesi araçları", "Hesaplama ayarlarında yöntem seçimi ve gelişmiş varsayılanlar"] }
    ],
  },
  {
    slug: "water-mash-yeast",
    modules: ["core"],
    title: "Su, mayşe ve maya",
    eyebrow: "SÜREÇ TASARIMI",
    summary: "Su kimyasını, mayşe adımlarını ve maya hazırlığını birbirinden bağımsız hesaplayıcılar olarak değil, reçetenin bağlantılı parçaları olarak planlayın.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Under consideration"],
    sections: [
      { heading: "Su profilleri", intro: "Kaynak sudan ve hedef stil ya da reçeteden bir su profili oluşturun.", items: ["Kaynak su ve hedef su profillerini kaydedin", "Laboratuvar su raporunu girin ve iyon konsantrasyonlarını yönetin", "Tuz eklemelerini ve asit ayarlarını hesaplayın", "İyon dengesini, sertliği ve bölgesel sertlik birimlerini inceleyin", "Su profillerini karşılaştırın ve bir reçetede kullanılan raporu saklayın"] },
      { heading: "Mayşe planlaması", intro: "Mayşe planı malzeme seçimlerini, sıcaklıkları ve hacimleri birbirine bağlar.", items: ["Dinlenmeleri, sıcaklıkları, süreleri ve infüzyon adımlarını içeren mayşe programı", "Seçilen modelle mayşe pH tahmini", "Mayşe hacmi ve sıcaklık adımları için dekoksiyon hesaplayıcısı", "Mayşe suyu, yıkama suyu ve hacim hesaplamaları", "BIAB'a özgü ekipman ve emilim yönetimi"] },
      { heading: "Maya hazırlığı", intro: "Maya gereksinimlerini ve fermantasyon beklentilerini görünür tutun.", items: ["Maya seçimi ve yaş bilgileri", "İki aşamalı starterlar dahil starter planlaması", "İşletme modunda hektolitre başına kuru maya aşılama rehberliği", "Fermantasyon profilleri ve hedef koşullar", "İşletme çekirdeğinde hasat ve nesil takibi; gelişmiş ev modunda maya yönetimi etkinleştirilebilir"] }
    ]
  },
  {
    slug: "brew-day",
    modules: ["core"],
    title: "Demleme günü ve üretim kayıtları",
    eyebrow: "DEMLEME GÜNÜ",
    summary: "Demleme günü çalışma alanı, reçete planını gerçekte olandan ayrı tutar; ıslak ekipmanın ve kâğıt kayıtların yanında da kullanılabilir kalır.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Rehberli demleme günü zaman çizelgesi", intro: "Telefonda, tablette ya da webde net bir sıra izleyin.", items: ["Tam ekran adım adım iPhone akışı ve ayrıntılı iPad/web adım listesi", "İsteğe bağlı zamanlayıcılar, başlat/bitir denetimleri ve düzenlenebilir gerçek zamanlar", "Sonraki adım rehberliği, hedef değerler ve ölçüm girişi", "Desteklenen cihazlarda Apple Live Activity, Dynamic Island ve zamana duyarlı bildirimler", "Birden fazla parti aynı anda yürütülebilir"] },
      { heading: "Plan ve gerçekleşen", intro: "Parti, kaynak reçeteyi sessizce değiştirmeden gerçekte olanı kaydeder.", items: ["Gerçek miktarları, zamanı, sıcaklığı ve hacmi kaydedin", "Adım ekleyin, atlayın, yeniden sıralayın ya da düzeltin; malzeme ikamelerini ve eklemelerini kaydedin", "Sapmaları işaretleyin", "Ölçülen değerleri hedeflerle karşılaştırın ve bağlama uygun yorum alın", "İsteğe bağlı olarak gerçekleşen sonucu yeni bir reçete taslağına dönüştürün"] },
      { heading: "Kâğıtla uyumlu akış", intro: "Dijital ve kâğıt akışlar birlikte çalışacak şekilde tasarlanmıştır.", items: ["Planlanan ve gerçekleşen alanları içeren, yazdırılabilir A4 veya US Letter üretim formları", "QR kodu basılı formu partisine bağlar", "Kâğıt üzerindeki ölçümleri aynı numaralı sırayla girin", "Üretim formlarını Apple belge tarama ile tarayın ve çıkarılan değerleri yan yana inceleyin", "İşletme çalışma alanları taranmış kayıtları zorunlu kılabilir ve saklama kuralları uygulayabilir", "Ev modunda üretim formu bölümlerini ve alanlarını özelleştirin", "Hatırlatıcılardan ve desteklenen sistem kısayollarından hızlı ölçüm girişi kullanın"] }
    ]
  },
  {
    slug: "fermentation-monitoring",
    modules: ["core"],
    title: "Fermantasyon ve parti takibi",
    eyebrow: "FERMANTASYON",
    summary: "Her partiyi demleme gününden fermantasyona, olgunlaştırmaya ve paketlemeye kadar; cihaz okumaları ya da elle yapılan ölçümlerle izleyin.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Eksiksiz bir parti zaman çizelgesi", intro: "Her partinin kendi kaydı ve aşama geçmişi vardır.", items: ["Planlanan, üretimde, fermantasyonda, olgunlaşmada, paketlemede, tamamlanan ve iptal edilen aşamalarını izleyin", "Birden fazla partiyi ve fermantörü eş zamanlı yürütün", "Ölçümleri, notları, fotoğrafları ve olayları parti zaman çizelgesinde tutun", "Parti özetinde plan ve gerçek değerleri karşılaştırın", "Tadım notlarını kaydedin ve gelecekteki reçete çalışmalarına yön vermek için kullanın"] },
      { heading: "Ölçümler ve içgörüler", intro: "Okumaları tek bir görünümde bir araya getirin.", items: ["Cihazlardan ya da elle girişle alınan yoğunluk, sıcaklık ve pH okumaları", "Cihaz, elle ve kâğıt okumaları için ölçüm kaynağı etiketli grafikler", "Fermantasyon ilerleme vurguları", "Kuru şerbetçiotu ekleme, soğuk çöktürme ve paketleme zamanlaması önerileri", "Sensör bağlı olmadığında elle okuma hatırlatıcıları"] },
      { heading: "Kurallar ve uyarılar", intro: "Uyarılar sürece yanıt verir ve gereksiz gürültü üretmez.", items: ["Yoğunluğun birkaç gün sabit kalması ya da sıcaklığın hedef dışına çıkması gibi kurallar", "Üç öncelik düzeyi, sessiz saatler, gruplanmış uyarılar ve günlük özetler", "Onaylama, erteleme, yok sayma ve geçmiş içeren tek bir bildirim gelen kutusu", "İşletmede vardiya yönlendirmesi ve bir sonraki sorumlu kişiye yükseltme", "Elle okuma hatırlatıcısından doğrudan hızlı SG ve sıcaklık girişi", "Fermantasyon durumunu bir bakışta göstermek için ev ve tank odaklı widget'lar"] },
      { heading: "Parti karşılaştırması ve olgunlaştırma", intro: "Tamamlanan partileri, zaman içindeki tekrarlanabilirliği anlamak için kullanın.", items: ["Aynı reçeteden yapılan partileri OG, FG, verim ve tadım puanına göre karşılaştırın", "Ev modunda şişe ve keg olgunlaştırmasının hedef karbonasyona doğru ilerlemesini izleyin", "Ev modunda tadım geri bildirimini bir reçete taslağına dönüştürün"] }
    ]
  },
  {
    slug: "equipment-calibration",
    modules: ["core"],
    title: "Ekipman ve kalibrasyon",
    eyebrow: "EKİPMAN",
    summary: "Ekipman profilleri, bir ev kurulumunun ya da profesyonel demhanenin gerçek davranışını yansıtır ve ölçülen parti sonuçlarıyla gelişir.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Ekipman profilleri", intro: "Her hesaplamayı şekillendiren ekipmanı tanımlayın.", items: ["İlk profil için rehberli ekipman kurulumu", "Mayşe tankı, kazan, fermantör ve paketleme kabı ayrıntıları", "Hacim kayıpları, tahıl emilimi, buharlaşma, ölü hacim ve soğutma büzülmesi", "İşletme çalışma alanları için birden fazla demhane ve kap profili", "Ekipmana özgü reçete ölçekleme ve verim varsayımları"] },
      { heading: "Kap hazırlığı", intro: "Profesyonel kap ayrıntıları ekipman planlamasını üretime bağlar.", items: ["Tank kapasitesi, basınç sınırı ve mevcut doluluk", "Temizlik durumu ve son temizlik kaydı", "Üretim takvimindeki kap kullanılabilirliği", "Ekipman kalibrasyon kayıtları"] }
    ]
  },
  {
    slug: "planning-scheduling",
    modules: ["core","production"],
    title: "Planlama ve çizelgeleme",
    eyebrow: "İŞİ PLANLAYIN",
    summary: "Hedef paketleme tarihinden geriye doğru planlayın, her adım için gereken süreyi anlayın ve partilerin ekipman kullanılabilirliğine nasıl sığdığını görün.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release"],
    sections: [
      { heading: "Takvim ve geriye dönük planlama", intro: "Biranın hazır olmasını istediğiniz tarihten geriye çalışın.", items: ["Demleme günü, fermantasyon adımları, kuru şerbetçiotu ekleme, soğutma ve paketleme tarihlerini planlayın", "Fermantasyon profillerinden hatırlatıcılar zamanlayın", "Isıtma ve soğutma süresini güç, hacim ve soğutma ekipmanından tahmin edin", "Zamanlama tahminlerini iyileştirmek için geçmiş ekipman performansını kullanın", "Kapasite ve doluluk çakışması uyarılarıyla işletme tank takvimi"] },
      { heading: "Paralel partiler", intro: "Eş zamanlı işleri görünür tutun.", items: ["Partileri aşamaya ve yaklaşan göreve göre görün", "Tüm etkin partilerdeki görevleri içeren tek bir “Bugün” listesi", "Haftalık tank takvimi ve günlük tank turu çıktısı", "Bir partiyi atamadan önce tank çakışmalarını belirleyin", "İşletmede tank boşaltma önerileri ve kapasite optimizasyonu"] },
      { heading: "Esnek görünümler", intro: "İşletme üretim panosu ekibe göre uyum sağlar.", items: ["Düzenlenebilir pano kartları ve sıralaması", "Role özgü varsayılan görünümler", "Yalnızca etkin fermantasyonlar gibi kayıtlı görünümler", "Operatör odaklı Bugün görünümü ve duvara monte ekran modu"] }
    ]
  },
  {
    slug: "inventory-costing",
    modules: ["stock","cost-reports"],
    title: "Envanter, malzemeler ve maliyet",
    eyebrow: "MALZEME VE MALİYET",
    summary: "Malzemeleri basit bir ev stok listesinden profesyonel lot düzeyinde izlenebilirliğe kadar yönetin. Ev biracıları için reçete maliyeti planlanıyor; profesyonel parti maliyetleri gerçek malzeme değerlerine dayanır.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Malzeme kütüphanesi", intro: "Ortak bir malzeme kataloğu reçete tasarımını ve satın almayı destekler.", items: ["Malt, fermente edilebilir malzemeler, şerbetçiotu, maya, su ve çeşitli malzemeler", "Ayrıntılı malzeme özellikleri ve özel malzemeler", "Malzeme ikameleri ve stoğa duyarlı reçete planlaması", "Malzemeye özgü birimler ve bölgesel gösterim", "İşletme modunda özel malt analizi ve analiz sertifikası (COA)"] },
      { heading: "Stok ve mal kabul", intro: "Stok yönetimi çalışma alanı moduyla birlikte ölçeklenir.", items: ["Ev stok miktarları, asgari seviyeler ve alışveriş listesi", "İşletmede stok lotları, tedarikçi bilgileri, rezervasyonlar ve FIFO değerlemesi", "Mal kabul, barkod desteği ve stok sayımları", "Girişler, kullanım, transferler ve düzeltmeler için hareket defteri", "Üretim için lot kullanılabilirliği"] },
      { heading: "Reçete ve parti maliyetleri", intro: "Malzeme maliyetini önem taşıyan düzeyde anlayın.", items: ["Ev biracıları için planlanan isteğe bağlı reçete maliyeti", "FIFO lot fiyatlarıyla işletmede parti ve litre başına maliyet", "Ambalaj boyutuna göre şişe ve servis maliyeti", "FIFO lot fiyatlarına ve kaydedilen miktarlara dayanan maliyet tahminleri"] },
    ]
  },
  {
    slug: "production-management",
    modules: ["production"],
    title: "Bira üretim yönetimi",
    eyebrow: "İŞLETME MODU",
    summary: "Küçük bira üreticileri için bir üretim çalışma alanı; reçetelere, partilere, tanklara, kişilere ve kayıtlara odaklanır, genel amaçlı bir ERP değildir.",
    audiences: ["Breweries"],
    stages: ["Business core", "Business second release"],
    sections: [
      { heading: "Üretim panosu ve operatör görünümü", intro: "Her role bugün nelerin dikkat gerektirdiğine dair yararlı bir görünüm sunun.", items: ["Parti aşamasına ve tanka göre düzenlenmiş üretim panosu", "Operatörler için Bugün görev listesi", "Role dayalı pano ve kayıtlı görünümler", "Üretim sahasındaki iPad'ler için operatör ekranı", "Günlük tank turları ve yazdırılabilir haftalık tank takvimi"] },
      { heading: "Tank ve parti hareketleri", intro: "Biranın bira üretim tesisi içindeki fiziksel yolculuğunu modelleyin.", items: ["Doluluğu, durumu, basınç sınırını ve temizlik durumunu içeren tank ayrıntısı", "Hacim ve kayıp kayıtlarıyla kaplar arası transfer", "Bir partiyi birden fazla tanka bölme", "Hesaplanan harman özellikleriyle partileri birleştirme", "Kapasite çakışması kontrolleri ve tank çizelgeleme"] },
      { heading: "Üretim kayıtları", intro: "Planlanan süreci ve gerçekleşen işi birbirine bağlı tutun.", items: ["Operatör kimliği, adım tamamlama ve gerçek ölçümler", "Sapma kayıtları ve düzeltici kararlar", "Malzemelerden paketlemeye partinin izlenebilirliği; lottan partiye geri çağırma raporlarıyla", "Birden fazla operatör ve eş zamanlı etkin partiler", "Kapatılmış üretim kayıtlarındaki değişiklikler için denetim izi", "Geçerli temizlik kaydı olmayan bir tank atandığında uyarılar", "Açık uyarıların ve üretim notlarının vardiya devri"] }
    ],
    note: "GRISTORA bir ERP değildir. Satış, sipariş, dağıtım, müşterideki fıçının takibi ve depozitosu, CRM ve muhasebe ürün kapsamının dışındadır."
  },
  {
    slug: "quality-laboratory",
    modules: ["quality"],
    title: "Kalite, laboratuvar ve serbest bırakma",
    eyebrow: "KALİTE YÖNETİMİ",
    summary: "Profesyonel kalite akışları ürün spesifikasyonları, laboratuvar sonuçları, tadım ve paketlemeden önce kayda geçirilen bir serbest bırakma kararı etrafında kurulur.",
    audiences: ["Breweries"],
    stages: ["Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Ürün spesifikasyonları", intro: "Her bira için ölçülebilir hedef aralıkları tanımlayın.", items: ["ABV, OG, FG, IBU, renk ve pH için reçeteye bağlı spesifikasyonlar", "Çözünmüş oksijen, bulanıklık, diasetil ve mikrobiyoloji parametreleri", "Aralık dışı uyarılar ve sapma kayıtları", "Partiye ve reçete sürümüne bağlı kalite incelemesi"] },
      { heading: "Laboratuvar ve duyusal kayıtlar", intro: "Analitik ve tadım sonuçlarını partiyle birlikte tutun.", items: ["pH, çözünmüş oksijen, CO₂, ABV ve mikrobiyoloji için laboratuvar sonuçları", "Tadım notları, duyusal puan ve tanımlayıcı nitelikler", "Geçmiş sonuçların sessizce düzenlenmesi yerine düzeltme kayıtları", "Duyusal panel ve üçgen test akışları"] },
      { heading: "Serbest bırakma ve süreç kontrolü", intro: "Paketleme kararını açık ve izlenebilir hale getirin.", items: ["Gerekçeleriyle kalite bekletme, ret ve serbest bırakma kararları", "İşletme akışlarında paketlemeden önce serbest bırakma onayı", "HACCP kontrol noktaları ve çift imza"] },
    ]
  },
  {
    slug: "packaging-compliance",
    modules: ["production","tax-compliance"],
    title: "Paketleme, CIP ve uyumluluk",
    eyebrow: "PAKETLEME VE KAYITLAR",
    summary: "Paketleme kayıtları, kap temizliği ve yargı bölgesine duyarlı raporlama profesyonel üretimi destekler; sistemin neleri yapmadığı da açıkça belirtilir.",
    audiences: ["Breweries"],
    stages: ["Business core", "Business second release"],
    sections: [
      { heading: "Paketleme çalışmaları ve kaplar", intro: "Neyin, hangi formatta ve ne kadar paketlendiğini kaydedin.", items: ["Yapılandırılabilir boyutlarla şişe, kutu, keg ve UK cask kap türleri", "Paketleme miktarları, litreler, kayıplar, paketleme verimi ve lot kodları", "Tek bir parti içinde birden fazla kap türü", "Şişe priming, keg basınçlı karbonasyon, BBT'den kutulama ve cask olgunlaştırma rehberliği", "Paketleme raporlaması için ambalaj malzemesi ve boş ağırlık"] },
      { heading: "Temizlik ve mahzen süreci", intro: "Temizlik kayıtlarını kap hazırlığına bağlayın.", items: ["CIP kimyasalı, konsantrasyon, sıcaklık, süre ve doğrulama", "Tank temizlik durumu ve son temizlenme kaydı", "Geçerli temizlik kaydı olmayan bir tank atandığında uyarılar", "Spunding ve zorlamalı karbonasyon planlaması", "UK pazarı için cask olgunlaştırma ve durultucu (finings) hesaplamaları"] },
      { heading: "Etiketler ve mevzuat raporları", intro: "Muhasebe veya satış sistemlerinin yerini almaya çalışmadan üretim tarafı raporlamasını destekleyin.", items: ["Ülkeye özgü vergi hesaplama yöntemleri ve raporlama şablonları", "ABD TTB, Birleşik Krallık HMRC, Avustralya ATO, Almanya Zoll ve Türkiye raporlama kapsamı", "Yargı bölgesine göre ABV veya Plato tabanlı vergi hesaplamaları", "Gereklilikler doğrulandığında ABV, lot kodu, alerjenler ve besin değerleri gibi etiket bilgileri", "Depozito iadesi ve ambalaj/EPR raporları"] }
    ],
    note: "Satış ve sevkiyat miktarları ürün kapsamının dışındadır; üretim kayıtları için gereken bağlam elle girilmeli ya da ayrıca doğrulanmış bir içe aktarma yoluyla sağlanmalıdır."
  },
  {
    slug: "team-notifications",
    modules: ["core","team"],
    title: "Ekipler, roller ve bildirimler",
    eyebrow: "İNSANLAR VE İŞ AKIŞLARI",
    summary: "Tek bir çalışma alanı hem tek başına çalışan bir biracıyı hem de çok rollü bir üretim ekibini destekler; bildirimler doğru kişiye yönlendirilir ve eylemler kaydedilir.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "Ev ve işletme çalışma alanları", intro: "Çalışma alanı, temeldeki reçete ve parti geçmişini bölmeden Ev ya da İşletme modunu seçer.", items: ["İlk kurulumda bir mod seçin ve daha sonra çalışma alanı ayarlarından değiştirin", "Ev modu gelişmiş işletme alanlarını görünümden uzak tutar", "Ev modunda bir reçete veya parti üzerinde iş birliği için isteğe bağlı davetler", "Mod değiştirmek reçeteleri ve geçmişi korur; gizlenen işletme kayıtları silinmez"] },
      { heading: "Ekip, roller ve paylaşılan cihazlar", intro: "İşletme çalışma alanları role dayalı üretim işini destekler.", items: ["Süreli davetlerle kullanıcıları davet edin ve bir ya da daha fazla rol atayın", "Sahip, baş biracı, operatör, kalite, depo ve salt okunur denetçi rolleri", "Özel roller, kopyalanan roller, izin grupları ve isteğe bağlı kap/alan kapsamı", "Kişi bazında izin özeti ve role özgü açılış ekranları", "Kişisel PIN, hızlı kullanıcı geçişi ve otomatik kilitle paylaşılan üretim iPad'i"] },
      { heading: "Bildirimler ve onaylar", intro: "Tek bir bildirim kaydı cihazlar arasında tutarlı kalır.", items: ["Uygulama içi gelen kutusu, anlık bildirimler ve isteğe bağlı günlük e-posta özeti", "Üç öncelik düzeyi, sessiz saatler, gruplanmış uyarılar ve bildirim geçmişi", "Bildirimleri bir olay kaydıyla onaylayın, erteleyin, yok sayın ya da çözün", "İşletmede vardiya yönlendirmesi, yükseltme ve vardiya devri", "Reçete onayı, kalite serbest bırakma ve diğer role dayalı onay kuyrukları"] }
    ]
  },
  {
    slug: "connected-devices",
    modules: ["devices","connections"],
    title: "Bağlı cihazlar ve entegrasyonlar",
    eyebrow: "BAĞLI CİHAZLAR",
    summary: "Planlanan yaklaşım, salt okunur fermantasyon ölçümlerini profesyonel sensör ve endüstriyel ağ geçidi verileriyle birlikte değerlendirmeyi hedefler.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business second release", "Later", "Under consideration"],
    sections: [
      { heading: "Evde bira yapım cihazları", intro: "Planlanan yaklaşım, seçili fermantasyon monitörleri için özel adaptörlerle salt okunur bağlantıları değerlendirmeyi içerir.", items: ["Olası adaptör adayları arasında Tilt hidrometreler, iSpindel ve RAPT bulunabilir; her biri uygulama ve doğrulama gerektirir.", "TiltBridge veya Pitch gibi köprüler için webhook tabanlı veri yolu, uç nokta uygulaması ve güvenlik incelemesinden sonra değerlendirilebilir.", "Tasarlanan yaklaşım, yenilenebilir ve cihaza özgü anahtarlar içerebilir.", "Planlanan cihaz-parti eşleştirmesi ve kalibrasyon kayıtları.", "Tasarlanan akış, bağlantı ve okuma durumunu gösterebilir."] },
      { heading: "Profesyonel sensörler", intro: "İşletme yol haritasında tank düzeyinde izleme akışı değerlendirilmektedir.", items: ["Planlanan ölçüm bağlamı yoğunluk, pH, çözünmüş oksijen ve basınç verilerini içerebilir.", "Planlanan tank ataması ve bağlantı durumu bağlamı.", "Profesyonel sensörler için API veya CSV ile veri alımı, bağlayıcının uygulanması ve doğrulanmasına bağlı olası bir yol olarak ele alınır.", "Modbus TCP, OPC UA ve MQTT gibi protokoller için salt okunur endüstriyel ağ geçidi bağlantısı, uygulama ve güvenlik incelemesine bağlı planlanan bir yöndür.", "Ekipmana kontrol komutu göndermek ürün kapsamının dışındadır."] },
      { heading: "Veri kullanımı ve güvenilirlik", intro: "Tasarlanan yaklaşım, sensör bağlantısı kesildiğinde de kaydedilmiş ölçümlerin yararlı kalmasını hedefler.", items: ["Cihaz veya ağ geçidinde okumaların tamponlanıp bağlantı kurulunca iletilmesi planlanan bir davranıştır.", "Planlanan kayıtlar, ölçümlerin yanında kaynak etiketlerini ve kalibrasyon bağlamını gösterebilir.", "Cihaz adaptörlerinin tek bir üreticiden bağımsız tasarlanması hedeflenir.", "Okumalar, fermantasyon eğilimleri ve yapılandırılmış eşik uyarıları için kullanılabilir.", "İşletme yol haritasında API ve üretim verisi webhook'ları değerlendirilebilir; ev biracılığı cihaz webhook'ları ayrı bir tasarım yoludur. Herkese açık bir uç nokta için uygulama, güvenlik incelemesi ve yayın onayı gerekir.", "Planlanan endüstriyel ağ geçidi yaklaşımı salt okunurdur; ekipman komutu ve kontrolü kapsam dışındadır."] },
    ]
  },
  {
    slug: "connect-your-ai-agent",
    modules: ["connections"],
    title: "Biran hakkında kendi yapay zekâna sor",
    eyebrow: "YAPAY ZEKÂ AJANINI BAĞLA",
    summary: "İkinci sürümde, kullandığınız asistanı reçetelerinize, partilerinize ve stoğunuza bağlayabileceksiniz. Asistan okuyup taslak hazırlayacak, GRISTORA hesaplayacak, kararı siz vereceksiniz.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew second release", "Business second release"],
    sections: [
      { heading: "Okuma ve arama", intro: "Okuma izni verdiğinizde asistan kendi kayıtlarınız üzerinden çalışacak.", items: ["Reçetelerde, partilerde ve stokta arama", "Reçeteleri ve sürümlerini okuma, iki sürümü karşılaştırma", "Parti kayıtlarını ve fermantasyon ölçümlerini okuma", "Stok lotlarını ve alışveriş listesini okuma"] },
      { heading: "Hesaplatma ve ekleme", intro: "Sayıları asistan değil, GRISTORA'nın hesap motoru üretecek.", items: ["GRISTORA'ya reçete hesaplatma veya ölçekletme", "Taslak reçete ekleme veya düzenleme", "Partiye ölçüm ekleme", "Alışveriş listesine satır ekleme veya düzenleme"] },
      { heading: "İzinler ve bağlantı", intro: "Her bağlantının neye erişeceğini siz seçeceksiniz.", items: ["MCP (Model Context Protocol) destekleyen asistanlar", "Her bağlantı için tek çalışma alanı", "Ayrı okuma ve yazma izinleri", "Bağlantıyı istediğiniz an kaldırma"] },
    ],
    note: "Ev ve İşletme modlarının ikinci sürümü için planlanıyor; bugün kullanılamıyor. Asistanınızın okuduğu kayıtlar kendi yapay zekâ sağlayıcınıza gider ve orada o sağlayıcının koşulları geçerli olur.",
  },
  {
    slug: "imports-exports-tools",
    modules: ["core","connections"],
    title: "İçe aktarma, dışa aktarma ve bira yapım araçları",
    eyebrow: "TAŞINABİLİRLİK VE ARAÇLAR",
    summary: "Planlanan yaklaşım, mevcut reçete çalışmalarını GRISTORA'ya taşıma yollarını, verilerin taşınabilirliğini ve reçete ile parti akışlarının yanındaki odaklı bira yapım araçlarını değerlendirir.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Homebrew second release"],
    sections: [
      { heading: "Reçete taşınabilirliği", intro: "Yol haritasında reçete taşınabilirliği için yerleşik bira dosya biçimleri değerlendirilebilir.", items: ["Biçim doğrulamasına bağlı olası BeerXML ve BeerJSON içe/dışa aktarma yolları.", "Biçim doğrulamasına bağlı olası BeerSmith .bsmx içe aktarma yolu.", "Brewfather ve Brewer's Friend reçete dışa aktarımları, doğrulanacak olası yollar olarak değerlendirilebilir.", "Planlanan içe aktarma eşleştirmesi malzeme, ekipman, stil ve birimlerin değerlendirilmesini kapsayabilir.", "Planlanan inceleme adımı, kaydetmeden önce kaynak ile GRISTORA hesaplama farklarını gösterebilir."] },
      { heading: "Odaklı bira yapım araçları", intro: "Odaklı yardımcı araçlar ilgili reçete ya da parti bağlamında yer alır.", items: ["Refraktometre düzeltmesi ve yoğunluk araçları", "Şişeler, kegler ve caskler için karbonasyon ve priming hesaplayıcıları", "Seyreltme, hacim ve birim dönüşümü", "Kısmi kaynatma, tamamlama suyu ve LME/DME/bal dönüşümleri için ekstrakt bira yapım araçları", "Dekoksiyon ve parti-gyle araçları; parti-gyle Ev modunda kullanılabilir", "Ev modunda no-chill IBU ayarı ve şişe/keg karbonasyon takibi", "Ev modunda seçili bira kontrol cihazlarına reçete aktarımı, uygulama ve doğrulamaya bağlı olası bir yol olarak değerlendirilebilir."] },
      { heading: "Raporlar ve özel kayıtlar", intro: "Yararlı kayıtları taşınabilir ve yazdırılabilir hale getirin.", items: ["Üretim formları, tank turları, fermantasyon ve paketleme formları", "Ev modunda özel üretim formu alanları ve yerleşimleri", "Planlanan dışa aktarma kapsamı reçete, parti, ekipman, su profili, malzeme, cihaz ve destek verilerini içerebilir.", "CSV ve JSON dışa aktarımları ile taranmış belge ve fotoğrafların indirilebilir arşivlerde sunulması, uygulama ve doğrulamaya bağlı olası bir kapsamdır.", "Ev modunda yarışma formu çıktısı ve özel reçete/parti alanları", "Ev modunda laboratuvar su raporlarının içe aktarılması, biçim doğrulamasına bağlı olası bir yol olarak değerlendirilebilir."] }
    ]
  },
  {
    slug: "platform-security-data",
    modules: ["connections"],
    title: "Platform, güvenlik ve veri sahipliği",
    eyebrow: "PLATFORM",
    summary: "Ürün, Apple cihazları ve masaüstü web arasında tek bir bağlantılı sistemdir; ortak bir sunucu tarafı motoru ve açık veri sahipliği denetimleri vardır.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core"],
    sections: [
      { heading: "GRISTORA nerede çalışır", intro: "Her istemcinin kendi rolü vardır.", items: ["iPad: tam özellikli yerel SwiftUI uygulaması", "iPhone: demleme günü, ölçüm, fermantasyon, stok ve alışveriş akışları; reçeteler salt okunur görünür, reçete tasarımı ve planlama iPad ve web'de", "Web: Mac ve PC tarayıcıları için tam özellikli React ve TypeScript deneyimi", "Apple Watch desteklenmez", "Android ve ayrı Mac/Windows masaüstü uygulamaları kapsam dışındadır"] },
      { heading: "Tek motor, tek doğruluk kaynağı", intro: "Aynı hesaplama ve iş kuralları her istemciye hizmet eder.", items: ["Rust hesap motoru sunucu tarafında çalışır; hesaplama kodu istemcilere gönderilmez", "Web ve Apple uygulamaları arasında ortak API ve veri modeli", "Önce çevrimiçi çalışma; çevrimdışı zamanlayıcılar ve ölçüm girişi için sınırlı, indirilen bir demleme günü paketi", "Genel çevrimdışı senkronizasyon yoktur; kuyruğa alınan demleme günü ölçümleri bağlantı geri geldiğinde yüklenir", "Sürümlü hesaplama sonuçları ve değiştirilemez reçete/parti referansları"] },
      { heading: "Güvenlik ve veri sahipliği", intro: "Güvenlik ve taşınabilirlik platformun parçasıdır.", items: ["Apple veya Google ile giriş; yedek olarak tek kullanımlık e-posta bağlantıları; şifre tabanlı kayıt yoktur", "İşletme yöneticileri için passkey'ler, oturum yönetimi ve uzaktan oturum kapatma", "Çalışma alanı ayrımı, sunucu tarafı izinler ve yalnızca eklemeli denetim kayıtları", "Şifreli depolama, korumalı dosya erişimi ve müşteri onayıyla süreli destek erişimi", "Planlanan veri taşınabilirliği kapsamı reçete, parti, ölçüm, stok, ekipman ve dosyaların dışa aktarılmasını ve hesap silme talebi akışını içerebilir."] },
      { heading: "Destek ve hizmet", intro: "Müşteri desteği ürün deneyiminin parçası olmaya devam eder.", items: ["Aranabilir yardım ve destek talebi gelen kutusu", "Müşterinin görebildiği talep geçmişi ve yanıtlar", "Gerekçe ve denetim geçmişiyle isteğe bağlı, süreli destek erişimi", "Müşteri uygulamasından ayrılmış dahili destek çalışma alanı", "Sistem durumu ve destek tanılamaları"] },
      { heading: "Çalışma alanı kurulumu, tercihler ve abonelik", intro: "İlk çalıştırma ve hesap deneyimi, ayrı bir kayıt formu yerine bir çalışma alanı etrafında şekillenir.", items: ["Rehberli ilk açılış: Ev ya da İşletme modunu, veri bölgesini ve ekipman profilini seçin", "Reçeteler, partiler, malzemeler ve stok genelinde genel arama", "Bölgesel ön ayarlar, kategoriye özgü birimler, yerel sayı/tarih biçimleri ve İngilizce/Türkçe dil desteği", "Tema, görünüm, bildirim, ekipman, hesaplama ve stil rehberi ayarları", "Abonelik ve hak yönetimi", "Hesap bağlama, oturum yönetimi, uzaktan oturum kapatma ve planlanan hesap dışa aktarma/silme akışları"] },
      { heading: "Apple ve web deneyimi", intro: "Platformun desteklediği yerlerde sistem düzeyinde kolaylıklar.", items: ["iOS Live Activities, Dynamic Island, widget'lar, zamana duyarlı bildirimler ve belge tarama", "Apple deneyiminin parçası olarak Siri ve Kısayollar entegrasyonu", "Apple Watch desteklenmez; Android ve ayrı masaüstü uygulamaları kapsam dışındadır", "Face ID veya PIN ile uygulama kilidi, paylaşılan cihaz PIN'i ve yönetici passkey'leri", "Şifreli yedeklemeler, veri taşınabilirliği ve müşterinin görebildiği destek erişim geçmişi"] }
    ]
  },
  {
    slug: "analytics-reports",
    modules: ["cost-reports"],
    title: "Raporlar, içgörüler ve sürdürülebilirlik",
    eyebrow: "RAPORLAMA VE İÇGÖRÜLER",
    summary: "Operasyonel raporlama partileri, reçeteleri ve bira üretimini kapsar.",
    audiences: ["Breweries", "Homebrewers"],
    stages: ["Homebrew MVP", "Business core", "Business second release", "Under consideration"],
    sections: [
      { heading: "Parti ve reçeteden öğrenme", intro: "Tekrarlanabilirliği anlamak için gerçek sonuçları kullanın.", items: ["Plan ve gerçekleşen parti özeti ile tadım notları", "Aynı reçeteden yapılan partileri karşılaştırın", "Ev modunda yoğunluk, verim ve tadım puanı eğilimleri"] },
      { heading: "Bira üretimi raporlaması", intro: "İşletme raporlaması üretime ve malzeme performansına odaklanır.", items: ["Demhane, dönüşüm ve süzme verimi", "Demleme gününden paketlemeye hacim kaybı", "FIFO malzeme maliyeti ve litre başına maliyet", "Tank kullanımı, parti çıktısı ve üretim panosu metrikleri", "Malzeme lotundan paketleme çalışmasına lot izlenebilirliği ve geri çağırma raporu"] }
    ]
  }
];
const featureStoriesTr: Record<string, FeatureStory> = {
  "recipe-design": {
    question: "Son partiyi hangi değişiklik iyileştirdi ve aynı biçimde yeniden üretebilir misiniz?",
    capabilities: [
      { title: "Dört başlangıç yolu", text: "Boş bir reçeteden, stil tabanlı bir şablondan ya da mevcut bir reçetenin kopyasından başlayın; sonra ekipmanınıza ve parti hacminize uyarlayın." },
      { title: "Sonuçları gösteren düzenleyici", text: "Tahıl oranlarını ya da OG, IBU ve renk hedeflerini değiştirin; etkisini demleme gününden önce reçetenin geri kalanında görün." },
      { title: "Güvenilir sürümler", text: "Yayımlanan sürümler değişmez, her parti kullandığı sürümü saklar ve iki sürüm yan yana karşılaştırılabilir." },
      { title: "Referans olarak stiller", text: "Reçeteyi BJCP ve Brewers Association stil aralıklarıyla ya da özel bir rehberle karşılaştırın." },
    ],
    modes: {
      business: "Reçeteler taslak, inceleme ve onay adımlarından geçer; kilitli reçete yanlışlıkla yapılan değişikliklere karşı korunur.",
      home: "Rehberli ilk reçete ve başlangıç şablonları düzenleyiciyi kolay tutar; altta aynı sürüm yapısı çalışır.",
    },
    next: "brewing-calculations",
  },
  "brewing-calculations": {
    question: "Bu değer nereden geldi ve bir dahaki sefere de aynı çıkar mı?",
    capabilities: [
      { title: "Temel reçete değerleri", text: "İlk ve son yoğunluk, attenuasyon, ABV, IBU ve renk; girdileri açıkça listelenmiş olarak hesaplanır." },
      { title: "Uzman modeller", text: "Maya starterı, karbonasyon ve priming, bal likörü ve elma şarabı fermantasyonu, seyreltme ve no-chill araçları temel setin yanında yer alır." },
      { title: "Nasıl hesaplandı", text: "Önemli sonuçlar girdilerini ve yöntemini açıklar; kaydedilen her sonuç onu üreten hesap motoru sürümünü saklar." },
      { title: "Her ekran için tek motor", text: "Hesap motoru sunucuda çalışır; web, iPad ve iPhone aynı kuralları ve birimleri kullanır." },
    ],
    modes: {
      business: "Yöntem seçimi ve gelişmiş varsayılanlar, bira üreticisinin tüm reçetelerinde aynı biçimde hesap yapmasını sağlar.",
      home: "Aynı motor daha sade bir reçete görünümünün arkasında çalışır; uzman yöntemler hesap ayarlarında bulunur.",
    },
    next: "water-mash-yeast",
  },
  "water-mash-yeast": {
    question: "Su, mayşe ve maya planı üretmek üzere olduğunuz reçeteye hâlâ uyuyor mu?",
    capabilities: [
      { title: "Gerçek rapordan su profili", text: "Laboratuvar su raporunu girin, hedef profili belirleyin, tuz ve asit eklemelerini hesaplayın." },
      { title: "Reçeteye bağlı mayşe planı", text: "Dinlenmeler, sıcaklıklar, infüzyon ve dekoksiyon adımları, mayşe pH tahmini ve su hacimleri tek bir çizelgede." },
      { title: "Maya hazırlığı göz önünde", text: "İki aşamalı olanlar dahil starter planlayın; maya yaşını ve fermantasyon hedeflerini reçeteyle birlikte tutun." },
    ],
    modes: {
      business: "Hektolitre başına kuru maya aşılama rehberi ile maya hasadı ve jenerasyon takibi işletme çekirdeğinin parçasıdır.",
      home: "BIAB ekipmanı ve tahıl emilimi doğrudan hesaba katılır; gelişmiş ev modunda maya yönetimi açılabilir.",
    },
    next: "brew-day",
  },
  "brew-day": {
    question: "Demleme gününde gerçekte ne yaptınız ve bu plandan ne kadar farklıydı?",
    capabilities: [
      { title: "Adım adım zaman çizelgesi", text: "Demleme gününü iPhone, iPad ya da webde yürütün; her adımda zamanlayıcı, hedef değer ve ölçüm girişi bulunur." },
      { title: "Plan ve gerçekleşen yan yana", text: "Gerçek miktarları, süreleri, sıcaklıkları ve hacimleri kaydedin; kaynak reçeteyi değiştirmeden sapmaları işaretleyin." },
      { title: "Gerektiğinde kâğıt", text: "QR kodlu A4 ya da US Letter üretim formunu yazdırın, ölçümleri aynı partiye girin ya da tarayın." },
    ],
    modes: {
      business: "Birden fazla parti aynı anda yürüyebilir; çalışma alanı taranmış formları zorunlu tutabilir ve saklama kuralları uygulayabilir.",
      home: "Form bölümleri ve alanları özelleştirilebilir; gerçekleşen sonuç bir sonraki reçetenin taslağına dönüşebilir.",
    },
    next: "fermentation-monitoring",
  },
  "fermentation-monitoring": {
    question: "Bugün hangi parti ilgi istiyor ve fermantasyon planladığınız gibi gidiyor mu?",
    capabilities: [
      { title: "Her partiye bir zaman çizelgesi", text: "Aşamalar, ölçümler, notlar, fotoğraflar ve olaylar demleme gününden paketlemeye kadar bir arada kalır." },
      { title: "Kaynağı belli ölçümler", text: "Cihazdan, elle ya da kâğıttan gelen yoğunluk, sıcaklık ve pH değerleri nereden geldiği etiketiyle görünür." },
      { title: "Gürültüsüz uyarılar", text: "Sabitlenen yoğunluk ya da hedef dışı sıcaklık gibi kurallar; öncelik seviyeleri, sessiz saatler ve tek bildirim kutusuyla." },
      { title: "Biten partilerden öğrenin", text: "Aynı reçeteden yapılan partileri OG, FG, verim ve tadım puanına göre karşılaştırın." },
    ],
    modes: {
      business: "Uyarılar vardiya yönlendirmesini izler ve bir sonraki sorumluya iletilir; tank widget'ları durumu bir bakışta gösterir.",
      home: "Elle ölçüm hatırlatmaları, şişe ve fıçıda olgunlaştırma takibi ve reçete taslağına dönüşebilen tadım notları.",
    },
    next: "equipment-calibration",
  },
  "equipment-calibration": {
    question: "Hesaplarınız kendi ekipmanınızın gerçek davranışını yansıtıyor mu?",
    capabilities: [
      { title: "Rehberli ekipman profilleri", text: "Mayşe kazanını, kaynatma kazanını, fermantörü ve paketleme kaplarını rehberli bir kurulumla tanımlayın." },
      { title: "Gerçeğe uyan kayıplar", text: "Tahıl emilimi, buharlaşma, ölü hacim ve soğuma büzülmesi reçete ölçeklemeye ve verime yansır." },
      { title: "Kap hazırlığı", text: "Tank kapasitesi, basınç sınırı, doluluk ve son temizlik kaydı her kabın yanında durur." },
    ],
    modes: {
      business: "Birden fazla demhane ve kap profili, üretim takviminde kap uygunluğu ve kalibrasyon kayıtları.",
      home: "Ev ekipmanı için ilk profil; ölçülen parti sonuçları geldikçe daha doğru hale gelir.",
    },
    next: "planning-scheduling",
  },
  "planning-scheduling": {
    question: "Bira belirli bir tarihte hazır olacaksa ne zaman üretilmesi gerekir?",
    capabilities: [
      { title: "Tarihten geriye planlama", text: "Demleme gününü, fermantasyon adımlarını, kuru şerbetçiotu eklemeyi, soğutmayı ve paketlemeyi biranın hazır olacağı tarihe göre yerleştirin." },
      { title: "Gerçekçi süreler", text: "Isıtma ve soğutma tahminleri güç, hacim ve ekipmanı kullanır; geçmiş ekipman performansıyla iyileşir." },
      { title: "Tüm aktif işler tek listede", text: "Tek bir Bugün listesi, aktif partilerin tüm görevlerini toplar." },
    ],
    modes: {
      business: "Kapasite ve çakışma uyarılı tank takvimi, role göre üretim görünümleri ve duvar ekranı modu.",
      home: "Fermantasyon profillerinden gelen hatırlatmalar evdeki birkaç partiyi takvimde tutar.",
    },
    next: "inventory-costing",
  },
  "inventory-costing": {
    question: "Bir sonraki partinin maltı stokta mı ve bu parti gerçekte kaça mal oldu?",
    capabilities: [
      { title: "Tek malzeme kütüphanesi", text: "Malt, şerbetçiotu, maya, su ve diğer malzemeler; özellikleri, ikameleri ve özel kayıtlarıyla." },
      { title: "Lotu izleyen stok", text: "Mal kabul, sayım ve hareket defteri neyin geldiğini, neyin kullanıldığını ve neyin kaldığını kaydeder." },
      { title: "Kayıtlı değerlerden maliyet", text: "Parti ve litre maliyeti FIFO lot fiyatlarından ve partide kaydedilen miktarlardan hesaplanır." },
    ],
    modes: {
      business: "Stok lotları, tedarikçi bilgileri, rezervasyonlar, barkod desteği ve COA kayıtları; üretim için lot uygunluğuyla.",
      home: "Basit stok miktarları, alt sınırlar ve alışveriş listesi; isteğe bağlı reçete maliyeti planlanıyor.",
    },
    next: "production-management",
  },
  "production-management": {
    question: "Ekibin bugün ne yapması gerekiyor ve her bira şu anda nerede?",
    capabilities: [
      { title: "Her role bir pano", text: "Üretim panosu partileri aşamaya ve tanka göre gruplar; operatörlerin kendi Bugün listesi olur." },
      { title: "Biranın fiziksel yolculuğu", text: "Kaplar arasındaki transferler, bölmeler ve harmanlar hacim ve kayıplarıyla kaydedilir." },
      { title: "Bağlantısı kopmayan kayıtlar", text: "Operatör adımları, ölçümler, sapmalar ve düzeltici kararlar partiyle kalır; kapanmış kayıtlarda denetim izi tutulur." },
      { title: "Vardiya devri", text: "Açık uyarılar ve üretim notları bir vardiyadan diğerine geçer." },
    ],
    modes: {
      business: "Küçük bira üreticileri için: üretim alanında iPad, tank turları, temizlik durumu uyarıları ve lottan partiye geri çağırma raporları.",
      home: "Ev modunda yer almaz. Ev biracıları demleme günü, fermantasyon ve parti kayıtlarını ortak çekirdek çalışma alanında tutar.",
    },
    next: "quality-laboratory",
  },
  "quality-laboratory": {
    question: "Bu parti spesifikasyona uyuyor mu ve paketlenebileceğine kim karar verdi?",
    capabilities: [
      { title: "Her bira için spesifikasyon", text: "ABV, OG, FG, IBU, renk ve pH için hedef aralıklar; ayrıca çözünmüş oksijen, bulanıklık ve mikrobiyoloji." },
      { title: "Laboratuvar ve duyusal kayıtlar", text: "Laboratuvar sonuçları ve tadım puanları partiyle kalır; düzeltmeler eski değerin üzerine yazılmaz, kaydedilir." },
      { title: "Açık bir serbest bırakma kararı", text: "Paketlemeden önce partiyi gerekçesiyle bekletin, reddedin ya da serbest bırakın." },
    ],
    modes: {
      business: "Paketlemeden önce serbest bırakma onayı, duyusal paneller ve çift imzalı HACCP kontrol noktaları.",
      home: "Ev modunda yer almaz. Ev biracıları tadım notlarını parti zaman çizelgesine yazar.",
    },
    next: "packaging-compliance",
  },
  "packaging-compliance": {
    question: "Ne paketlendi, hangi formatta ve bira girmeden önce tank temiz miydi?",
    capabilities: [
      { title: "Paketleme kayıtları", text: "Şişe, kutu, fıçı ve İngiltere tipi cask formatları; miktar, kayıp, paketleme verimi ve lot kodlarıyla." },
      { title: "Hazırlığa bağlı temizlik", text: "CIP kimyasalı, konsantrasyon, sıcaklık ve doğrulama kaydedilir; temizlenmemiş bir tank atanırken uyarı verilir." },
      { title: "Üretim tarafı raporlama", text: "Ülkeye özgü vergi hesapları ve rapor şablonları üretim kayıtlarını destekler; muhasebe ya da satış sistemlerinin yerini almaz." },
    ],
    modes: {
      business: "Bir partide birden fazla kap türü, karbonasyon planlama ve İngiltere pazarı için cask olgunlaştırma rehberi.",
      home: "Ev modunda yer almaz. Ev biracıları şişe priming ve fıçı karbonasyonunu bira araçlarıyla planlar.",
    },
    next: "team-notifications",
  },
  "team-notifications": {
    question: "Bunu kimin bilmesi gerekiyor ve kim değiştirebilir?",
    capabilities: [
      { title: "Tek çalışma alanı, iki mod", text: "Başta Ev ya da İşletme modunu seçin; sonra reçeteleri ve geçmişi kaybetmeden değiştirin." },
      { title: "Roller ve yetkiler", text: "Sahip, baş biracı, operatör, kalite, depo ve salt okunur denetçi rolleri; ayrıca özel roller." },
      { title: "Doğru kişiye bildirim", text: "Uygulama içi kutu, anlık bildirim ve isteğe bağlı günlük e-posta özeti; kimin neyi onayladığı kaydıyla." },
      { title: "Onay kuyrukları", text: "Reçete onayı, kalite serbest bırakma ve diğer role bağlı onaylar tek yerde." },
    ],
    modes: {
      business: "Kişisel PIN'li ortak üretim iPad'leri, vardiya yönlendirmesi, üst kademeye iletme ve vardiya devri.",
      home: "Gelişmiş işletme alanları görünmez; bir reçete ya da parti üzerinde birlikte çalışmak için birini davet edebilirsiniz.",
    },
    next: "connected-devices",
  },
  "connected-devices": {
    question: "Fermantörlerinizden gelen ölçümler, kimse yeniden yazmadan parti kaydına ulaşabilir mi?",
    capabilities: [
      { title: "Tasarım gereği salt okunur", text: "Planlanan yön yalnızca gözlem almaktır; ekipmana kontrol komutu göndermek kapsam dışıdır." },
      { title: "Değerlendirilen fermantasyon cihazları", text: "Tilt, iSpindel ve RAPT gibi cihazlar için adaptörler adaydır; her biri uygulama ve doğrulamaya bağlıdır." },
      { title: "Kaynak ve kalibrasyon bağlamı", text: "Planlanan kayıtlar bir ölçümün nereden geldiğini ve arkasındaki kalibrasyonu gösterir." },
    ],
    modes: {
      business: "Yol haritası tank sensörlerini ve salt okunur endüstriyel ağ geçitlerini daha sonra, bağlantı çalışması ve güvenlik incelemesine bağlı olarak değerlendiriyor.",
      home: "Seçili fermantasyon cihazları başlangıç noktasıdır; elle ölçüm cihaz olmadan da çalışır.",
    },
    next: "connect-your-ai-agent",
  },
  "connect-your-ai-agent": {
    question: "Kendi partilerinizi, zaten kullandığınız asistana düz cümlelerle sorabilir misiniz?",
    capabilities: [
      { title: "Okur ve arar", text: "Verdiğiniz izinler içinde reçetelerinize, partilerinize, ölçümlerinize ve stoğunuza bakacak." },
      { title: "Hesaplatır ve ölçekler", text: "Reçeteyi GRISTORA'ya hesaplatacak veya ölçekletecek. Sayıları hesap motoru üretecek." },
      { title: "Taslak ve kayıt ekler", text: "Yazma izni verirseniz taslak reçete, ölçüm ve alışveriş satırı ekleyecek. Kontrol eden siz olacaksınız." },
    ],
    agent: {
      example: {
        question: "Son üç IPA'mda hedef FG'yi neden tutturamadım?",
        reading: "Asistan üç parti kaydını okuyor",
        columns: ["Parti", "Hedef FG", "Ölçülen FG", "Mayşe, hedef 66,0 °C"],
        rows: [
          ["IPA 14", "1.012", "1.016", "67,8 °C"],
          ["IPA 15", "1.012", "1.015", "67,4 °C"],
          ["IPA 16", "1.012", "1.014", "67,1 °C"],
        ],
        answer: [
          "Üçünde de mayşe planlanandan sıcaktı ve yoğunluk hedefin üstünde kaldı. En sıcak mayşe en yüksek değerde bitti.",
          "Üç parti kanıt sayılmaz. Reçeteyi değiştirmeden önce mayşe termometrenizi kontrol edin.",
        ],
      },
      cannot: [
        { title: "Yayımlayamayacak", text: "Taslak, siz yayımlayana kadar taslak kalır. Yayımlanmış reçete sürümü değişmez." },
        { title: "Onaylayamayacak", text: "Reçete onayı ve kalite onayı insanlarda kalır." },
        { title: "Silemeyecek", text: "Bu bağlantıyla hiçbir reçete, parti, ölçüm veya stok kaydı silinemez." },
        { title: "Stok hareketi yapamayacak", text: "Stok hareketlerini GRISTORA içinde siz veya ekibiniz yaparsınız." },
      ],
      steps: [
        { title: "Adresi kopyalayın", text: "GRISTORA'da bağlı uygulamalar ayarlarını açıp MCP adresini kopyalayın." },
        { title: "Asistanınıza ekleyin", text: "Adresi, MCP destekleyen asistanınızın bağlantı ayarlarına yapıştırın." },
        { title: "Neye erişeceğini seçin", text: "GRISTORA onay sayfasında çalışma alanını ve izinleri seçin. Yazma ve maliyet ayrı seçimlerdir." },
      ],
      controls: [
        { title: "Role bağlı yetki", text: "Bir bağlantının yetkisi, onu kuran kişinin rolünü hiçbir zaman aşmayacak." },
        { title: "Ayrı maliyet izni", text: "Maliyetler yalnız ayrı izinle ve rol maliyeti görebiliyorsa paylaşılacak." },
        { title: "Denetim izi", text: "Bu bağlantıyla eklenen veya değiştirilen her kayıt, denetim izinde MCP üzerinden yapıldı diye görünecek. Okumalar oraya yazılmaz." },
        { title: "Yönetici anahtarı", text: "Çalışma alanı yöneticisi ajan bağlantılarını herkes için kapatabilecek. Mevcut bağlantılar sona erecek." },
      ],
    },
    modes: {
      business: "Her ekip üyesi kendi asistanını rolünün sınırları içinde bağlayacak. Yönetici bağlantıları kapatabilecek.",
      home: "Bir partinin neden farklı çıktığını sorun, ölçeklenmiş reçeteyi de incelemek üzere taslak olarak kaydedin.",
    },
    next: "imports-exports-tools",
  },
  "imports-exports-tools": {
    question: "Mevcut reçetelerinizi getirebilir ve kayıtlarınızı yeniden dışarı alabilir misiniz?",
    capabilities: [
      { title: "Değerlendirilen reçete taşınabilirliği", text: "BeerXML, BeerJSON ve diğer yerleşik formatlar format doğrulamasına bağlı olarak değerlendiriliyor." },
      { title: "Odaklı bira araçları", text: "Refraktometre düzeltmesi, karbonasyon ve priming, seyreltme ve birim dönüşümü ait oldukları reçete ya da parti içinde." },
      { title: "Yazdırılabilir kayıtlar", text: "Üretim formları, tank turları, fermantasyon ve paketleme formları yazdırılıp üretim alanında kullanılabilir." },
    ],
    modes: {
      business: "Tank turları ve üretim formları, parti kaydının yanında üretim alanını destekler.",
      home: "Özel form alanları, parti-gyle araçları, yarışma formları ve şişe ile fıçı karbonasyon takibi.",
    },
    next: "platform-security-data",
  },
  "platform-security-data": {
    question: "Bira verileriniz nerede duruyor ve onları yanınızda götürebilir misiniz?",
    capabilities: [
      { title: "Apple cihazları ve web", text: "Yerel iPad uygulaması, demleme günü ve ölçümler için iPhone uygulaması ve Mac ile PC tarayıcıları için tam web uygulaması." },
      { title: "Tek motor, tek doğru kaynak", text: "Hesaplar sunucuda çalışır; her istemci aynı API'yi ve veri modelini kullanır." },
      { title: "Şifresiz giriş", text: "Apple ya da Google ile giriş; yedek olarak tek kullanımlık e-posta bağlantısı." },
      { title: "Dışarı alabileceğiniz veri", text: "Planlanan taşınabilirlik kapsamı reçeteleri, partileri, ölçümleri ve dosyaları dışa aktarmayı ve hesap silme talebini içerir." },
    ],
    modes: {
      business: "Yönetici passkey'leri, çalışma alanı ayrımı, sunucu tarafı yetkiler ve yalnızca eklenebilen denetim kayıtları.",
      home: "Face ID ya da PIN ile uygulama kilidi ve çalışma alanını ile ekipman profilini kuran rehberli ilk açılış.",
    },
    next: "analytics-reports",
  },
  "analytics-reports": {
    question: "Partileriniz daha tutarlı hale geliyor mu ve hacim nerede kayboluyor?",
    capabilities: [
      { title: "Plan ve gerçekleşen", text: "Her parti özeti hedefleri kaydedilen sonuçlar ve tadım notlarıyla karşılaştırır." },
      { title: "Partiden partiye karşılaştırma", text: "Aynı reçeteden yapılan partileri karşılaştırarak ne kadar tekrarlanabilir olduklarını görün." },
      { title: "Üretim raporları", text: "Demhane verimi, demleme gününden paketlemeye hacim kaybı ve litre başına maliyet." },
    ],
    modes: {
      business: "Tank kullanımı, parti çıktısı, FIFO malzeme maliyeti ve malzeme lotundan paketleme kaydına geri çağırma raporları.",
      home: "Kendi partileriniz boyunca yoğunluk, verim ve tadım puanı eğilimleri.",
    },
    next: "recipe-design",
  },
};

export const featuresTr: FeaturePage[] = withStories(featureBaseTr, featureStoriesTr, "features.tr.ts");
