// Bu dosya sozlesme/yardim/uret.py ile yardim.json'dan üretilir; elle düzenlenmez.
// swiftlint:disable all
// swiftformat:disable all

enum HelpArticlesData {
    static let tr: [HelpArticle] = [
        HelpArticle(
            id: "brew-day-offline",
            title: "Demleme günü internetsiz",
            body: [
                "iPhone veya iPad'de demleme günü ekranını bağlantı varken bir kez aç. Uygulama adımların ve demleme paketinin bir kopyasını cihazda tutar.",
                "Bağlantı kesilirse ekran bu kopyayı gösterir. Adımları başlatıp bitirebilir, ölçüm girebilirsin. Bu kayıtlar cihazda bağlantıyı bekler.",
                "Bağlantı gelince demleme günü ekranını yeniden aç veya bekleyen kayıt notundaki \"Tekrar dene\" düğmesine dokun. Partiyi fermantasyona almak için bağlantı gerekir. Diğer ekranlar ve web uygulaması internetsiz çalışmaz.",
            ],
            keywords: ["çevrimdışı", "bağlantı", "offline", "demleme paketi", "adım", "ölçüm"]
        ),
        HelpArticle(
            id: "ibu-calculation",
            title: "IBU nasıl hesaplanıyor",
            body: [
                "IBU, biranın hesaplanan acılığıdır. Hesabı sunucu yapar. Varsayılan formül Tinseth'tir.",
                "Sonuç; şerbetçiotunun miktarına, alfa asidine ve kaynatma süresine, ayrıca şıranın yoğunluğuna ve hacmine bağlıdır. Alfa asidi paketin üzerindeki değere göre düzelt.",
                "Bir tarif sürümünün hesap girdilerini ve sonucunu görmek için tarifte \"Nasıl hesaplandı\" ekranını aç.",
            ],
            keywords: ["acılık", "tinseth", "şerbetçiotu", "alfa asit", "formül"]
        ),
        HelpArticle(
            id: "equipment-calibration",
            title: "Ekipman verimini kalibre etme",
            body: [
                "GRISTORA, aynı ekipmanla tamamladığın son üç partiyi ekipman profiliyle karşılaştırır ve bir verim önerir. Partilerde başlangıç yoğunluğu (OG) ve hacim ölçümü olmalıdır.",
                "Web'de ve iPad'de Kalibrasyon ekranını, iPhone'da parti özetini aç. Öneri yoksa ekran nedenini yazar.",
                "Öneri kendiliğinden uygulanmaz. Uygulamadan önce geçerli değerle önerilen değeri karşılaştır.",
            ],
            keywords: ["kalibrasyon", "verim", "efficiency", "OG", "ekipman profili"]
        ),
        HelpArticle(
            id: "add-device",
            title: "iSpindel ve diğer cihazları ekleme",
            body: [
                "Web'de Ayarlar › Cihazlar'ı aç, cihazın adını yaz ve türünü seç: iSpindel, RAPT, Tilt veya Diğer.",
                "Ekledikten sonra cihaz anahtarı bir kez gösterilir. Anahtarı kopyala ve gizli tut; tekrar gösterilemez.",
                "Anahtarı kaybedersen \"Anahtarı yenile\"yi seç. Eski anahtar hemen geçersiz olur; yeni anahtarı cihaza gir.",
            ],
            keywords: ["ispindel", "rapt", "tilt", "hidrometre", "sensör", "anahtar"]
        ),
        HelpArticle(
            id: "import-recipes",
            title: "Tarifleri başka programdan içe aktarma",
            body: [
                "BeerXML, BeerJSON, BeerSmith (.bsmx) ve Brewfather (JSON) dosyalarını web'de veya iPad'de içe aktarabilirsin. Tarif bölümündeki içe aktarma ekranını aç ve dosyayı seç.",
                "Önizlemede tarifleri ve kütüphanede eşleşmeyen malzemeleri denetle, sonra içe aktarmayı uygula.",
                "Tarifler taslak olarak eklenir. Dosyadaki değerlerle GRISTORA'nın hesapladığı değerler farklı olabilir; partiyi başlatmadan önce tarifi denetle.",
            ],
            keywords: ["beerxml", "beerjson", "beersmith", "bsmx", "brewfather", "dosya", "aktar"]
        ),
        HelpArticle(
            id: "export-data",
            title: "Verilerini dışa aktarma",
            body: [
                "Dışa aktarma web uygulamasındadır. Tarif sayfasında tarifi BeerXML veya BeerJSON olarak, Partiler sayfasında bir partinin ölçümlerini CSV olarak indirebilirsin.",
                "Bütün verini tek bir ZIP dosyasında almak için içe aktarma sayfasındaki \"Verilerimi dışa aktar\" bölümünü kullan. Tam dışa aktarma günde bir kez yapılabilir ve kimliğini yeniden doğrulaman istenebilir.",
                "Dosya hazır olunca indirme bağlantısı görünür. Bağlantı bir süre sonra geçersiz olur.",
            ],
            keywords: ["yedek", "indir", "csv", "zip", "beerxml", "beerjson", "export"]
        ),
        HelpArticle(
            id: "recently-deleted",
            title: "Silinen kaydı geri getirme",
            body: [
                "Silinen tarif, parti, malzeme ve ekipman kayıtlarını 30 gün içinde geri yükleyebilirsin.",
                "Web'de Ayarlar › Veri'yi veya iPad'de Veri ekranını aç, kaydı bul ve geri yükle.",
                "30 gün dolunca kayıt kalıcı olarak silinir. Liste yalnız geri yükleme iznin olan kayıt türlerini gösterir.",
            ],
            keywords: ["son silinenler", "geri yükle", "çöp", "kayboldu", "tarifim yok"]
        ),
        HelpArticle(
            id: "support-requests",
            title: "Destek talebi açma ve izleme",
            body: [
                "Yardım ve destek ekranında yeni talep aç, konuyu seç ve sorunu yaz. Mesaja şifre veya kart numarası yazma.",
                "Talebin durumu Açık, Yanıtlandı, Çözüldü veya Kapandı olur. Yanıtları talebin içinde okuyup cevaplayabilirsin.",
                "Yanıtlanmış veya çözülmüş talebe mesaj yazarsan talep yeniden açılır. Kapanan talep yeni mesaj almaz; yeni talep aç.",
            ],
            keywords: ["destek", "sorun", "mesaj", "yanıt", "durum"]
        ),
        HelpArticle(
            id: "support-access",
            title: "Destek ekibine süreli erişim verme",
            body: [
                "Destek ekibi çalışma alanının içeriğini yalnız sen izin verince görür. İzin en çok 72 saat sürer ve kendiliğinden kapanır.",
                "İzni yeni talep açarken veya açık bir talebin içinden ver. iPhone ve iPad'de Destek erişimi ekranında 24, 48 veya 72 saat seçebilirsin. Kimliğini yeniden doğrulaman istenebilir.",
                "İzni istediğin zaman geri alabilirsin; erişim hemen kapanır. iPhone ve iPad'deki Destek erişimi ekranı izinleri ve destek ekibinin yaptığı işlemleri listeler. Bu ekran için destek yetkisi gerekir.",
            ],
            keywords: ["izin", "72 saat", "gizlilik", "geri al", "güvenlik"]
        ),
        HelpArticle(
            id: "delete-account",
            title: "Hesabı silme",
            body: [
                "Web'de Ayarlar › Hesabı sil'i, iPhone veya iPad'de Hesap ekranını aç ve silmeyi başlat. Bütün cihazlarda oturumun hemen kapanır.",
                "Silme bir bekleme süresiyle başlar. Ekran, kalıcı silmenin en erken tarihini gösterir. Vazgeçersen bu tarihten önce giriş yap ve silmeyi iptal et.",
                "Bir çalışma alanının tek yöneticisiysen önce yönetici rolünü başka bir üyeye ver. Silmeden önce verilerini dışa aktarabilirsin.",
            ],
            keywords: ["hesap", "kapat", "sil", "iptal", "yönetici"]
        ),
    ]

    static let en: [HelpArticle] = [
        HelpArticle(
            id: "brew-day-offline",
            title: "Brew day without internet",
            body: [
                "On the iPhone or iPad, open the brew-day screen one time while you have a connection. The app keeps a copy of the steps and the brew-day package on the device.",
                "If the connection stops, the screen shows this copy. You can start and finish steps and add readings. These records wait on the device for the connection.",
                "When the connection is back, open the brew-day screen again or tap \"Retry\" on the note about waiting records. You need a connection to move the batch to fermentation. The other screens and the web app do not work without internet.",
            ],
            keywords: ["offline", "connection", "brew-day package", "step", "reading"]
        ),
        HelpArticle(
            id: "ibu-calculation",
            title: "How IBU is calculated",
            body: [
                "IBU is the calculated bitterness of the beer. The server does the calculation. The default formula is Tinseth.",
                "The result depends on the amount, the alpha acid and the boil time of the hops, and on the gravity and the volume of the wort. Correct the alpha acid to the value on the package.",
                "To see the calculation inputs and the result of a recipe version, open \"How it was calculated\" in the recipe.",
            ],
            keywords: ["bitterness", "tinseth", "hops", "alpha acid", "formula"]
        ),
        HelpArticle(
            id: "equipment-calibration",
            title: "Calibrate the equipment efficiency",
            body: [
                "GRISTORA compares the last three batches that you completed with the same equipment to the equipment profile and suggests an efficiency. The batches must have an original gravity (OG) and a volume reading.",
                "Open the Calibration screen on the web or the iPad, or the batch summary on the iPhone. If there is no suggestion, the screen tells you why.",
                "The suggestion is not applied by itself. Compare the current value with the suggested value before you apply it.",
            ],
            keywords: ["calibration", "yield", "OG", "equipment profile"]
        ),
        HelpArticle(
            id: "add-device",
            title: "Add an iSpindel or another device",
            body: [
                "On the web, open Settings › Devices, enter the name of the device and select its kind: iSpindel, RAPT, Tilt or Other.",
                "After you add the device, its key is shown one time. Copy the key and keep it secret; it cannot be shown again.",
                "If you lose the key, select \"Rotate key\". The old key stops working immediately; enter the new key in the device.",
            ],
            keywords: ["ispindel", "rapt", "tilt", "hydrometer", "sensor", "key"]
        ),
        HelpArticle(
            id: "import-recipes",
            title: "Import recipes from another program",
            body: [
                "You can import BeerXML, BeerJSON, BeerSmith (.bsmx) and Brewfather (JSON) files on the web or the iPad. Open the import screen in the recipe section and select the file.",
                "In the preview, check the recipes and the ingredients that do not match the library. Then apply the import.",
                "The recipes are added as drafts. The values in the file and the values that GRISTORA calculates can be different; check the recipe before you start a batch.",
            ],
            keywords: ["beerxml", "beerjson", "beersmith", "bsmx", "brewfather", "file"]
        ),
        HelpArticle(
            id: "export-data",
            title: "Export your data",
            body: [
                "The export is in the web app. You can download a recipe as BeerXML or BeerJSON on the recipe page, and the readings of a batch as CSV on the Batches page.",
                "To get all your data in one ZIP file, use \"Export my data\" on the import page. You can do the full export once a day, and you may have to verify your identity again.",
                "The download link shows when the file is ready. The link stops working after some time.",
            ],
            keywords: ["backup", "download", "csv", "zip", "beerxml", "beerjson"]
        ),
        HelpArticle(
            id: "recently-deleted",
            title: "Restore a deleted record",
            body: [
                "You can restore deleted recipes, batches, ingredients and equipment for 30 days.",
                "Open Settings › Data on the web or the Data screen on the iPad, find the record and restore it.",
                "After 30 days the record is deleted permanently. The list shows only the kinds of record that you may restore.",
            ],
            keywords: ["recently deleted", "undelete", "trash", "missing", "lost recipe"]
        ),
        HelpArticle(
            id: "support-requests",
            title: "Open and follow a support request",
            body: [
                "On the Help and support screen, open a new request, select the topic and describe the problem. Do not write a password or a card number in the message.",
                "The status of the request is Open, Answered, Resolved or Closed. Read the replies and answer them in the request.",
                "If you write a message in an answered or resolved request, the request opens again. A closed request takes no new message; open a new request.",
            ],
            keywords: ["support", "problem", "message", "reply", "status"]
        ),
        HelpArticle(
            id: "support-access",
            title: "Give the support team time-limited access",
            body: [
                "The support team sees the content of your workspace only when you give access. A grant lasts at most 72 hours and closes by itself.",
                "Give access when you open a new request or from inside a request. On the iPhone and iPad you can select 24, 48 or 72 hours on the Support access screen. You may have to verify your identity again.",
                "You can revoke the grant at any time; the access stops immediately. The Support access screen on the iPhone and iPad lists the grants and the operations of the support team. You need the support permission for this screen.",
            ],
            keywords: ["grant", "permission", "72 hours", "privacy", "revoke", "security"]
        ),
        HelpArticle(
            id: "delete-account",
            title: "Delete your account",
            body: [
                "Open Settings › Delete account on the web, or the Account screen on the iPhone or iPad, and start the deletion. You are signed out on all devices immediately.",
                "The deletion starts with a waiting period. The screen shows the earliest date of the permanent deletion. If you change your mind, sign in before that date and cancel the deletion.",
                "If you are the only administrator of a workspace, give the administrator role to another member first. You can export your data before you delete the account.",
            ],
            keywords: ["account", "close", "remove", "cancel", "administrator"]
        ),
    ]
}
