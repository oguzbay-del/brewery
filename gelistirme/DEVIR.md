# Devir notu: kalan iş (31 Aralık 2026, 11.35 İstanbul)

Yeni oturum önce bunu, sonra canlı GitHub'ı okur. Bu not bir anlık görünümdür; issue, PR, etiket ve claim yorumu bu nottan üstündür. Kurallar değişmez: `gelistirme/dongu/README.md` (birleştirme: bölüm 7).

## Kim neyi yapıyor

| Oturum | İş |
|---|---|
| Modül oturumu (ana-uygulama kanalı) | v2 sunucu, API ve web: #2263-#2272, #2275-#2282; PR #2313, #2317 |
| Issue oturumu (ana-uygulama kanalı) | #2303-#2307, #2309; PR #2315 |
| Claude Code "Kapsam v2 tamamlama" | #2260, gerçek API uçtan uca testleri; PR #2314 |
| Claude Code "84 işin paralel tamamlanması" | iPad ve iPhone v2 (#2283); PR #2316 |
| iOS arayüz oturumu | #1964 |

Kod dağıtımını (Kaptan, DeepSeek, alt modeller) ana-uygulama kanalı yapar. Başka oturumun aldığı işi başlatma; önce dalına ve PR'ına bak.

## Açık PR'lar

#2313 (v2 sunucu), #2314 (güvenlik ve web eksikleri), #2315 (web yazma ekranları), #2316 (iOS mamul stok, mal kabul), #2317 (web satın alma ekranları).

## Sahipsiz

- #2311: iPad ve iPhone inceleme bulguları. Şimdi yapılabilir.
- #2299, #2300, #2318: iPad ve iPhone v2 ekranları. Sunucuyu bekler.
- #2319: fıçı takibi, müşteri ziyareti, muhasebe aktarımı. Sunucuyu bekler.
- #804: görsel kalite kapısı. Ekranların bitmesini bekler.
- #2322: yeni hesap araçlarının ekranları. Şimdi yapılabilir.
- #2323: iPad ve iPhone kalite hedefi formu. PR #2315'i bekler.
- #2324: iOS ticaret kalemlerinde birim, malzeme ve tarif bağlantısı. Şimdi yapılabilir.
- #2325: mamul lot bloke kuralı (önce kural kararı).

## Eskimiş claim

#2282'nin claim yorumu `claude/project-thread-qicy0u` dalını gösteriyor; o iş bitti (#2301 birleşti). Modül oturumu alacaksa yeni claim yorumu yazar.

## Sahibi (Oğuz) bekleyen

#2262 cihaz kontrolleri, #2285 destek paneli kurulumu, #2287 altın test, görüşmeler, BJCP izni, #2308 anahtarlar, #2320 veri saklama süresi ve paylaşım ekranı.

## PR'larda bilerek dışarıda bırakılanlar

#2310 altındaki 31 Aralık yorumunda.

## Sıradaki adım

1. #2313-#2317'yi incele, CI yeşilse birleştir (her PR'ı kendi oturumu birleştirir).
2. Sunucu: satın alma talebi, satış siparişi, sevkiyat, fıçı (#2265, #2269-#2271), sonra #2276-#2278, #2280, #2281.
3. Modülün web ekranı, ardından iPad ve iPhone.
4. Kabul kanıtı: #2260, #804.

`gelistirme/ISLER.md` içindeki `todo` satırları güncel değildir (#2314 bir kısmını düzeltir).
