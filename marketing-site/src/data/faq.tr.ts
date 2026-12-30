/**
 * Turkish question and answer copy for the Turkish FAQ page (WP-24).
 *
 * The group ids and the group order are the same as in `./faq.ts`, so the two languages keep
 * the same structure. No new claim is added. The text is the text that was on the page.
 *
 * The schema builder lives in `./faq.ts`, and this page passes `faqGroupsTr` to it, so the
 * Turkish page never emits the English questions and answers.
 */

import { faqStructuredData, type FaqGroup, type FaqSchemaOptions } from "./faq";

export type { FaqGroup, FaqSchemaOptions };
export { faqStructuredData };

/** The Turkish FAQ groups, in the same order as the English list. */
export const faqGroupsTr: readonly FaqGroup[] = [
  {
    id: "getting-started",
    title: "Başlangıç",
    items: [
      {
        question: "GRISTORA hangi aşamada?",
        answer: "GRISTORA geliştirme aşamasındadır. Bu sitede planlanan özellikleri keşfedebilir ve bira üretimi iş akışlarının örneklerini görebilirsiniz.",
      },
      {
        question: "Bira üreticisi ve ev biracılığı planları nasıl farklıdır?",
        answer: "Profesyonel bira üreticileri birincil ticari kitledir. Planlanan çalışma alanları üretim çizelgelerini, kalite kontrollerini ve parti kayıtlarını bir araya getirir. Ev biracıları, tek bir biracının reçeteler oluşturabildiği, bir demleme gününü kaydedebildiği ve sonuçları gözden geçirebildiği ayrı bir ikincil kitledir.",
      },
      {
        question: "Plan önizlemesinde ne yapabilirim?",
        answer: "Bira yapım şeklinizi, kullanıcı sayısını ve bir faturalama süresini seçerek plan özetinizi görebilirsiniz. Bu seçimler bir hesap oluşturmaz, bir deneme başlatmaz veya bir ödeme almaz.",
      },
    ],
  },
  {
    id: "product-scope",
    title: "Ürün kapsamı",
    items: [
      {
        question: "GRISTORA bir bira üreticisi ERP'sinin yerini alır mı?",
        answer: "Hayır. GRISTORA, bira üretimiyle ilgili reçete, parti ve üretim bilgisine odaklanır. Genel amaçlı bir ERP değildir.",
      },
      {
        question: "Satış, sipariş, dağıtım veya fıçı takibini yönetir mi?",
        answer: "Hayır. Satış, müşteri siparişleri, dağıtım ve sevkiyat, müşterideki fıçının takibi ve fıçı depozitosu, CRM ve muhasebe belirtilen ürün kapsamının dışındadır.",
      },
    ],
  },
  {
    id: "technical-questions",
    title: "Teknik sorular",
    items: [
      {
        question: "GRISTORA API, webhook ve cihaz entegrasyonları sunar mı?",
        answer: "Bu yetenekler ürün yol haritasındadır; şu anda kullanılabilir entegrasyonlar değildir. İşletme modu için açık bir API ve üretim verisi webhook'ları planlanmıştır. Ev biracıları için yol haritası, Tilt, iSpindel ve RAPT cihazlarından salt okunur fermantasyon verisi ile uyumlu köprüler aracılığıyla webhook girişini içerir. Şu anda açık bir API, webhook veya cihaz entegrasyonu mevcut değildir.",
      },
      {
        question: "Yöntemler ve birimler hakkında nerede okuyabilirim?",
        answer: "Teknik İlkeler sayfası, yöntemler, birimler, ölçümler ve doğrulama yaklaşımını açıklar.",
      },
    ],
  },
  {
    id: "your-ai-agent",
    title: "Kendi yapay zekâ ajanınız",
    items: [
      {
        question: "GRISTORA'nın kendi yapay zekâsı var mı?",
        answer: "Hayır. İkinci sürümde MCP destekleyen kendi asistanınızı bağlayabilecek ve sağlayıcınıza kendiniz ödeme yapacaksınız.",
      },
      {
        question: "Ajan reçetememi bozar mı?",
        answer: "Yayımlanmış bir reçeteyi değiştiremez veya bir şeyi silemez. Yazma izni verirseniz, taslak ekleyip düzenleyebilir, ölçüm ekleyebilir ve alışveriş listesi satırları ekleyip düzenleyebilir.",
      },
      {
        question: "Verilerim nereye gidiyor?",
        answer: "Ajanın okuduğu kayıtlar kendi yapay zekâ sağlayıcınıza gider ve sağlayıcının koşulları orada geçerli olur. Bağlantıyı istediğiniz zaman kaldırabilirsiniz. Kaldırmak, zaten okunmuş verileri geri almaz.",
      },
    ],
  },
  {
    id: "commercial-information",
    title: "Ticari bilgi",
    items: [
      {
        question: "GRISTORA ne kadar tutuyor? Ücretsiz plan veya deneme var mı?",
        answer: "Fiyatlandırma sayfası, tek kullanıcılı Ev planı ve yirmiye kadar beşerli gruplar halinde İşletme koltuklarıyla ayrı Ev Biracısı ve Profesyonel Bira Üreticisi plan yapılarını açıklar. Önerilen deneme koşulları Ev için üç ay, Bira Üreticisi için bir aydır; ancak bu önizlemede hiçbir deneme aktif değildir. Önerilen faturalama indirimleri yalnızca karşılaştırma için gösterilir; nihai ticari koşullar ve parasal fiyatlar onaylanmamıştır. Bir hesap oluşturmadan veya ödeme yapmadan bir plan yapılandırabilirsiniz.",
      },
    ],
  },
];
