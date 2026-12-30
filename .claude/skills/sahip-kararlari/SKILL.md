---
name: sahip-kararlari
description: "Sahibe (Oğuz) soru sorma, karar kaydı ve izin isteme kuralı. Bir ürün, kapsam, production, silme, veri veya güvenlik kararı gerektiğinde, sahibe soru sormadan önce ve gelistirme/SORU-KAYDI.md'ye yazmadan önce kullan."
---

# Sahip kararları ve soru kuralı

> Bu metin kök `CLAUDE.md`'den taşındı (20.12.2026). Kural değişmedi; değişiklik Claude'un incelemesiyle yapılır.

- **Güncellemeler için izin isteme:** plan, konsept ve tasarım sistemine yapılacak değişiklikleri doğrudan yap, sonra ne değiştiğini söyle. Kapsam veya ürün kararı gerektiren konuları ise sor.
- **Soru kuralı (Oğuz, 06.12.2026):** Kararları tek tek sor, bir seferde bir soru. Her soruda önerilen seçenek birinci ve "(Recommended)" etiketli olur. Sahip 20 saniyede yanıt vermezse birinci seçenek geçici kabul edilir: cevap bekleyen karar `gelistirme/SORU-KAYDI.md` dosyasına soru, seçenekler ve "otomatik kabul edilen" olarak yazılır, iş devam eder. Sahip kayıt dosyasını sonra inceler ve gerekirse düzeltir. Otomatik kabul yalnız geri alınabilir işte geçerlidir. Production yayını, sürüm, silme, veri ve güvenlik kararı, doğrudan `main` push'u (doküman fast-forward hariç) sahip yanıtı olmadan yapılmaz. PR birleştirme sorulmaz (`gelistirme/dongu/README.md` › 7, Oğuz, 30.12.2026). Zaman aşımını Claude ölçemez; soru aracında süre olmadığı için bu kural uygulanırken süre tutulmaz, sahip yanıt vermeden kalan karar kayıt dosyasında bekler.

İlgili kurallar: kök `CLAUDE.md` › Soru kuralı (özet), `ajan-isbirligi` skill'i › Paralel geliştirme ("Sahip kararı kaydı", "Kullanıcıya sorma", "Tek onaylayıcı").
