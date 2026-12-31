# GRISTORA — Current handoff (updated 16 December 2026)

## Fixed decisions and scope

- **Claude + GPT agent system cancelled (22 Nov 2026, owner decision):** the OpenAI API has no free usage, so the owner cancelled the agent bridge, runners, agent reviews and agent auto-merge. PRs #186/#188/#190 are reverted; the tree equals `main` at 2a59d0b. Kept: PR #189 (homepage nav WCAG AA contrast fix). `marketing-site/CHATGPT-SCOPE.md` rule 5 is back to "Do not use auto-merge". Owner cleanup (Cloudflare Worker `gristora-agent-bridge`, GitHub secrets and variables, provider keys) is listed in issue #187. Do not restore the agent system without a new owner decision.
- **Photo set complete (20 Nov 2026, Claude):** all 27 dedicated photos are live; `featureFallback` is empty. The owner uploaded 12 portrait photos (896×1200); 9 are used (#16 regenerated, #18, #21–#27), cropped to 3:2 with `FOCUS_Y` in `scripts/optimize-photos.py`. Alternates and the rejected #16 v1 are in `fotograflar-ham/yedek/`. Known limit: the portrait photos are low resolution and look soft on wide screens; replace them with landscape exports of at least 1408 px when possible. Checks: validate:site 4384/4384, Playwright 117/117, every page has its own photo.
- **Owner decision (Oğuz, 16 Nov 2026):** the public site shows no product-maturity disclaimers; product–site consistency is verified by the owner (doc 41 updated). Disclaimers removed from `marketing-site/` pages, features data, SVG diagrams, social card and validator/test assertions. Results: `astro check` 0 errors, build complete, `validate:site` 2292 checks passed, Playwright 116 passed. Next step: owner review of the live copy.
- Public brand: **GRISTORA**. Descriptor: **Brewing Intelligence**.
- The owner selected the **first logo design shown by the assistant** before the message beginning “Paralel çalışmayı sürdürdüm. Bu turda marka dokümantasyonundan çıkıp ilk logo tasarımını…”. This is the only direction to refine; do not substitute later exploration variants or ask the owner to repeat the decision.
- Reference: https://chatgpt.com/s/m_6af9ac3f07e48191aa8504a2e22a77a9. The connector and web fetcher cannot retrieve the rendered image. Do not invent its geometry or claim a reconstruction is faithful. Exact tracing is pending access to that source, not pending owner preference.
- Public website only. Do not rename or modify the product application, APIs, Rust engine, iOS app, data model, internal identifiers, product roadmap or product-development queue.
- **ChatGPT assignment (owner decision, 22 Nov 2026; replaces the rule of 15 Nov):** ChatGPT does the marketing website independently and merges its own marketing pull requests when CI is green. It does product work only on issues with the label `assigned-chatgpt`; it opens a pull request and Claude reviews, tests and merges it. ChatGPT does not change `gelistirme/ISLER.md`, `gelistirme/DURUM.md`, ADRs or `CLAUDE.md` files. The shared board is the GitHub labels (`assigned-*`, `status:*`, `area:*`). Rules: `marketing-site/CHATGPT-SCOPE.md`. First ChatGPT product issues: #193 (G2), #194 (T2.36 draft), #195 (T2.33 scenarios), #196 (P2). Claude: #197 (T2.32), #198 (T2.31).
- Primary commercial audience: Professional Breweries. Homebrewers is a distinct secondary path. English-first, US/UK initial markets, self-service discovery.
- The product and public site are in development. No unsupported customer, metric, pricing, trial, signup, integration, production availability, certification, compliance or predictive-AI claims.

Eski kayıtlar: `OTURUM-arsiv.md`

## Canonical GRISTORA documents

- 33 — `web-stratejisi/33-gristora-brand-platform.md`
- 34 — `web-stratejisi/34-gristora-brand-architecture.md`
- 35 — `web-stratejisi/35-gristora-visual-identity-logo-brief.md`
- 36 — `web-stratejisi/36-gristora-public-site-rebrand-plan.md`
- 37 — `web-stratejisi/37-gristora-logo-production-and-qa.md`
- 38 — `web-stratejisi/38-gristora-public-site-brand-implementation-map.md`
- 39 — `web-stratejisi/39-gristora-trademark-domain-preliminary-evidence-log.md`
- 40 — `web-stratejisi/40-gristora-preliminary-goods-services-specification.md`
- 41 — `web-stratejisi/41-gristora-public-marketing-claims-guardrails.md`
- 42 — `web-stratejisi/42-gristora-marketing-site-ci-artifact-review.md`
- 43 — `web-stratejisi/43-gristora-public-homepage-copy-blueprint.md`
- 44 — `web-stratejisi/44-gristora-trademark-counsel-review-brief.md`

## Current task handoff

- **31 Aralık 2026, kalan iş ve sahipleri:** `gelistirme/DEVIR.md`. Ürün işine devam eden oturum önce onu okur.
- Güncel ürün durumu: `gelistirme/DURUM.md`. Eski görev notları: `OTURUM-arsiv.md`.

## Open work

0. **Product:** Güncel ürün durumu: `gelistirme/DURUM.md`.

1. **WP-16 / Issue #145:** access the exact selected first logo artwork; create faithful editable SVG master and only composition-supported lockups; run document 37 QA; owner approval remains pending.
2. **Trademark/domain / Issue #146:** official record-by-record searches in US, UK, Australia and WIPO/Madrid; counsel must assess C-DAC's official **GistOra Tools** software name (one-letter spelling difference, software-sector adjacency; current commercial activity/rights unknown); verify the official Indonesian GISTORA/BASF application `DID2026030217` post-publication status; separately verify the third-party India lead `7525714` in IP India; capture current RDAP/registrar evidence. Indonesia's gazette publication is confirmed (Classes 1/5/31; 9 Apr–9 Jun 2026 publication period), but current status is unknown. No availability conclusion yet.
3. **Goods/services:** document 40 is a counsel-review draft. Class 42 is likely core for hosted SaaS; Class 9 depends on branded downloadable software; Class 35 is not automatic merely because software supports a brewery's internal operations; Class 41 depends on separately marketed training.
4. **WP-17:** public-site source rebrand remains gated by exact logo approval and legal/domain review. When authorised, change only `marketing-site/`, update all public routes/metadata social card/favicon, preserve product maturity disclosures and run the full isolated marketing CI plus manual accessibility/device review. Document 38 lists all 16 generated `/features/{slug}/` routes; validate each route's canonical, OG/Twitter and JSON-LD metadata. Document 43 contains the proposed homepage copy and metadata patterns, not yet approved for publication.
5. **W13 (20 Nov 2026, owner decision):** show the product modules (product plan › Modüller) on the marketing site; work package in `web-stratejisi/46-*`. Website work stream only.
6. **WP-18:** final public-domain, hosting, canonical URL, analytics/consent, contact/conversion route and launch QA decisions remain open.

## Research and monitoring

- Preliminary trademark evidence and limitations are in document 39; proposed class wording/logic in document 40; public claim restrictions in document 41; existing CI visual review in document 42; homepage copy draft in document 43; counsel brief in document 44.
- Existing weekly GRISTORA trademark/domain monitor remains the only recurring automation; its prompt was updated on 15 Nov to track the C-DAC GistOra software lead, Indonesian BASF GISTORA gazette application and separate India BASF index lead. Next scheduled check: 16 Nov 2026, 10:00 Europe/Istanbul. Do not create a duplicate.
- No trademark filing, domain purchase, third-party contact, or public clearance claim is authorised.

---

> This section supersedes older dated snapshots below. Older entries are historical records.

- **UI quality program (27 Nov 2026, Oğuz request, Claude):** ADR-0016 and `gelistirme/uiq/README.md` define the GRISTORA React UI Kit, the SwiftUI Kit, adaptive layout and the Visual Quality Gate. Done: UIQ-01, 02, 03a, 05; the contrast-dark web theme fix. ChatGPT issues #444–#447. Product status: `gelistirme/DURUM.md`. Next step: ChatGPT starts #444; Claude does UIQ-07.
- **Development loop v2 (25 Nov 2026, Oğuz decision, Claude):** the Claude ↔ ChatGPT/Codex loop runs only in the cloud. Rules: `gelistirme/dongu/README.md`, Codex: `AGENTS.md`, decision: ADR-0011. Claude side: loop session `session_01DL3udGsAD478rdQFh8h2an` + hourly task (`:17` UTC). Verified: Codex answers an `@codex` comment that Claude writes (needs a Codex cloud environment). Stop switch: `loop:pause` on #344. Owner steps: README › 9. Pilot: #345, #346. Next step: owner creates the Codex environment and the two ChatGPT tasks.
- **Open for the next session (20 Nov 2026, Oğuz):** decide a small colour change in the app design system. Proposal: move the app accent fill (`tint-fill`, now `#e8901f`) towards the site amber `#F4A261`. Keep the text amber (`tint` `#985600`) for the 4.5:1 contrast. Do not use the site forest green `#0B2F26` in the app interface; green means "OK" there. If Oğuz approves: update the tokens in light, dark and high contrast, run the contrast check, run `ios/scripts/gen_colors.py`, then update and publish the concept and the design system.
- **iPhone scope and field view (20 Nov 2026, Oğuz decision, Claude):** the iPhone shows data and does short field tasks; design, planning and management are on the iPad and the web (plan › iPhone kapsamı). New: the field view "Saha" (tank, lot and container scan, batch scan), the role "Saha" and three permissions. Concept: 64 screens, a device split block in the mode pane, six iPhone frames replaced with notes, the recipe editor on the iPhone is read only. Checks: `araclar/tutarlilik.py` clean, no overflow at 1280 and 400 px. Next step: none.
- **Keg tracking (20 Nov 2026, Oğuz decision, Claude):** light keg and cask tracking with QR labels is in scope for Business version 2 (Production module). Customer keg tracking, deposits and overdue alerts stay out of scope. Updated: plan (source doc and copy), concept screen "Fıçılar" (63 screens), `CLAUDE.md`, `karsilastirma/breww-2026-11.md`, tasks K1–K4 in `gelistirme/ISLER.md`, docs 41 and 46, and the scope text on 8 marketing pages (EN and TR). Checks: `araclar/tutarlilik.py` clean, validate:site 4384/4384, concept has no overflow at 1280 and 400 px. Next step: none for this item; the product queue in `gelistirme/DURUM.md` does not change.
Eski kayıtlar: `OTURUM-arsiv.md`

## Çalışma ilkeleri

- Token verimliliği oturum başında uygulanır; haftalık raporu bekleme.
- Basit, mekanik, düşük riskli işler için Haiku veya erişilebilen en küçük uygun model kullan.
- Açık tanımlı kodlama, test ve dokümantasyon işleri için Sonnet kullan.
- Mimari, veri modeli, güvenlik, zor hata analizi, ürün kararı ve son kritik inceleme için Opus kullan.
- Model adı ve erişilebilirliği araca göre değişebilir. Claude ana oturum modelini kendisi değiştiremez; alt ajan için uygun modeli seç. ChatGPT tarafında da mevcut model seçenekleri arasından işin gerektirdiği en düşük yeterli modeli kullan.
- Bir görev için yalnız gerekli dosyaları oku. Önce arama veya ilgili başlık aralığı; tam dosyayı yalnız gerekirse oku.
- Büyük test çıktısını özetle veya filtrele. Alt ajan raporu en fazla 20 satır olsun.
- Birbirine bağlı değişiklikleri aynı ajanda zincirle. Yalnız bağımsız işler paralel yürüsün; aynı anda en fazla 2–3 ajan.
- Küçük model işi tamamlayamazsa yalnız o işi bir üst modele yükselt. Her işi varsayılan olarak güçlü modele verme.
- Token veya maliyet telemetrisi görünmüyorsa sayı ya da tasarruf yüzdesi uydurma.
- İş bitince değişen dosyaları, test/ doğrulama sonucunu ve sıradaki adımı kısa raporla.

## Aktif iş parçacığı: Pazarlama web sitesi

**Hedef:** Demleme ürününü tanıtan ve self-service edinim sağlayan pazarlama sitesi. Web sitesi ürün uygulamasının kendisi değildir.

**Kararlar**
- Hedef kitle: iki ayrı yol — Homebrewers (Home) ve Professional Breweries (Business).
- Konumlandırma: technical.
- İlk pazarlar: ABD ve İngiltere. Ana dil: İngilizce.
- Ticari yaklaşım: self-service öncelikli; demo ana CTA değildir.
- Ürün ERP değildir. Satış, sipariş, sevkiyat, fatura, muhasebe, CRM veya keg takibi vaat edilmez.
- Ürün kabiliyeti doğrulanmadan özellik veya sonuç iddiası yayınlanmaz.

**Onaylanan kararlar**
- Framework: Astro 7.x (kurulum anındaki güncel stable), TypeScript strict, SSG.
- UI: Astro components; React yalnız gerçekten gerekli interaktif island için.
- İçerik: Markdown/MDX + Content Collections/Zod.
- Hosting adayı: Cloudflare Pages. Domain, analytics, form ve consent sağlayıcısı hâlâ açık karar.
- GitHub: pazarlama sitesi değişiklikleri feature branch + PR; kullanıcı talimatıyla CI ve preview doğrulamasından sonra manuel merge yapılır. GitHub Auto-merge kullanılmaz.

**Tasarım yönü**
- Editorial + Technical + Human. AI landing page klişeleri, sahte dashboard, uydurma metrik ve gradient/glow yok.
- Gerçek ürün ekranı yalnız mevcut uygulamadan; gerçekçi homebrew ve brewery fotoğrafları.
- Ana sayfa, Homebrewers ve Professional Breweries için desktop + mobile wireframe yazıldı: `web-stratejisi/11-visual-design-wireframes.md`.
- Özellik iddiaları ürün akışı/test/dokümanıyla doğrulanmadan yayınlanmaz.

**Sınır:** Bu pazarlama iş parçacığı `gelistirme/DURUM.md`, `gelistirme/ISLER.md`, ürün kodu, API, Claude geliştirme sırası ve commit'lerini değiştirmez.

## Ayrı iş parçacığı: Ürün geliştirme

- Geliştirme işine devam etme talimatı gelirse önce `gelistirme/DURUM.md`'yi oku; `gelistirme/ISLER.md` içinden yalnız aktif aşama ve ilgili bağımlılıkları incele.
- Ürün geliştirme sırasını bu dosyadan değiştirme. Asıl iş durumu `gelistirme/DURUM.md` ve `gelistirme/ISLER.md)'dir.
- Güncel ürün durumu: `gelistirme/DURUM.md`.

## Oturum kapatma / devir

Her anlamlı işten sonra bu dosyayı güncelle:
- tamamlanan iş ve doğrulanan dosyalar;
- değişikliklerin test veya kontrol sonucu;
- açık kararlar ve engeller;
- tek bir net sıradaki adım.
- Tamamlanmayan işi tamamlandı gibi yazma. Bilinmeyen token tüketimini tahmin etme.

Eski kayıtlar: `OTURUM-arsiv.md`

## Açık sahip kararları (ürün)

- **Açık sahip kararı:** K14 Sentry bölgesi (ABD seçildi, sahipte uygulanır); K15 GCP anahtarı (sonra). #1359 (E22 formu uydurma CIP sonucu üretiyor) sahip yanıtını bekliyor.
