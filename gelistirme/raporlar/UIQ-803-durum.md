# #803 durum raporu (UIQ-07/11), 2026-12-06

Kaynak: origin/main `61d6122d`. Bu ortam Linux'tur; macOS, Swift derleme ve simulator yoktur.
Hicbir test calistirilmadi. Siniflandirma yalniz kod ve test okumasina dayanir.

## Siniflandirma

| # | Issue'daki hata | Sinif | Kanit |
|---|---|---|---|
| 1 | Settings ogesi yalniz `tabBars` icinde aranir (sidebar'da bulunmaz) | Fixed on main | `IPadAdaptiveUITests.swift:5-52` `settingsNavigationItem`: once `shell.tab.settings` kimligi (cells/buttons), sonra sidebar toggle, sonra etiket yedegi. Kimlik `ContentView.swift:32`. Commit ce9e71f2 (#1012) |
| 2 | Pencere disinda eleman | Fixed on main (test tarafi) | `IPadVisualUITests.swift:84-97` `isOversizedSystemContainer`: yalniz adsiz, etiketsiz, 3x pencere yuksekliginde `NavigationSplitView` kabini haric tutulur; diger elemanlar denetlenir. Commit ce9e71f2 |
| 3 | Kontrast hatalari (PR #777) | To be verified on macOS CI | `performAccessibilityAudit()` `IPadVisualUITests.swift:171,185` tam kategoriyle calisir. Kontrast sonucu yalniz simulator denetiminden okunur. Okumayla kanitli bir token hatasi bulunmadi |
| 4 | iPad Pro 13" `IPadVisualUITests.swift:112` audit zaman asimi (XCTest -56) | To be verified on macOS CI | Satir 112 artik baska kod. Audit cagrilari `.swift:155,171,185`. Zaman asimi simulator davranisidir; okumayla dogrulanamaz |
| 5 | Portrait adaptive launch zaman asimi | To be verified on macOS CI | `assertSelectionSurvivesRotation` (`IPadAdaptiveUITests.swift:81-142`) XXXL yazi boyutuyla baslar. Zaman asimi nedeni okumayla belirlenemez |
| 6 | Donuste secimin korunmasi | To be verified on macOS CI | Test var (`:107-141`); gecip gecmedigi bilinmiyor |

Sayim: still present (okumayla kanitli) 0, fixed on main 2, to be verified on macOS 4.

## Kod degisikligi

Yok. Kalan maddeler okumayla dogrulanamaz. Tahminle duzeltme "Varsayimi kanitla" kuralina aykiridir.
Audit ayirma onerisi (kategori basina ayri test, haric tutma yok) test yapisini degistirir; Class C onayi gerekir.

## CI gercegi

- `.github/workflows/ios.yml:74-93`: iPad adimi `continue-on-error: true` ve `|| echo ::warning::`. Yesil is, iPad testlerinin gectigini kanitlamaz.
- Sonuc paketi: kosu 47307282784, artifact `ipad-xcresult` (15831278862). Issue yorumlarina gore indirme 403 verdi; icerik hic incelenmedi.

## ISLER "done (2026-11-28)" desteklenir mi

Hayir, kanitla desteklenmez. UIQ-11 testleri vardir, ama gecis kaniti yoktur ve #803 11/13 inc portrait/landscape sonucu dogrulanmadigi icin acik. Secici duzeltmesi 2026-12-04'te girdi (ce9e71f2), 28.11'de degil. Oneri: sonuc paketi incelenene kadar #803 acik kalir; ISLER satirini sahip veya Claude ana oturum karar verir (bu rapor ISLER'i degistirmez).

## Sonraki adim

1. Yetkili erisimle `ipad-xcresult` paketini al; 4 kosu (11/13 inc, portrait/landscape) test ve audit sonucunu oku.
2. Zaman asimi surerse: audit kategorilerini ayri test yap (C onayi, haric tutma yok).
