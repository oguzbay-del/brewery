---
name: devam-dongusu
description: "\"Devam\", \"Başla\", \"devam, 3 iş\" gibi komutlarda ve yeni bir oturumun başında kullan: açılış denetimi (#344 loop:pause), DURUM.md ve ISLER.md okuma sırası, iş seçimi, model, doğrulama, kayıt ve rapor adımları, OTURUM.md devri."
---

# "Devam" döngüsü ve oturum devri

> Bu metin kök `CLAUDE.md`'den taşındı (20.12.2026). Kural değişmedi; değişiklik Claude'un incelemesiyle yapılır.

## "Devam" dendiğinde

0. **Açılış (Oğuz, 29.11.2026):** önce #344 LOOP-CONTROL'de `loop:pause` etiketine bak; varsa dur. Yoksa beklemeden devam et; kullanıcıdan aynı talimatı veya bağlantıyı tekrar isteme. Güncel kurallar için `belgeler/GRISTORA-PROJE-TALIMATLARI.md` (PR #485 ile gelir; main'de yoksa PR dalından oku), `marketing-site/CHATGPT-SCOPE.md`, `gelistirme/dongu/README.md` ve `AGENTS.md` dosyalarına bak. GitHub canlı issue, PR ve CI kayıtları tek görev kaynağıdır.
1. `gelistirme/DURUM.md`'yi oku; `gelistirme/ISLER.md`'den yalnız içinde bulunulan aşamayı oku. Planın tamamını okuma.
2. Bağlı olduğu işler bitmiş, kimi `Claude`, durumu `todo` olan ilk işi al. Kullanıcı başka bir iş ya da sayı söylediyse ona göre yap (ör. "devam, 3 iş").
3. İşi ISLER.md'deki **Model** sütunundaki modelle yap: Opus işini ana oturumda; Sonnet, Haiku ve Fable işini Agent aracıyla alt ajana ver (`model` parametresiyle). Alt ajana okunacak dosyaları, bitti ölçütünü ve "testleri çalıştır, en fazla 20 satır rapor ver" talimatını yaz; iş tarifi STE ile yazılır (aşağıda › Yazım standardı). Birbirine bağlı olmayan işler paralel alt ajanlarla yürüyebilir.
4. Bitti ölçütünü kendin doğrula (testleri çalıştır, farkı incele). Geçmezse işi alt ajana geri gönder ya da düzelt.
5. ISLER.md'de durumu `done (YYYY-AA-GG)` yap; DURUM.md'de sıradaki işi, engelleri ve son kararları STE ile güncelle; commit mesajını iş numarasıyla başlat (`T0.2: ...`), commit at; kodu PR ile birleştir (`gelistirme/dongu/README.md` › 7).
   Commit ve push'u Claude onay istemeden yönetir; oturum dalına her işten sonra gönderir; `main`'e kod yalnız PR ile girer, doğrudan push yalnız doküman hızlı ileri (geçmiş yeniden yazılmaz) (Oğuz, 11.11.2026).
6. Kullanıcıya en fazla beş satırla bildir: ne bitti, test sonucu, sıradaki iş. Kullanıcıdan karar gerekirse sor ve dur.
7. Aşama kapısı kapanınca kullanıcıya yeni oturum açmasını öner.

## Yeni oturum ve iş parçacığı devri

Her yeni oturumun başında `OTURUM.md` dosyasını oku. Bu dosya iki iş parçacığının (pazarlama web sitesi ve ürün geliştirme) kısa devir kaydını ve ortak token politikasını içerir.

- Kullanıcı hangi iş parçacığına devam edeceğini belirtmediyse, isteği mevcut bağlama göre sınıflandır. Belirsizse tek bir net soru sor.
- **Ürün geliştirme** için `gelistirme/DURUM.md`'yi oku; `gelistirme/ISLER.md` içinden yalnız aktif aşama ve ilgili işleri aç. Mevcut `"Devam" dendiğinde` kuralları geçerlidir.
- **Pazarlama web sitesi** için `web-stratejisi/README.md`'yi ve yalnız görevle ilgili strateji dosyalarını oku. Ürün geliştirme kuyruğuna veya ürün koduna dokunma.
- Her anlamlı iş tamamlandığında ve oturum kapatılmadan önce `OTURUM.md`'yi güncelle. Tamamlanan işi, doğrulama sonucunu, engelleri ve tek bir sıradaki adımı kaydet. Ürün geliştirme durumunun asıl kaynağı yine `gelistirme/DURUM.md` ve `gelistirme/ISLER.md`'dir; bu dosyaları kopyalama.
