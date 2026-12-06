# Etiket taslağı #1072 (E20, E21, E22, E25, E26, E35, E39, E42, E43, E49, E63)

Tarih: 2026-12-06. Dal: `claude/label-1072`. PR açılmadı; sahip onayı bekliyor.

## Kaynak ve yöntem

- Anahtar adlandırması `kapsam.alan` (snake_case), `sozlesme/katalog/katalog.json` › `texts.<dil>.ui` düzenine uyar.
- Metinler `arayuz/demleme-arayuz-konsepti.html` panellerinden alındı (E35 için ayrıca `web/src/settings/SubscriptionDetails.tsx` etiket arayüzü). Katalogda bu kapsamların hiçbiri yoktur; hepsi yeni.
- Kapsam kaynağı: #1072 gövdesi (dosya referansı okunamadı), yorumlar (E35 ve E49/E63 kararları, 06.12.2026).
- Her yeni TR/EN metin: **owner onayı bekliyor**. `sozlesme/`, `web/` ve katalog dosyaları değiştirilmedi.
- Konseptteki örnek değerler (sayılar, adlar, tarihler) etikete alınmadı.

## #1071 örtüşme denetimi

#1071 (`claude/catalog-labels-1`, 454 TR anahtarı eklenir; katalog 808 anahtara çıkar) kapsamları: batches, equipment, fermentation, inventory, production_board, recipe_draft, recipe_reader, recipe_wizard, search, start_batch, stock_receiving, style_comparison, water_profiles. Bu taslaktaki kapsamların hiçbiri orada yok: **örtüşen anahtar 0**. #1071 aynı katalog dosyalarını değiştirir; ikisi sırayla birleştirilmeli.

## Sayım

| Durum | Adet |
| --- | --- |
| existing | 0 |
| new | 127 |
| to be verified | 22 |
| toplam | 149 |

Durum `new`: anlam konseptten açık. `to be verified`: anlam veya metin konseptte açık değil; sahip veya ürün onayı gerekir.

## Tablo

| Anahtar | Ekran | Pane | TR | EN | Kaynak | Durum | Onay |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `approvals.title` | E20 | `pane-ap` | Onaylar | Approvals | new (konsept) | new | owner onayı bekliyor |
| `approvals.tab_pending` | E20 | `pane-ap` | Bekleyen | Pending | new (konsept) | new | owner onayı bekliyor |
| `approvals.tab_completed` | E20 | `pane-ap` | Tamamlanan | Completed | new (konsept) | new | owner onayı bekliyor |
| `approvals.kind_recipe` | E20 | `pane-ap` | Tarif onayı | Recipe approval | new (konsept) | new | owner onayı bekliyor |
| `approvals.kind_release` | E20 | `pane-ap` | Serbest bırakma | Release | new (konsept) | new | owner onayı bekliyor |
| `approvals.kind_closed_batch_fix` | E20 | `pane-ap` | Kapanmış parti düzeltmesi | Closed batch correction | new (konsept) | new | owner onayı bekliyor |
| `approvals.change` | E20 | `pane-ap` | Değişiklik | Change | new (konsept) | new | owner onayı bekliyor |
| `approvals.version` | E20 | `pane-ap` | Sürüm | Version | new (konsept) | new | owner onayı bekliyor |
| `approvals.estimate` | E20 | `pane-ap` | Tahmin | Estimate | new (konsept) | new | owner onayı bekliyor |
| `approvals.note_optional` | E20 | `pane-ap` | Not ekle (isteğe bağlı) | Add a note (optional) | new (konsept) | new | owner onayı bekliyor |
| `approvals.request_changes` | E20 | `pane-ap` | Düzeltme iste | Request changes | new (konsept) | new | owner onayı bekliyor |
| `approvals.approve` | E20 | `pane-ap` | Onayla | Approve | new (konsept) | new | owner onayı bekliyor |
| `approvals.review` | E20 | `pane-ap` | İncele | Review | new (konsept) | new | owner onayı bekliyor |
| `approvals.permission_note` | E20 | `pane-ap` | Onay yetkisi role bağlı; karar denetim kaydına yazılır | Approval permission depends on role; the decision is written to the audit log | new (konsept) | new | owner onayı bekliyor |
| `approvals.check_clean` | E20 | `pane-ap` | Tarif kontrolü temiz, stil aralığında, stok yeterli | Recipe check clean, within style range, stock sufficient | new (konsept) | to be verified | owner onayı bekliyor |
| `quality.title` | E21 | `pane-qa` | Kalite kontrolü | Quality control | new (konsept) | new | owner onayı bekliyor |
| `quality.measurement` | E21 | `pane-qa` | Ölçüm | Measurement | new (konsept) | new | owner onayı bekliyor |
| `quality.specification` | E21 | `pane-qa` | Spesifikasyon | Specification | new (konsept) | new | owner onayı bekliyor |
| `quality.result` | E21 | `pane-qa` | Sonuç | Result | new (konsept) | new | owner onayı bekliyor |
| `quality.status` | E21 | `pane-qa` | Durum | Status | new (konsept) | new | owner onayı bekliyor |
| `quality.status_ok` | E21 | `pane-qa` | uygun | within spec | new (konsept) | new | owner onayı bekliyor |
| `quality.status_out` | E21 | `pane-qa` | dışında | out of spec | new (konsept) | new | owner onayı bekliyor |
| `quality.status_pending` | E21 | `pane-qa` | bekliyor | pending | new (konsept) | new | owner onayı bekliyor |
| `quality.release_title` | E21 | `pane-qa` | Serbest bırakma | Release | new (konsept) | new | owner onayı bekliyor |
| `quality.release_for_packaging` | E21 | `pane-qa` | Ambalaj için serbest bırak | Release for packaging | new (konsept) | new | owner onayı bekliyor |
| `quality.release_locked` | E21 | `pane-qa` | Tüm maddeler tamamlanınca açılır. Sapmayla serbest bırakma yalnız Kalite rolünde, gerekçe yazılarak. | Unlocks when all items are complete. Release with deviation requires the Quality role and a written reason. | new (konsept) | to be verified | owner onayı bekliyor |
| `quality.open_deviation` | E21 | `pane-qa` | Sapma kaydı aç | Open deviation record | new (konsept) | new | owner onayı bekliyor |
| `quality.spec_scope_note` | E21 | `pane-qa` | Spesifikasyon ürün (tarif) bazında, sonuçlar parti bazında | Specification is per product (recipe); results are per batch | new (konsept) | new | owner onayı bekliyor |
| `quality.import_csv` | E21 | `pane-qa` | Laboratuvar cihazından CSV içe aktarma | Import CSV from lab instrument | new (konsept) | to be verified | owner onayı bekliyor |
| `cip.title` | E22 | `pane-cip` | CIP kaydı | CIP record | new (konsept) | new | owner onayı bekliyor |
| `cip.step` | E22 | `pane-cip` | Adım | Step | new (konsept) | new | owner onayı bekliyor |
| `cip.concentration_short` | E22 | `pane-cip` | Kons. | Conc. | new (konsept) | new | owner onayı bekliyor |
| `cip.temperature_short` | E22 | `pane-cip` | Sıc. | Temp. | new (konsept) | new | owner onayı bekliyor |
| `cip.duration` | E22 | `pane-cip` | Süre | Duration | new (konsept) | new | owner onayı bekliyor |
| `cip.done_by` | E22 | `pane-cip` | Yapan | Done by | new (konsept) | new | owner onayı bekliyor |
| `cip.verified_by` | E22 | `pane-cip` | Doğrulayan | Verified by | new (konsept) | new | owner onayı bekliyor |
| `cip.result` | E22 | `pane-cip` | Sonuç | Result | new (konsept) | new | owner onayı bekliyor |
| `cip.step_pre_rinse` | E22 | `pane-cip` | Ön durulama | Pre-rinse | new (konsept) | new | owner onayı bekliyor |
| `cip.step_caustic` | E22 | `pane-cip` | Kostik | Caustic | new (konsept) | new | owner onayı bekliyor |
| `cip.step_rinse` | E22 | `pane-cip` | Durulama | Rinse | new (konsept) | new | owner onayı bekliyor |
| `cip.step_acid` | E22 | `pane-cip` | Asit | Acid | new (konsept) | new | owner onayı bekliyor |
| `cip.step_sanitizer` | E22 | `pane-cip` | Dezenfektan | Sanitizer | new (konsept) | new | owner onayı bekliyor |
| `cip.tank_clean_usable` | E22 | `pane-cip` | temiz · kullanılabilir | clean · usable | new (konsept) | to be verified | owner onayı bekliyor |
| `cip.finish_step` | E22 | `pane-cip` | Adımı bitir | Finish step | new (konsept) | new | owner onayı bekliyor |
| `cip.cancel` | E22 | `pane-cip` | Vazgeç | Cancel | new (konsept) | new | owner onayı bekliyor |
| `cip.packaging_title` | E22 | `pane-cip` | Ambalaj kaydı | Packaging record | new (konsept) | new | owner onayı bekliyor |
| `cip.format` | E22 | `pane-cip` | Format | Format | new (konsept) | new | owner onayı bekliyor |
| `cip.count` | E22 | `pane-cip` | Adet | Count | new (konsept) | new | owner onayı bekliyor |
| `cip.volume` | E22 | `pane-cip` | Hacim | Volume | new (konsept) | new | owner onayı bekliyor |
| `cip.loss` | E22 | `pane-cip` | Fire | Loss | new (konsept) | new | owner onayı bekliyor |
| `cip.lot_code` | E22 | `pane-cip` | Lot kodu | Lot code | new (konsept) | new | owner onayı bekliyor |
| `cip.best_before` | E22 | `pane-cip` | Son tüketim | Best before | new (konsept) | new | owner onayı bekliyor |
| `cip.packaging_yield` | E22 | `pane-cip` | Ambalaj verimi | Packaging yield | new (konsept) | new | owner onayı bekliyor |
| `cip.release` | E22 | `pane-cip` | Serbest bırakma | Release | new (konsept) | new | owner onayı bekliyor |
| `cip.label_info` | E22 | `pane-cip` | Etiket bilgisi | Label information | new (konsept) | new | owner onayı bekliyor |
| `cip.print_form` | E22 | `pane-cip` | Formu yazdır | Print form | new (konsept) | new | owner onayı bekliyor |
| `yeast.title` | E25 | `pane-ym` | Maya yönetimi | Yeast management | new (konsept) | new | owner onayı bekliyor |
| `yeast.harvest_record` | E25 | `pane-ym` | Hasat kaydet | Record harvest | new (konsept) | new | owner onayı bekliyor |
| `yeast.yeast` | E25 | `pane-ym` | Maya | Yeast | new (konsept) | new | owner onayı bekliyor |
| `yeast.generation_short` | E25 | `pane-ym` | Jen. | Gen. | new (konsept) | new | owner onayı bekliyor |
| `yeast.source` | E25 | `pane-ym` | Kaynak | Source | new (konsept) | new | owner onayı bekliyor |
| `yeast.amount` | E25 | `pane-ym` | Miktar | Amount | new (konsept) | new | owner onayı bekliyor |
| `yeast.viability` | E25 | `pane-ym` | Canlılık | Viability | new (konsept) | new | owner onayı bekliyor |
| `yeast.cell_count` | E25 | `pane-ym` | Hücre | Cell count | new (konsept) | new | owner onayı bekliyor |
| `yeast.age` | E25 | `pane-ym` | Yaş | Age | new (konsept) | new | owner onayı bekliyor |
| `yeast.status` | E25 | `pane-ym` | Durum | Status | new (konsept) | new | owner onayı bekliyor |
| `yeast.status_usable` | E25 | `pane-ym` | kullanılabilir | usable | new (konsept) | new | owner onayı bekliyor |
| `yeast.status_old` | E25 | `pane-ym` | yaşlı | aged | new (konsept) | new | owner onayı bekliyor |
| `yeast.status_harvest_planned` | E25 | `pane-ym` | hasat planlı | harvest planned | new (konsept) | to be verified | owner onayı bekliyor |
| `yeast.lineage_title` | E25 | `pane-ym` | soy ağacı | lineage | new (konsept) | new | owner onayı bekliyor |
| `yeast.generation_limit_note` | E25 | `pane-ym` | Jenerasyon sınırı ayarlardan belirlenir. Yaşlı veya sınıra yaklaşan maya için uyarı verilir. | The generation limit is set in settings. A warning shows for aged yeast or yeast near the limit. | new (konsept) | to be verified | owner onayı bekliyor |
| `reports.title` | E26 | `pane-rp` | Raporlar | Reports | new (konsept) | new | owner onayı bekliyor |
| `reports.period_week` | E26 | `pane-rp` | Hafta | Week | new (konsept) | new | owner onayı bekliyor |
| `reports.period_month` | E26 | `pane-rp` | Ay | Month | new (konsept) | new | owner onayı bekliyor |
| `reports.period_year` | E26 | `pane-rp` | Yıl | Year | new (konsept) | new | owner onayı bekliyor |
| `reports.production` | E26 | `pane-rp` | Üretim | Production | new (konsept) | new | owner onayı bekliyor |
| `reports.brewhouse_efficiency` | E26 | `pane-rp` | Brewhouse verimi | Brewhouse efficiency | new (konsept) | new | owner onayı bekliyor |
| `reports.packaging_efficiency` | E26 | `pane-rp` | Ambalaj verimi | Packaging yield | new (konsept) | new | owner onayı bekliyor |
| `reports.cost_per_liter` | E26 | `pane-rp` | Litre başı maliyet | Cost per liter | new (konsept) | new | owner onayı bekliyor |
| `reports.efficiency_last_10` | E26 | `pane-rp` | Verim · son 10 parti | Efficiency · last 10 batches | new (konsept) | new | owner onayı bekliyor |
| `reports.tank_utilization` | E26 | `pane-rp` | Tank kullanımı | Tank utilization | new (konsept) | new | owner onayı bekliyor |
| `reports.regulatory_draft` | E26 | `pane-rp` | Üretim beyanı taslağı | Production declaration draft | new (konsept) | to be verified | owner onayı bekliyor |
| `reports.export_pdf_csv` | E26 | `pane-rp` | PDF · CSV | PDF · CSV | new (konsept) | new | owner onayı bekliyor |
| `reports.lot_traceability_report` | E26 | `pane-rp` | Lot izlenebilirlik raporu | Lot traceability report | new (konsept) | new | owner onayı bekliyor |
| `reports.cost_report` | E26 | `pane-rp` | Maliyet raporu | Cost report | new (konsept) | new | owner onayı bekliyor |
| `reports.generate` | E26 | `pane-rp` | Oluştur | Generate | new (konsept) | new | owner onayı bekliyor |
| `reports.permission_note` | E26 | `pane-rp` | Raporlar yetkiye bağlı; maliyet yalnız yetkili rollerde | Reports depend on permission; cost shows only for authorized roles | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.title` | E39 | `pane-mv` | Tank hareketi | Tank movement | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.kind_transfer` | E39 | `pane-mv` | Transfer | Transfer | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.kind_split` | E39 | `pane-mv` | Böl | Split | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.kind_merge` | E39 | `pane-mv` | Birleştir | Merge | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.source` | E39 | `pane-mv` | Kaynak | Source | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.target` | E39 | `pane-mv` | Hedef | Target | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.transferred_volume` | E39 | `pane-mv` | Aktarılan hacim | Transferred volume | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.loss` | E39 | `pane-mv` | Kayıp | Loss | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.time` | E39 | `pane-mv` | Zaman | Time | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.save` | E39 | `pane-mv` | Kaydet | Save | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.cancel` | E39 | `pane-mv` | Vazgeç | Cancel | new (konsept) | new | owner onayı bekliyor |
| `tank_movement.error_target_not_clean` | E39 | `pane-mv` | Temiz olmayan veya dolu tanka hareket kaydedilemez | A movement cannot be recorded to a tank that is not clean or is full | new (konsept) | new | owner onayı bekliyor |
| `audit_log.title` | E42 | `pane-au` | Denetim kaydı | Audit log | new (konsept) | new | owner onayı bekliyor |
| `audit_log.filter_user` | E42 | `pane-au` | Kullanıcı | User | new (konsept) | new | owner onayı bekliyor |
| `audit_log.filter_kind` | E42 | `pane-au` | Kayıt türü | Record type | new (konsept) | new | owner onayı bekliyor |
| `audit_log.filter_date` | E42 | `pane-au` | Tarih | Date | new (konsept) | new | owner onayı bekliyor |
| `audit_log.export_csv` | E42 | `pane-au` | CSV | CSV | new (konsept) | new | owner onayı bekliyor |
| `audit_log.col_time` | E42 | `pane-au` | Zaman | Time | new (konsept) | new | owner onayı bekliyor |
| `audit_log.col_user` | E42 | `pane-au` | Kullanıcı | User | new (konsept) | new | owner onayı bekliyor |
| `audit_log.col_record` | E42 | `pane-au` | Kayıt | Record | new (konsept) | new | owner onayı bekliyor |
| `audit_log.col_change` | E42 | `pane-au` | Değişiklik | Change | new (konsept) | new | owner onayı bekliyor |
| `audit_log.col_source` | E42 | `pane-au` | Kaynak | Source | new (konsept) | new | owner onayı bekliyor |
| `audit_log.immutable_note` | E42 | `pane-au` | Kayıtlar değiştirilemez ve silinemez; saklama süresi mevzuata göre ayarlanır. | Records cannot be changed or deleted; the retention period is set according to regulation. | new (konsept) | to be verified | owner onayı bekliyor |
| `deviation_record.title` | E43 | `pane-dvx` | Sapma kaydı | Deviation record | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.measurement` | E43 | `pane-dvx` | Ölçüm | Measurement | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.detected` | E43 | `pane-dvx` | Tespit | Detected | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.root_cause` | E43 | `pane-dvx` | Kök neden | Root cause | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.impact` | E43 | `pane-dvx` | Etki | Impact | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.decision` | E43 | `pane-dvx` | Karar | Decision | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.condition` | E43 | `pane-dvx` | Koşul | Condition | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.corrective_action` | E43 | `pane-dvx` | Düzeltici faaliyet | Corrective action | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.approver` | E43 | `pane-dvx` | Onaylayan | Approver | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.quality_role_required` | E43 | `pane-dvx` | Kalite rolü gerekli | Quality role required | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.attach_measurement` | E43 | `pane-dvx` | Ölçüm belgesi ekle | Attach measurement document | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.remeasure` | E43 | `pane-dvx` | Yeniden ölç | Remeasure | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.approve_decision` | E43 | `pane-dvx` | Kararı onayla | Approve decision | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.decision_release` | E43 | `pane-dvx` | Serbest bırak | Release | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.decision_conditional_release` | E43 | `pane-dvx` | Koşullu serbest bırak | Conditional release | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.decision_rework` | E43 | `pane-dvx` | Yeniden işle | Rework | new (konsept) | new | owner onayı bekliyor |
| `deviation_record.decision_destroy` | E43 | `pane-dvx` | İmha | Destroy | new (konsept) | new | owner onayı bekliyor |
| `subscription.title` | E35 | `pane-sub` | Abonelik | Subscription | new (konsept) | new | owner onayı bekliyor |
| `subscription.loading` | E35 | `pane-sub` | Abonelik yükleniyor | Loading subscription | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.error_title` | E35 | `pane-sub` | Abonelik yüklenemedi | Subscription could not be loaded | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.retry` | E35 | `pane-sub` | Yeniden dene | Retry | new (konsept) | new | owner onayı bekliyor |
| `subscription.empty_title` | E35 | `pane-sub` | Aktif abonelik yok | No active subscription | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.empty_body` | E35 | `pane-sub` | Ücretsiz plandasın. Bir plan seçerek ücretli özellikleri açabilirsin. | You are on the free plan. Choose a plan to unlock paid features. | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.plan` | E35 | `pane-sub` | Plan | Plan | new (konsept) | new | owner onayı bekliyor |
| `subscription.state` | E35 | `pane-sub` | Durum | Status | new (konsept) | new | owner onayı bekliyor |
| `subscription.trial_end` | E35 | `pane-sub` | Deneme bitişi | Trial ends | new (konsept) | new | owner onayı bekliyor |
| `subscription.seats` | E35 | `pane-sub` | Kullanıcı sayısı | Seats | new (konsept) | new | owner onayı bekliyor |
| `subscription.checkout` | E35 | `pane-sub` | Abonelik başlat | Start subscription | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.portal` | E35 | `pane-sub` | Aboneliği yönet | Manage subscription | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.pending` | E35 | `pane-sub` | İşlem sürüyor | Action in progress | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.billing_unavailable` | E35 | `pane-sub` | Ödeme şu an kullanılamıyor. Daha sonra yeniden dene. | Billing is unavailable right now. Try again later. | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.already_subscribed` | E35 | `pane-sub` | Zaten abonesin. Değişiklik için aboneliği yönet. | You are already subscribed. Use manage subscription to make changes. | new (konsept) | to be verified | owner onayı bekliyor |
| `subscription.app_store_notice` | E35 | `pane-sub` | Bu abonelik App Store üzerinden yönetilir. | This subscription is managed through the App Store. | new (konsept) | to be verified | owner onayı bekliyor |
| `tank_detail.title` | E49 | `pane-tk` | Tank detayı | Tank detail | new (konsept) | new | owner onayı bekliyor |
| `tank_detail.status` | E49 | `pane-tk` | Durum | Status | new (konsept) | to be verified | owner onayı bekliyor |
| `tank_detail.group` | E49 | `pane-tk` | Grup | Group | new (konsept) | to be verified | owner onayı bekliyor |
| `support.title` | E63 | `pane-yd` | Yardım ve destek | Help and support | new (konsept) | new | owner onayı bekliyor |
| `support.status` | E63 | `pane-yd` | Durum | Status | new (konsept) | to be verified | owner onayı bekliyor |
| `support.group` | E63 | `pane-yd` | Grup | Group | new (konsept) | to be verified | owner onayı bekliyor |

## Notlar

- E49 ve E63 sarıcı etiketleri (başlık, durum, grup): başlık konsept sekmesinden. `status` ve `group` metinleri ve anlamı konseptte tanımlı değil; yalnız anahtar önerildi, sahip kararı gerekir.
- E35 emptyBody, checkout, portal, pending, billingUnavailable, alreadySubscribed, appStoreNotice: konseptte karşılığı yok (konsept fiyat ve plan ekranıdır). Metinler genel taslaktır (sahip kararı 06.12.2026).
- E35 `plan`, `state`, `trial_end`, `seats` `SubscriptionDetailsLabels` alanlarıdır; konsept ile bire bir değildir.
- E26 `regulatory_draft`: konsept Türkiye biçimini anar; hedef pazar ABD ve İngiltere olduğundan mevzuat adı etikete konmadı (to be verified).
