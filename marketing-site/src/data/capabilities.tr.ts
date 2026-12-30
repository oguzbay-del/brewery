/**
 * Turkish capability page copy for the brewing-and-fermentation category
 * (WP-14b). The ids, feature slugs, section slugs and icons match
 * `src/data/capabilities.ts` one to one.
 */

import type { CapabilityContent } from './capabilities';

export const capabilityCategoryTr = 'brewing-and-fermentation';

export const brewingAndFermentationCapabilitiesTr: CapabilityContent[] = [
  {
    id: 'brew-day/brew-day-record',
    feature: 'brew-day',
    section: 'brew-day-record',
    category: capabilityCategoryTr,
    icon: 'timer',
    summary:
      'Üretim günü kaydı bir partiyi ilk ölçümden son ölçüme kadar, işin yapıldığı sırayla izler. Siz ölçtüğünüz değeri girersiniz; GRISTORA her değeri gün başlamadan planlanan hedefin yanında tutar.',
    items: [
      {
        title: 'Tarif sürümünden açılır',
        body:
          'Kayıt, kullanılan tarif sürümü ve planlanan parti hacmiyle başlar. Planlanan hedefler başta sabitlenir; sonradan girilen bir ölçüm planı değiştirmez.',
      },
      {
        title: 'Günün sırasına göre girişler',
        body:
          'Su, mayşe, kaynatma, şerbetçiotu eklemeleri ve transferin her birinin kendi adımı vardır. Adım kaydedildiği saati taşır; kayıt günün akışını okur.',
      },
      {
        title: 'Ölçülen değer planlananın yanında',
        body:
          'Ölçülen değer, ait olduğu hedefle birlikte saklanır. İki değer ayrı bir raporda değil, aynı satırda görünür.',
      },
      {
        title: 'Tüm parti için tek kayıt',
        body:
          'Üretim günü parti kaydının ilk bölümüdür, ayrı bir sayfa değildir. Sonraki fermentasyon ve paketleme girişleri aynı kayda eklenir.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında kayıt tanka ve kaydı kaydeden kişiye bağlanır. Ekip üyeleri gün hâlâ açıkken kaydı okuyabilir.',
    home:
      'Ev çalışma alanında kayıt bilerek kısa tutulur. Ölçtüğünüz değerleri girersiniz, gerisini atlarsınız.',
  },
  {
    id: 'brew-day/batch-timeline',
    feature: 'brew-day',
    section: 'batch-timeline',
    category: capabilityCategoryTr,
    icon: 'calendar-days',
    diagram: '/images/diagrams/business-batch-timeline.svg',
    summary:
      'Parti zaman çizelgesi ne olduğunu ve ne zaman olduğunu tek bir dikey çizgide gösterir. Bir adım, aynı iş ikinci kez yazıldığı için değil, bir kayıt kaydedildiği için görünür.',
    items: [
      {
        title: 'Adımlar kayıtlardan doğar',
        body:
          'İlgili kayıt kaydedildiğinde çizelgeye bir adım eklenir. Çizgideki hiçbir şey elle yazılmaz, böylece çizgi kayıtla çelişemez.',
      },
      {
        title: 'Planlanan ve yapılan ayrı kalır',
        body:
          'Planlanan adım, kaydı oluşana kadar planlandı olarak işaretli kalır. Her girişi okumadan partide neyin açık olduğunu görürsünüz.',
      },
      {
        title: 'Zaman sırası korunur',
        body:
          'Her giriş kaydedildiği saati taşır. Çizgideki sıra, işin yapılma sırasıdır ve çizgideki hiçbir giriş sonradan taşınmaz.',
      },
      {
        title: 'Çizgi paketlemeden sonra da sürer',
        body:
          'Aynı parti kaydı çizginin tamamını tutar. Partiye haftalar sonra döndüğünüzde de okunabilir kalır ve eski bir giriş gün içindeki yerini korur.',
      },
    ],
    business:
      'Doğru role sahip ekip üyeleri aynı parti zaman çizelgesine kayıt ekleyebilir; böylece çizgi tüm ekip için tek bir geçmiş olur.',
    home:
      'Ev zaman çizelgesi tek seferde bir partiyi ve yalnızca sizin kaydettiğiniz adımları gösterir.',
  },
  {
    id: 'brew-day/target-vs-actual',
    feature: 'brew-day',
    section: 'target-vs-actual',
    category: capabilityCategoryTr,
    icon: 'arrow-left-right',
    diagram: '/images/diagrams/target-vs-actual-example.svg',
    summary:
      'Hedef parti başlamadan konur, ölçülen değer ise okumadan sonra girilir. GRISTORA iki değeri de tutar ve aralarındaki farkı parti kaydının bir parçası olarak gösterir.',
    items: [
      {
        title: 'Hedefler tariften gelir',
        body:
          'Planlanan yoğunluk, hacim ve şerbetçiotu miktarları partinin başlatıldığı tarif sürümünden okunur. Ölçülen bir değer eklendiğinde bu hedefler yerinden oynamaz.',
      },
      {
        title: 'Ölçülen değer bir kez girilir',
        body:
          'Ölçülen değer bir kez yazılır. Aynı değer, partinin göründüğü her yerde görünür; böylece kayıt ile rapor çelişemez. Rapor için aynı okumayı ikinci kez yazmazsınız.',
      },
      {
        title: 'Fark gösterilir, puanlanmaz',
        body:
          'GRISTORA hedef ile ölçülen değer arasındaki farkı gösterir. Partiyi notlamaz, farkı gizlemez; sayıların parti için ne anlama geldiğine siz karar verirsiniz.',
      },
      {
        title: 'Hesap görünür kalır',
        body:
          'Bir değer hesaplanıyorsa yöntem ve girdiler sonucun yanında durur. Adımı açıp kontrol edebilirsiniz. Hesap, aynı parti kaydından sonradan yeniden okunabilir.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında karşılaştırma, ekibin gün sonunda okuduğu parti kaydının içinde yer alır.',
    home:
      'Ev çalışma alanında karşılaştırma, önünüzdeki parti için gösterilir.',
  },
  {
    id: 'fermentation/fermentation-profile',
    feature: 'fermentation',
    section: 'fermentation-profile',
    category: capabilityCategoryTr,
    icon: 'activity',
    diagram: '/images/diagrams/fermentation-profile-example.svg',
    summary:
      'Fermentasyon profili bir parti için sıcaklık ve süre planını tek yerde tutar. Fermentasyon sırasında alınan okumalar bu planın karşısında gösterilir; böylece partinin nerede olduğunu her an görürsünüz.',
    items: [
      {
        title: 'Bir parti için bir profil',
        body:
          'Profil parti kaydına aittir. Çalışma alanındaki her partiyi değiştiren genel bir ayar değildir; ikinci bir parti kendi profilini korur.',
      },
      {
        title: 'Okumalar planın karşısında durur',
        body:
          'Fermentörden gelen sıcaklık okuması, profilde alındığı noktada gösterilir. Plan arka planda görünür kalır.',
      },
      {
        title: 'Değişiklik geçmişi tutulur',
        body:
          'Fermentasyon sırasında plan değişirse önceki sürüm, değişiklik saatiyle birlikte kayıtta kalır. Herhangi bir anda hangi sürümün etkin olduğunu görebilirsiniz.',
      },
      {
        title: 'Profil bir kayıttır, kumanda paneli değil',
        body:
          'Profil neyin planlandığını ve neyin ölçüldüğünü tutar. Ekipmanı açıp kapatmaz. Planın ve okumaların kaydıdır.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında profil, partiyi tutan tanka bağlanır; böylece plan ve tank birlikte okunur.',
    home:
      'Ev çalışma alanında profil parti kaydıyla birlikte açılır ve telefonda hızla kontrol edilir.',
  },
  {
    id: 'fermentation/observations',
    feature: 'fermentation',
    section: 'observations',
    category: capabilityCategoryTr,
    icon: 'bar-chart-3',
    diagram: '/images/diagrams/fermentation-observation-timeline.svg',
    summary:
      'Fermentasyon gözlemleri, parti fermente olurken aldığınız okumalardır: yoğunluk, sıcaklık, görünüm ve tat. Her gözlem, alındığı saat ve geldiği kaynakla birlikte saklanır.',
    items: [
      {
        title: 'Saat ve kaynak okumanın parçasıdır',
        body:
          'Bir gözlem çıplak bir sayı değildir. Alındığı saati ve geldiği kaynağı taşır. Saat ve kaynak, değerle birlikte parti kaydında kalır.',
      },
      {
        title: 'Elle ve cihazdan gelen okumalar işaretlenir',
        body:
          'Yazılan bir okuma ile cihazdan gelen bir okuma farklı kaynak taşır; böylece fark listede açıkça görünür.',
      },
      {
        title: 'Notlar okumayla birlikte kalır',
        body:
          'Bir gözlemin yanına kısa bir not konabilir. Parti yeniden açıldığında not okumayla birlikte gelir. Not, aynı liste girdisinin parçasıdır.',
      },
      {
        title: 'Liste zaman sırasıyla okunur',
        body:
          'Gözlemler alındıkları sırayla listelenir. Yeni bir okuma eskilerini gizlemez; birbirine yakın saatlerde alınan iki okuma da kendi saatini gösterir.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında birden çok kişiden gelen gözlemler, kendi saatleriyle aynı parti listesinde toplanır.',
    home:
      'Ev çalışma alanında gözlemler kısa bir listedir ve parti ekranından eklenir.',
  },
  {
    id: 'fermentation/batch-tracking',
    feature: 'fermentation',
    section: 'batch-tracking',
    category: capabilityCategoryTr,
    icon: 'workflow',
    summary:
      'Parti takibi bir partiyi üretim gününden paketlemeye kadar tek bir kayıtta izler. Güncel adım, kaydedilen son kayıttan gelir; böylece durum ikinci kez yazılmaz.',
    items: [
      {
        title: 'Tüm adımlarda tek kayıt',
        body:
          'Üretim günü, fermentasyon, transfer ve paketleme aynı parti kaydına yazar. Hiçbir adım yeni bir sayfa açmaz; üretim gününden bir not paketlemede de yerinde durur.',
      },
      {
        title: 'Durum kayıttan gelir',
        body:
          'Partinin bulunduğu adım, kaydedilen son kayıttan çıkar. Ayrıca eşitlenmesi gereken bir durum alanı yoktur.',
      },
      {
        title: 'Açık adımlar görünür',
        body:
          'Henüz kaydı olmayan bir adım açık olarak görünür; böylece partinin neye ihtiyacı olduğunu görürsünüz. Kayıtlar kaydedildikçe açık adımların listesi kısalır.',
      },
      {
        title: 'Partiler adıyla bulunur',
        body:
          'Bir parti adıyla ya da numarasıyla açılır; tam kayıt oradan görüntülenir. Her parti tek bir ad taşır; böylece aynı parti her adımda aynı adla bulunur.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında bir parti, içinde bulunduğu tanka göre süzülebilir; böylece liste sahadaki durumla örtüşür.',
    home:
      'Ev çalışma alanında parti listesi baştan sona okunacak kadar kısadır.',
  },
  {
    id: 'equipment/equipment-records',
    feature: 'equipment',
    section: 'equipment-records',
    category: capabilityCategoryTr,
    icon: 'boxes',
    summary:
      'Bir tank, fermentör ya da ölçü aletinin kendi kaydı olabilir. Kayıt, öğenin ne olduğunu, nerede kullanıldığını ve hangi partilerde kullanıldığını tutar.',
    items: [
      {
        title: 'Her öğe için tek kayıt',
        body:
          'Her öğe kendi kaydını alır. Kayıt, öğeyi kullanan her partinin içine kopyalanmaz.',
      },
      {
        title: 'Partiler öğeye bağlanır',
        body:
          'Bir parti öğeyi kullandığında parti kaydı öğeye işaret eder. Öğe de kullanıldığı partileri gösterir ve parti öğeyi aynı bağlantıdan açar.',
      },
      {
        title: 'Notlar öğeyle birlikte kalır',
        body:
          'Eklediğiniz açıklamalar öğe kaydında kalır ve öğeyi kullanan partilerden görünür. Not her partinin içine kopyalanmaz; metin tek yerde durur.',
      },
      {
        title: 'Öğe kullanımdan sonra da okunur',
        body:
          'Artık kullanılmayan bir öğe kaydını korur; böylece eski partiler doğru okunmaya devam eder. Adı kayıtta kalır; böylece eski bir parti işin nerede yapıldığını yine gösterir.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında öğe listesi ekip tarafından paylaşılır; sahadaki tank ile kayıttaki tank aynı girdidir.',
    home:
      'Ev çalışma alanında öğe listesi, kullandığınız birkaç tankı ve ölçü aletini tutar.',
  },
  {
    id: 'equipment/calibration-record',
    feature: 'equipment',
    section: 'calibration-record',
    category: capabilityCategoryTr,
    icon: 'gauge',
    diagram: '/images/diagrams/calibration-record-model.svg',
    summary:
      'Kalibrasyon kendi kaydı olarak saklanır ve ait olduğu ölçü aletine bağlanır. Bir okuma, alındığı anda hangi kalibrasyonun kullanıldığını taşır; böylece değer ve arkasındaki kalibrasyon birlikte okunur.',
    items: [
      {
        title: 'Kalibrasyon tarihli bir kayıttır',
        body:
          'Her kalibrasyon girdisi, kaydedildiği saat ve ait olduğu ölçü aletiyle birlikte saklanır.',
      },
      {
        title: 'Geçmiş ölçü aletinde toplanır',
        body:
          'Kalibrasyon girdileri ölçü aletinin kaydında toplanır; böylece geçmiş tek yerde durur. Eski girdiler okunabilir kalır; böylece güncel kalibrasyondan önce neyin kullanıldığını görürsünüz.',
      },
      {
        title: 'Okumalar kalibrasyona işaret eder',
        body:
          'Bir kalibrasyondan sonra alınan okuma o kalibrasyon girdisine başvurur. Hangi girdinin kullanıldığını görürsünüz ve bu bağ okumayla birlikte parti kaydında kalır.',
      },
      {
        title: 'Son kalibrasyon görünür',
        body:
          'Ölçü aletinin kaydı, bir kalibrasyonun en son ne zaman kaydedildiğini onu izleyen okumaların yanında gösterir. Bu, güncel kalibrasyonu bulmayı kolaylaştırır.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında ölçü aleti kaydı ekip tarafından paylaşılır; bir kişinin kaydettiği kalibrasyon sonraki kişiye görünür.',
    home:
      'Ev çalışma alanında bir kalibrasyon girdisi birkaç dakikada eklenir ve ölçü aletiyle birlikte kalır.',
  },
  {
    id: 'equipment/measurement-source',
    feature: 'equipment',
    section: 'measurement-source',
    category: capabilityCategoryTr,
    icon: 'radio',
    diagram: '/images/diagrams/measurement-source-context.svg',
    summary:
      'Ölçülen bir değere, nereden geldiğini bildiğinizde daha kolay güvenirsiniz. GRISTORA bir okumanın kaynağını değerle ve alındığı saatle birlikte saklar.',
    items: [
      {
        title: 'Kaynak değerle birlikte saklanır',
        body:
          'Bir okuma kaynağını, saatini ve değerini birlikte taşır. Üçü aynı yerde durur; böylece bir değer saati ve kaynağı olmadan görünmez.',
      },
      {
        title: 'Elle giriş de bir kaynaktır',
        body:
          'Bir kişinin yazdığı değer, elle giriş olarak saklanır ve bir cihaz etiketinin arkasına gizlenmez. Yazılan değer onu giren kişiyi taşır; böylece kaynak sonradan tahmin edilmez.',
      },
      {
        title: 'Kaynak kayıtta görünür',
        body:
          'Kaynak parti kaydında görünür ve parti yeniden açıldığında korunur. Değerin kayda nasıl geldiğini kayıttan görebilirsiniz. Kayıt sonradan okunduğunda kaynak kaybolmaz.',
      },
      {
        title: 'Kaynaklar birlikte okunur',
        body:
          'Farklı kaynaklardan gelen okumalar aynı parti için yan yana okunabilir. Aynı anda farklı kaynaklardan alınan iki okuma yerinde karşılaştırılabilir.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında bir okumanın kaynağı, ekibe bu değeri hangi ölçü aletinin veya cihazın verdiğini söyler.',
    home:
      'Ev çalışma alanında kaynak, okumayı hangi ölçü aletinin ya da hangi kişinin verdiğini gösterir.',
  },
  {
    id: 'connected-devices/device-connections',
    feature: 'connected-devices',
    section: 'device-connections',
    category: capabilityCategoryTr,
    icon: 'wifi',
    summary:
      'Bağlı bir cihaz, parti kaydına yazmadan okuma ekleyebilir. Cihaz, gönderdiği her okumanın kaynağı olarak görünür kalır.',
    items: [
      {
        title: 'Her cihaz için tek giriş',
        body:
          'Her cihazın kendi girişi vardır ve ondan gelen okumaları tutar. Giriş, cihazın gönderdiği okumaları her birinin eklendiği saatle listeler.',
      },
      {
        title: 'Okumalar cihazı kaynak olarak taşır',
        body:
          'Bir cihazdan gelen okuma, kaynağı o cihaz olarak saklanır. Parti yeniden açıldığında da kaynak o cihaz olarak kalır.',
      },
      {
        title: 'Elle giriş açık kalır',
        body:
          'Bağlı cihaz yokken bir okuma yine yazılabilir. İki kaynak aynı listede gösterilir ve bağlı cihazı olmayan bir parti de tek ve tam bir kayıt tutar. Parti kaydı bir cihaza bağlı değildir.',
      },
      {
        title: 'İlk bakılacak yer cihaz girişidir',
        body:
          'Beklenen bir okuma listede yoksa cihaz girişi, partinin o cihazdan ne aldığını gösterir. Cihaz girişi ile parti kaydı birbirine işaret eder; böylece okuma iki taraftan da bulunur.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında bir cihaz girişi, o cihazı kullanan partilere hizmet eder ve ekip aynı durumu görür.',
    home:
      'Ev çalışma alanında cihaz girişi isteğe bağlıdır. Parti kaydı yalnızca yazılan değerlerle de çalışır.',
  },
  {
    id: 'connected-devices/reading-import',
    feature: 'connected-devices',
    section: 'reading-import',
    category: capabilityCategoryTr,
    icon: 'arrow-left-right',
    summary:
      'GRISTORA dışında kaydedilen okumalar bir parti kaydına eklenebilir. Aktarılan değerler, saati ve kaynağıyla birlikte elle girilen ve cihazdan gelen okumaların yanında durur.',
    items: [
      {
        title: 'Aktarılan değerler saatini korur',
        body:
          'GRISTORA dışında alınan bir okuma, eklendiği saati değil alındığı saati korur. Daha önce alınmış bir okuma için sonradan eklenen değer, alındığı saatte gösterilir.',
      },
      {
        title: 'Aktarılan değerler kaynağını gösterir',
        body:
          'Aktarılan okuma, aktarılmış olarak işaretlenir; böylece kaynak elle girilen bir değerin yanında açıktır. Parti yeniden açıldığında aktarım işareti okumada kalır.',
      },
      {
        title: 'Tüm okumalar için tek liste',
        body:
          'Elle girilen, cihazdan gelen ve aktarılan okumalar zaman sırasıyla aynı listede gösterilir. Okumayı hangi kaynak verdiyse de tek liste günün sırasını korur. Liste, okumaları kaynağa göre ayırmaz.',
      },
      {
        title: 'Hiçbir değer ezilmez',
        body:
          'Aktarım okuma ekler. Parti kaydında zaten bulunan bir değerin yerine geçmez; var olan değer olduğu gibi kalır ve eklenen okuma onun yanında durur. İki değer de kayıtta kalır.',
      },
    ],
    business:
      'Bira fabrikası çalışma alanında aktarılan okumalar paylaşılan parti kaydına eklenir; ekip tek liste okur.',
    home:
      'Ev çalışma alanında aktarılan okumalar isteğe bağlıdır ve aynı parti listesini kullanır.',
  },
];

/** Look up one Turkish capability page by its id. */
export function getCapabilityByIdTr(
  id: string,
): CapabilityContent | undefined {
  return brewingAndFermentationCapabilitiesTr.find(
    (capability) => capability.id === id,
  );
}

/** List the Turkish capability pages that belong to one feature. */
export function getCapabilitiesForFeatureTr(
  feature: string,
): CapabilityContent[] {
  return brewingAndFermentationCapabilitiesTr.filter(
    (capability) => capability.feature === feature,
  );
}
