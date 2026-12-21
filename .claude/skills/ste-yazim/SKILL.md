---
name: ste-yazim
description: "ISLER.md, DURUM.md, alan CLAUDE.md dosyaları, alt ajan iş tarifi, TODO notu, issue, PR veya inceleme metni yazarken kullan: ASD-STE100 (Basitleştirilmiş Teknik İngilizce) kapsamı ve 12 kural."
---

# Yazım standardı: ASD-STE100

> Bu metin kök `CLAUDE.md`'den taşındı (20.12.2026). Kural değişmedi; değişiklik Claude'un incelemesiyle yapılır.

## Yazım standardı: ASD-STE100 (Oğuz, 14.11.2026)

İş listesi ve notlar Basitleştirilmiş Teknik İngilizce ile yazılır (ASD-STE100, Issue 9). Amaç: her oturum ve her alt ajan aynı metni tek anlamla okusun.

- **Kapsam (STE):** `gelistirme/ISLER.md` (tanım, bitti ölçütü, durum), `gelistirme/DURUM.md`, crate ve istemci `CLAUDE.md` dosyaları (`sunucu/`, `web/`, `ios/`), alt ajan iş tarifleri, koddaki `TODO` notları.
- **Kapsam dışı (Türkçe kalır):** kullanıcıyla konuşma ve ona bildirim, bu kök `CLAUDE.md`, plan, konsept, tasarım sistemi, `formuller/`, ADR'ler, `gelistirme/raporlar/`, commit mesajları. Ürün metni (TR/EN katalog) STE değildir.
- **Eski kayıt:** kapanmış aşamaların ve bitmiş işlerin Türkçe tanımları yeniden yazılmaz. Bir satır değişince o satır STE'ye çevrilir.
- **Durum etiketleri:** `todo` · `active` · `done (YYYY-MM-DD)` · `blocked (reason)`. Tarih ISO biçimindedir. Kim: `Claude` · `Oğuz`.
- **Teknik adlar değişmez:** kod adları, dosya yolları, tablo ve varlık adları (`RecipeVersion`), ürün ve servis adları, iş numaraları (T2.9, O6), komutlar. Türkçe belge başlığına başvuru Türkçe kalır: `plan › Veri modeli`.
- **Doğrulanmamış bilgi:** "doğrulanacak" yerine `to be verified` yazılır.

**Kurallar (Claude'un uyguladığı özet; tam sözlük ASD'nin lisanslı belgesindedir):**

1. Onaylı sözcüğü yalnız onaylı anlamıyla ve sözcük türüyle kullan. Bir sözcük bir anlam; bir anlam bir sözcük. Aynı şeye her yerde aynı adı ver.
2. Teknik ad ve teknik fiil serbesttir. Proje teknik fiilleri: build, compile, commit, push, merge, rebase, deploy, migrate, seed, sign, verify, encrypt, cache, parse, export, import, log. Yeni fiil gerekirse bu listeye eklenir.
3. Deyimsel fiil kullanma (`set up` değil `install`/`configure`, `find out` değil `find`).
4. Ad öbeği en çok üç sözcük. Uzunsa `of`, `for`, `in` ile aç (`session token hash cache` değil `the cache for session token hashes`).
5. `the`, `a`, `this` gibi belirleyicileri atma; telgraf dili yok. İstisna: tablo hücresindeki ad öbeği, başlık ve liste maddesi başlığı.
6. Fiil zamanı: geniş zaman, geçmiş zaman, gelecek zaman (`will`). Geçmiş ortaç yalnız sıfat olarak ya da tanım metninde edilgen yapıda.
7. Yönergede etken çatı ve emir kipi: `Run the tests.` Edilgen yalnız tanım metninde, yapanın önemi yoksa.
8. `-ing` fiil biçimi kullanma (teknik ad değilse). `while testing` değil `when you test`.
9. Yönerge cümlesi en çok 20, tanım cümlesi en çok 25 sözcük. Bir cümlede bir yönerge (aynı anda yapılan iki iş hariç).
10. Kısaltma biçimi yok (`do not`, `cannot`). Gerekçe ve koşul ayrı kısa cümlede: önce yönerge, sonra neden.
11. Paragraf bir konu, en çok altı cümle, konu cümlesi başta. Üç ve daha çok adım ya da koşul dikey listeyle yazılır.
12. Uyarı (engel, yasak) önce gelir ve açık yazılır: `Do not use a shared CARGO_TARGET_DIR.` Ardından tek cümle neden.

Örnek. Kötü: `Paralel işlerde api/src/lib.rs'e dokunmamaya dikkat edilmeli.` İyi: `Do not change api/src/lib.rs in parallel tasks. Two tasks that change it cause a merge conflict.`
