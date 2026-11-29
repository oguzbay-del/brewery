---
name: AI code task (DeepSeek agent)
about: A small class A or B task for the DeepSeek agent. Add the label ai-code to start it.
title: "[ai-code] "
labels: []
---

<!--
The owner writes the headings in Turkish. The agent reads "Hedef Dosyalar" and parses the backticked paths.
Write each path in backticks, one for each line. Do not name a class C path.
-->

## Hedef

<!-- Bir veya iki cümle: ne değişecek ve neden. -->

## Hedef Dosyalar

<!-- Yalnız bu dosyalar değişir (aynı klasörde yeni dosya açılabilir). Örnek: -->
- `web/src/components/Ornek.tsx`

## Teknik Uygulama Talimatları

<!-- Adım adım, net. Hangi bileşen, hangi davranış, hangi mevcut dosyayı örnek al. -->

## Kabul Kriterleri

- [ ] <!-- Ölçülebilir kriter 1 -->
- [ ] <!-- Ölçülebilir kriter 2 -->

## Proje kuralları (işaretle)

- [ ] `web/` veya `ios/` içine hesap kodu veya formül girmez (hesap yalnız sunucuda).
- [ ] Yeni bağımlılık yok (`package.json`, `Cargo.toml`, kilit dosyaları değişmez).
- [ ] Web dosyaları için `npx prettier --write` ve `npm run lint` çalışır (iş akışı yapar).
- [ ] C sınıfı yollar değişmez (db, engine, proto, auth, step-up, `internal.rs`, `altyapi/k8s`, `altyapi/terraform`, `.github/workflows`, `adr/`, `ISLER.md`, `DURUM.md`, `CLAUDE.md`, snapshot dosyaları, `tokens.json` ve üreteçleri).
