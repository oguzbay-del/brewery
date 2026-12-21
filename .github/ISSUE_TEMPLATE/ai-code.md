---
name: AI code task (DeepSeek agent)
about: A task for the DeepSeek agent (class A, B or approved C). Add the label ai-code to start it.
title: "[ai-code] "
labels: []
---

<!--
The owner writes the headings in Turkish. The agent reads "Hedef Dosyalar" and parses the backticked paths.
Write each path in backticks, one for each line.
Class A, B and C paths run at once (owner decision, 2026-12-06). Claude reviews and merges every class C pull request.
A dependency file needs a valid approval comment "/c-onay <hash> bagimlilik" by a user with write permission
(the hash binds the approval to this text; get it with: python3 -I .github/scripts/deepseek-gate.py body-hash <file>).
No approval opens .github, adr, gelistirme, CLAUDE.md, AGENTS.md, baselines or secrets.
-->

## Hedef

<!-- Bir veya iki cümle: ne değişecek ve neden. -->

## Hedef Dosyalar

<!-- Yalnız bu dosyalar değişir (aynı klasörde yeni dosya açılabilir). Örnek: -->
- `web/src/components/Ornek.tsx`

## Teknik Uygulama Talimatları

<!-- Adım adım, net. Hangi bileşen, hangi davranış, hangi mevcut dosyayı örnek al. -->
<!-- İsteğe bağlı plan (belgeler/sablonlar/plan.md): iş sırası, riskler ve kanıt testi. Eksik olması işin alınmasını durdurmaz. -->

## Kabul Kriterleri

- [ ] <!-- Ölçülebilir kriter 1 -->
- [ ] <!-- Ölçülebilir kriter 2 -->

## Sınıf

- [ ] A veya B (onay gerekmez)
- [ ] C: onaylı teknik tasarım: <!-- ADR, issue veya plan bölümü bağlantısı -->

## Ekran bağlantısı

<!-- Ürün ekranı işi için. Kaynak: belgeler/URUN-EKRAN-MATRISI.md. Ekran işi değilse "ekran işi değil" yaz. Bir panelde birden çok plan satırı varsa tüm anahtarları yaz. -->
- Ekran anahtarı: <!-- E01–E64 -->
- Konsept paneli: <!-- pane-* -->
- Platform ve mod: <!-- web, iPad, iPhone / Ev, İşletme -->
- API bağımlılığı: <!-- uç veya modül -->

## Proje kuralları (işaretle)

- [ ] `web/` veya `ios/` içine hesap kodu veya formül girmez (hesap yalnız sunucuda).
- [ ] Yeni bağımlılık yok (`package.json`, `Cargo.toml`, kilit dosyaları değişmez; `/c-onay <hash> bagimlilik` yoksa).
- [ ] Web dosyaları için `npx prettier --write` ve `npm run lint` çalışır (iş akışı yapar).
- [ ] Hiçbir onay `.github/`, `adr/`, `gelistirme/`, `CLAUDE.md`, `AGENTS.md`, snapshot ve baseline dosyalarını açmaz.
