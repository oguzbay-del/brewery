# Soru kaydı

Kural: `CLAUDE.md` › "Soru kuralı" (Oğuz, 06.12.2026). Kararlar tek tek sorulur; cevap gelmezse birinci seçenek geçici kabul edilir ve burada "otomatik kabul edilen" olarak işaretlenir. Sahip bu dosyayı inceler ve gerekirse düzeltir.

Durum etiketleri: `açık` (cevap yok) · `cevap` (sahip yanıtladı) · `otomatik kabul` (birinci seçenek geçici kabul edildi).

## Açık kararlar

### K1. Rota haritası (64 ekran)
- Soru: `rota-haritasi-onerisi.md` onaylansın mı?
- Seçenekler: (1) Onayla, routes.tsx bağlansın (önerilen) · (2) Bekle, ekranlar kodda kalsın
- Durum: açık
- Otomatik kabul edilen: yok. Route eklemek gezinme kararıdır; bu nedenle otomatik kabul edilmez.

### K2. Çift uygulamalar (E52, E54, E55, E57)
- Soru: `screens/eXX` mı, `web-06` mi kalsın?
- Seçenekler: (1) `web-06` kalsın, `screens/eXX` silinsin (önerilen, çünkü web-06 kontratla bağlı) · (2) `screens/eXX` kalsın · (3) Her ikisi de bırakılsın, route yalnız biri bağlansın
- Durum: açık
- Otomatik kabul edilen: yok (kod silme).

### K3. E40 ve E41 ortak panel
- Soru: `pane-us` için ayrı yol mu (`/settings/users`, `/settings/invite`), tek ekran mı?
- Seçenekler: (1) Ayrı yollar (önerilen) · (2) Tek ekran
- Durum: açık
- Otomatik kabul edilen: yok (gezinme kararı).

### K4. E10 (ilk açılış) ve E60 (gezinme kalıpları) kapsamı
- Soru: Bu aşamada ertelensin mi?
- Seçenekler: (1) Ertele (önerilen; kaynak yok) · (2) Şimdi kapsam yazılsın
- Durum: açık
- Otomatik kabul edilen: yok (ürün kapsamı).

### K5. #991 E50 izlenebilirlik
- Soru: Geriye iz sürme (tedarikçi, alım) kapsamda mı, yoksa yalnız ileriye geri çağırma mı? Yetki `recipe.view` + `field.view` doğru mu?
- Seçenekler: (1) Yalnız ileri, mevcut yetkiler (önerilen) · (2) Geriye de dahil
- Durum: açık
- Otomatik kabul edilen: yok (yetki/veri kapsamı).

### K6. #992 E51 hesaplama açıklaması
- Soru: Açıklama Rust motorundan mı gelsin, yeni gRPC alanı gerekir mi? Yayınlanmış sürümle mi saklanır, yoksa her seferinde mi hesaplanır? Parti düzeyi kapsamda mı?
- Seçenekler: (1) Motordan, mevcut gRPC alanlarıyla, her seferinde hesapla (önerilen; yeni proto yok) · (2) Yayın anında sakla · (3) Yeni proto alanı ekle
- Durum: açık
- Otomatik kabul edilen: yok (proto/sözleşme, C sınıfı).

### K7. #993 E45 günlük tank turu
- Soru: Hangi uyarılar dahil (bayat ölçüm, sıcaklık aralığı, geciken görev)? "Son ölçüm" kuralı sabit mi? Tur tesis, çalışma alanı ya da ikisi mi?
- Seçenekler: (1) Üç uyarı da, tesis başına (önerilen) · (2) Yalnız bayat ölçüm · (3) Çalışma alanı başına
- Durum: açık
- Otomatik kabul edilen: yok (sözleşme kapsamı).

### K8. #994 E56 pano düzeni
- Soru: Görünüm kaydı migration gerektirir mi? Kart türleri kapalı listesi hangileri? Çalışma alanı paylaşımlı görünüme izin var mı, hangi yetkiyle? Ana sayfa modunda düzen düzenlenebilir mi?
- Seçenekler: (1) Migration evet; kapalı liste E19 kartları; paylaşım yalnız yönetici; Ev modunda düzenleme yok (önerilen) · (2) Migration yok, yalnız kullanıcı başına
- Durum: açık
- Otomatik kabul edilen: yok (şema kararı).

### K9. #1048 ShoppingList yerleşimi ve 412 davranışı
- Soru: Bileşen Home rotasına (E07 `pane-inv`) bağlansın mı, yoksa #849 mi? 412'de satır yeniden çekilsin mi, yoksa eski durum ve hata mı kalsın?
- Seçenekler: (1) #849 ile birlikte bağla; 412'de eski durumu koru ve hata göster (önerilen) · (2) Şimdi Home'a bağla · (3) 412'de yeniden çek
- Durum: açık
- Otomatik kabul edilen: yok (route ve sürüm davranışı).

### K10. #1068 PR (`claude/pullback-1033-1048`)
- Soru: #1048 commit'i kod içeriyor, ajan raporu "kod değişikliği yok" dedi. Commit'i kabul edip merge mi, yoksa önce inceleme mi?
- Seçenekler: (1) İncele, sonra karar (önerilen) · (2) Olduğu gibi merge
- Durum: açık
- Otomatik kabul edilen: yok (merge).

### K11. #941 (`claude/loop-records-2026-12-03`)
- Soru: Yeniden yazılsın mı, kapatılsın mı?
- Seçenekler: (1) Kapat (önerilen; DURUM.md ile çakışıyor ve içeriği eski) · (2) Yeniden yaz
- Durum: açık
- Otomatik kabul edilen: yok (kapatma).

### K12. #1053 (Codex, kontrollü dispatch)
- Soru: Owner onayı #1052 gövdesinde doğrulanamadı; 6.1 ve 6.3 çelişiyor. Kapatılsın mı, düzeltilsin mi?
- Seçenekler: (1) Düzeltme listesi ile geri ver (önerilen) · (2) Kapat
- Durum: açık
- Otomatik kabul edilen: yok (C sınıfı).

### K13. #1035 P0-3
- Soru: Sahip kararı net değil. Ne yapılsın?
- Seçenekler: (1) Sahibin kararı beklensin (önerilen) · (2) Claude varsayımla devam
- Durum: açık
- Otomatik kabul edilen: yok.

### K14. Sentry veri bölgesi
- Soru: Hangi bölge?
- Seçenekler: (1) AB (önerilen; KVKK/GDPR uyumu için) · (2) ABD
- Durum: açık
- Otomatik kabul edilen: yok (veri kararı).

### K15. GCP servis hesabı anahtarı (`GCP_SA_KEY_JSON`)
- Soru: Anahtar döndürülsün mü?
- Seçenekler: (1) Evet, şimdi döndür (önerilen) · (2) Sonra
- Durum: açık
- Otomatik kabul edilen: yok (güvenlik, sahip eylemi).

## Kapanan kararlar

- E2E `E2E_BASE_URL` (06.12): cevap, `E2E_REQUIRED=1` ile hata; commit `ae8e34a4` (`claude/pullback-891-893`).
- #1033/#1048 PR (06.12): cevap, taslak PR açılsın; #1068.
- Postgres (06.12): cevap, durdur ve sil; yapıldı.
- #851/#856 rota bağlama (06.12): cevap, bana ver; ama K1 onayına bağlandı.
- #1062 merge (06.12): CI yeşil; `1bfa16f3`.
- #1065 merge (06.12): CI yeşil; `1d16940a`.
