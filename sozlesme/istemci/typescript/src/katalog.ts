// Bu dosya sozlesme/katalog/uret.py ile katalog.json'dan üretilir; elle düzenlenmez.
// Alan sınırları yalnız kullanıcıya erken uyarı içindir; asıl doğrulama sunucudadır (ADR-0008 madde 7).

export type Locale = "tr" | "en";
export type Mode = "home" | "brewery";
export type QuantityId = "volume" | "mass" | "temperature" | "gravity" | "color" | "pressure" | "time" | "length" | "percent" | "concentration" | "hardness" | "co2" | "dose" | "ratio" | "bitterness" | "ph";
export type UnitId = "l" | "ml" | "hl" | "gal_us" | "qt_us" | "fl_oz_us" | "gal_uk" | "qt_uk" | "fl_oz_uk" | "bbl_us" | "bbl_uk" | "kg" | "g" | "lb" | "oz" | "c" | "f" | "sg" | "sg_x1000" | "plato" | "brix" | "srm" | "ebc" | "lovibond" | "bar" | "kpa" | "psi" | "min" | "h" | "d" | "m" | "ft" | "pct" | "ppm" | "mg_l" | "caco3_mg_l" | "dh" | "fh" | "meq_l" | "vol" | "g_l_co2" | "g_l" | "oz_gal_us" | "oz_gal_uk" | "lb_bbl_us" | "l_kg" | "qt_lb" | "ibu" | "ph";
export type FieldKey = "recipe.batch_volume_l" | "recipe.boil_volume_l" | "recipe.boil_time_min" | "recipe.efficiency_pct" | "equipment.trub_loss_l" | "equipment.pre_trub_loss_l" | "equipment.altitude_m" | "equipment.hop_util_pct" | "equipment.whirlpool_time_min" | "fermentable.amount_kg" | "fermentable.yield_pct" | "fermentable.color_srm" | "fermentable.late_extract_min" | "hop.amount_kg" | "hop.alpha_pct" | "hop.time_min" | "hop.whirlpool_temp_c" | "yeast.min_attenuation_pct" | "yeast.max_attenuation_pct" | "yeast.tolerance_abv_pct" | "yeast.viability_pct" | "mash.grain_weight_kg" | "mash.step_temp_c" | "mash.step_time_min" | "mash.thickness_l_per_kg" | "measurement.sg" | "measurement.og_sg" | "measurement.fg_sg" | "measurement.temp_c" | "measurement.ph" | "target.ibu" | "target.color_srm" | "target.mash_ph" | "target.co2_vol" | "process.keg_pressure_bar" | "process.priming_g_per_l" | "water.calcium_ppm" | "water.magnesium_ppm" | "water.sodium_ppm" | "water.chloride_ppm" | "water.sulfate_ppm" | "water.bicarbonate_ppm" | "water.ph" | "tool.volume_l" | "tool.mass_kg";
export type UiKey = "shell.app_name" | "shell.skip_to_content" | "shell.navigation" | "nav.home" | "nav.recipes" | "nav.batches" | "nav.settings" | "subscription.title" | "subscription.access_full" | "subscription.access" | "subscription.access_read_only" | "subscription.entry_period_end" | "subscription.entry_product" | "subscription.entry_source" | "subscription.entry_status" | "subscription.error" | "subscription.list_empty" | "subscription.loading" | "subscription.plan" | "subscription.plan_business" | "subscription.plan_home" | "subscription.plan_none" | "subscription.reload" | "subscription.source" | "subscription.source_manual" | "subscription.source_none" | "subscription.source_promo" | "subscription.source_subscription" | "subscription.source_trial" | "subscription.status_active" | "subscription.status_cancelled" | "subscription.status_expired" | "subscription.status_grace" | "subscription.status_trial" | "subscription.store_app_store" | "subscription.store_web" | "subscription.trial_end" | "subscription.valid_until" | "theme.label" | "theme.light" | "theme.dark" | "theme.high_contrast" | "nav.containers" | "modules.title" | "modules.on" | "modules.off" | "modules.read_only" | "modules.loading" | "modules.empty" | "modules.error" | "modules.error_request_id" | "modules.sign_in_required" | "modules.not_member" | "modules.upgrade_title" | "modules.upgrade_body" | "modules.upgrade_link" | "modules.read_only_banner" | "modules.read_only_reason" | "modules.api_disabled" | "modules.api_read_only" | "modules.dismiss" | "module.core" | "module.devices" | "module.stock" | "module.production" | "module.quality" | "module.cost_reports" | "module.tax_compliance" | "module.team" | "containers.title" | "containers.loading" | "containers.empty" | "containers.error" | "containers.status_counts" | "containers.events" | "containers.events_empty" | "containers.print_labels" | "containers.paper_a4" | "containers.paper_letter" | "containers.module_off" | "containers.status_clean" | "containers.status_filled" | "containers.status_out" | "containers.status_dirty" | "containers.status_maintenance" | "containers.status_retired" | "containers.serial" | "containers.status" | "containers.package_type" | "containers.filter_all" | "containers.load_more" | "containers.select_one" | "containers.paper" | "containers.print_none" | "containers.print_error" | "containers.detail" | "containers.close_detail" | "containers.col_event" | "containers.col_note" | "containers.col_when" | "containers.event_scan" | "containers.event_status_changed" | "containers.event_fill" | "containers.event_note" | "containers.retire" | "containers.retire_note" | "containers.action_error" | "containers.create_title" | "containers.prefix" | "containers.count" | "containers.create" | "containers.package_types_empty" | "connected_apps.title" | "connected_apps.remove" | "connected_apps.clear" | "connected_apps.last_used" | "connected_apps.never_used" | "nav.scan" | "scan.title" | "scan.intro" | "scan.code_label" | "scan.code_placeholder" | "scan.resolve" | "scan.camera" | "scan.camera_close" | "scan.camera_unavailable" | "scan.resolving" | "scan.result_title" | "scan.kind_container" | "scan.kind_vessel" | "scan.kind_lot" | "scan.actions_title" | "scan.no_actions" | "scan.action_view" | "scan.action_change_status" | "scan.action_fill" | "scan.action_retire" | "scan.action_recall" | "scan.action_print_label" | "scan.detail_serial" | "scan.detail_status" | "scan.detail_package" | "scan.detail_volume" | "scan.detail_code" | "scan.detail_name" | "scan.detail_capacity" | "scan.detail_cleaning" | "scan.detail_ingredient" | "scan.detail_quantity" | "scan.detail_expires" | "scan.error_not_found" | "scan.error_forbidden" | "scan.error_generic" | "scan.batch_title" | "scan.batch_close" | "scan.batch_add" | "scan.batch_codes" | "scan.batch_empty" | "scan.batch_remove" | "scan.batch_submit" | "scan.batch_clear" | "scan.batch_summary" | "scan.batch_result_ok" | "scan.batch_result_unchanged" | "scan.batch_error_not_found" | "scan.batch_error_not_a_container" | "scan.batch_error_container_retired" | "scan.batch_error_other" | "scan.new_status" | "scan.note" | "scan.cancel" | "scan.retire_confirm" | "scan.action_done" | "scan.action_error" | "scan.action_conflict" | "connected_apps.confirm_cancel" | "connected_apps.confirm_clear_first" | "connected_apps.confirm_clear_second" | "connected_apps.confirm_continue" | "connected_apps.confirm_remove" | "connected_apps.confirm_remove_all" | "connected_apps.confirm_revoke_title" | "connected_apps.empty_message" | "connected_apps.empty_title" | "connected_apps.error_clear" | "connected_apps.error_message" | "connected_apps.error_retry" | "connected_apps.error_revoke" | "connected_apps.error_title" | "connected_apps.notice_title" | "boil_program.title" | "boil_program.loading" | "boil_program.error" | "boil_program.denied" | "boil_program.empty" | "boil_program.retry" | "boil_program.boil_time" | "boil_program.boil_volume" | "boil_program.total_bitterness" | "boil_program.ingredient" | "boil_program.amount" | "boil_program.alpha" | "boil_program.use" | "boil_program.time" | "boil_program.temperature" | "boil_program.minute_unit" | "boil_program.volume_unit" | "boil_program.mass_unit" | "boil_program.bitterness_unit" | "boil_program.temperature_unit" | "boil_program.unknown" | "boil_program.no_value" | "boil_program.usage_boil" | "boil_program.usage_dry_hop" | "boil_program.usage_mash" | "boil_program.usage_first_wort" | "boil_program.usage_whirlpool" | "paper_transfer.title" | "paper_transfer.loading" | "paper_transfer.error" | "paper_transfer.denied" | "paper_transfer.empty" | "paper_transfer.retry" | "paper_transfer.step" | "paper_transfer.planned" | "paper_transfer.started" | "paper_transfer.ended" | "paper_transfer.status" | "paper_transfer.save" | "paper_transfer.read_only" | "paper_transfer.action_error" | "paper_transfer.stale" | "paper_transfer.invalid_range" | "paper_transfer.unknown_status" | "paper_transfer.status_pending" | "paper_transfer.status_running" | "paper_transfer.status_done" | "paper_transfer.status_skipped" | "mash_profiles.title" | "mash_profiles.profiles" | "mash_profiles.new_profile" | "mash_profiles.loading" | "mash_profiles.empty" | "mash_profiles.error" | "mash_profiles.retry" | "mash_profiles.load_more" | "mash_profiles.name" | "mash_profiles.notes" | "mash_profiles.biab" | "mash_profiles.grain_temperature" | "mash_profiles.sparge_temperature" | "mash_profiles.target_ph" | "mash_profiles.steps" | "mash_profiles.add_step" | "mash_profiles.remove_step" | "mash_profiles.move_step_up" | "mash_profiles.move_step_down" | "mash_profiles.step_name" | "mash_profiles.kind" | "mash_profiles.kind_infusion" | "mash_profiles.kind_decoction" | "mash_profiles.kind_temperature" | "mash_profiles.temperature" | "mash_profiles.duration" | "mash_profiles.ramp" | "mash_profiles.infusion_volume" | "mash_profiles.infusion_temperature" | "mash_profiles.save" | "mash_profiles.saving" | "mash_profiles.delete" | "mash_profiles.deleting" | "mash_profiles.edit" | "mash_profiles.cancel" | "mash_profiles.read_only" | "batch_deviations.title" | "batch_deviations.loading" | "batch_deviations.empty" | "batch_deviations.error" | "batch_deviations.denied" | "batch_deviations.retry" | "batch_deviations.previous" | "batch_deviations.next" | "batch_deviations.ingredient" | "batch_deviations.planned" | "batch_deviations.actual" | "batch_deviations.deviation" | "batch_deviations.notes" | "batch_deviations.unknown" | "batch_deviations.amount_unit" | "batch_deviations.unspecified_amount_unit" | "batch_deviations.percent_unit" | "lot_traceability.title" | "lot_traceability.lot" | "lot_traceability.loading" | "lot_traceability.empty" | "lot_traceability.error" | "lot_traceability.denied" | "lot_traceability.retry" | "lot_traceability.previous" | "lot_traceability.next" | "lot_traceability.serial" | "lot_traceability.package_type" | "lot_traceability.status" | "lot_traceability.volume" | "lot_traceability.filled_at" | "lot_traceability.note" | "lot_traceability.unknown" | "lot_traceability.volume_unit" | "how_calculated.title" | "how_calculated.version" | "how_calculated.loading" | "how_calculated.unavailable" | "how_calculated.error" | "how_calculated.denied" | "how_calculated.retry" | "how_calculated.batch_volume" | "how_calculated.boil_time" | "how_calculated.efficiency" | "how_calculated.server_result" | "how_calculated.source" | "how_calculated.engine_version" | "how_calculated.result_og" | "how_calculated.result_fg" | "how_calculated.result_abv" | "how_calculated.result_ibu" | "how_calculated.result_color" | "how_calculated.result_honey" | "how_calculated.result_cells" | "how_calculated.volume_unit" | "how_calculated.time_unit" | "how_calculated.percent_unit" | "alternative_recipe.title" | "alternative_recipe.description" | "alternative_recipe.name" | "alternative_recipe.kind" | "alternative_recipe.kind_mead" | "alternative_recipe.kind_cider" | "alternative_recipe.kind_seltzer" | "alternative_recipe.batch_volume" | "alternative_recipe.target_gravity" | "alternative_recipe.efficiency" | "alternative_recipe.create" | "alternative_recipe.creating" | "alternative_recipe.invalid_form" | "alternative_recipe.denied" | "alternative_recipe.read_only" | "alternative_recipe.error" | "alternative_recipe.created" | "shared_device.title" | "shared_device.select_member" | "shared_device.pin" | "shared_device.unlock" | "shared_device.unlocking" | "shared_device.loading" | "shared_device.empty" | "shared_device.load_error" | "shared_device.retry" | "shared_device.invalid_pin" | "shared_device.locked" | "shared_device.denied" | "shared_device.error" | "invitation.title" | "invitation.email" | "invitation.role" | "invitation.scope" | "invitation.workspace_scope" | "invitation.send" | "invitation.sending" | "invitation.pending_title" | "invitation.no_invitations" | "invitation.invitation" | "invitation.revoke" | "invitation.revoking" | "invitation.loading" | "invitation.empty_roles" | "invitation.load_error" | "invitation.retry" | "invitation.invalid_email" | "invitation.denied" | "invitation.step_up" | "invitation.error" | "invitation.sent" | "invitation.sent_no_mail" | "invitation.revoked" | "invitation.read_only" | "recipe_wizard.title" | "recipe_wizard.description" | "recipe_wizard.form" | "recipe_wizard.progress" | "recipe_wizard.step_kind" | "recipe_wizard.step_equipment" | "recipe_wizard.step_style" | "recipe_wizard.step_targets" | "recipe_wizard.step_review" | "recipe_wizard.kind_label" | "recipe_wizard.kind_description" | "recipe_wizard.kind_all_grain" | "recipe_wizard.kind_extract" | "recipe_wizard.kind_partial_mash" | "recipe_wizard.kind_cider" | "recipe_wizard.kind_mead" | "recipe_wizard.kind_wine" | "recipe_wizard.kind_seltzer" | "recipe_wizard.equipment_label" | "recipe_wizard.no_equipment" | "recipe_wizard.style_guide_label" | "recipe_wizard.style_label" | "recipe_wizard.batch_volume_label" | "recipe_wizard.bitterness_label" | "recipe_wizard.color_label" | "recipe_wizard.no_style_guides" | "recipe_wizard.no_styles" | "recipe_wizard.select_placeholder" | "recipe_wizard.targets_description" | "recipe_wizard.original_gravity_label" | "recipe_wizard.name_label" | "recipe_wizard.review_empty_value" | "recipe_wizard.loading" | "recipe_wizard.load_error_title" | "recipe_wizard.load_error_description" | "recipe_wizard.retry" | "recipe_wizard.cancel" | "recipe_wizard.back" | "recipe_wizard.next" | "recipe_wizard.create_draft" | "recipe_wizard.error_kind_required" | "recipe_wizard.error_equipment_required" | "recipe_wizard.error_style_guide_required" | "recipe_wizard.error_style_required" | "recipe_wizard.error_target_invalid" | "recipe_wizard.error_name_required" | "recipe_draft.create_title" | "recipe_draft.edit_title" | "recipe_draft.recipe_name" | "recipe_draft.recipe_notes" | "recipe_draft.folder_id" | "recipe_draft.tag_ids" | "recipe_draft.version_heading" | "recipe_draft.kind" | "recipe_draft.style_id" | "recipe_draft.equipment_id" | "recipe_draft.batch_volume" | "recipe_draft.boil_volume" | "recipe_draft.boil_time" | "recipe_draft.efficiency" | "recipe_draft.target_og" | "recipe_draft.target_fg" | "recipe_draft.target_ibu" | "recipe_draft.target_srm" | "recipe_draft.target_abv" | "recipe_draft.target_co2" | "recipe_draft.change_note" | "recipe_draft.save" | "recipe_draft.saving" | "recipe_draft.saved" | "recipe_draft.cancel" | "recipe_draft.calculate" | "recipe_draft.calculating" | "recipe_draft.calculation_complete" | "recipe_draft.name_required" | "recipe_draft.name_too_long" | "recipe_draft.number_invalid" | "recipe_draft.validation_failed" | "recipe_draft.save_failed" | "recipe_draft.permission_denied" | "recipe_draft.module_read_only" | "recipe_draft.module_disabled" | "recipe_draft.access_unknown" | "recipe_draft.conflict" | "recipe_draft.reapply_changes" | "recipe_draft.discard_changes" | "recipe_draft.calculation_failed" | "recipe_reader.loading" | "recipe_reader.loading_version" | "recipe_reader.load_error" | "recipe_reader.stale_workspace" | "recipe_reader.cancelled" | "recipe_reader.empty" | "recipe_reader.retry" | "recipe_reader.cancel" | "recipe_reader.version_select" | "recipe_reader.version" | "recipe_reader.status_approved" | "recipe_reader.status_draft" | "recipe_reader.recipe_kind" | "recipe_reader.kind_unknown" | "recipe_reader.batch_volume" | "recipe_reader.boil_time" | "recipe_reader.efficiency" | "recipe_reader.change_note" | "recipe_reader.summary" | "recipe_reader.original_gravity" | "recipe_reader.final_gravity" | "recipe_reader.bitterness" | "recipe_reader.color" | "recipe_reader.alcohol" | "recipe_reader.ingredients" | "recipe_reader.fermentables" | "recipe_reader.hops" | "recipe_reader.yeasts" | "recipe_reader.miscs" | "recipe_reader.water_additions" | "recipe_reader.amount_kg" | "recipe_reader.amount" | "recipe_reader.usage" | "recipe_reader.usage_unknown" | "recipe_reader.yield_percent" | "recipe_reader.color_srm" | "recipe_reader.alpha_percent" | "recipe_reader.time_minutes" | "recipe_reader.packs" | "recipe_reader.liquid_amount" | "recipe_reader.water_agent" | "recipe_reader.stage" | "recipe_reader.water_stage_mash" | "recipe_reader.water_stage_unknown" | "recipe_reader.unnamed_ingredient" | "recipe_reader.no_ingredients" | "recipe_reader.number_locale" | "fermentation.title" | "fermentation.loading" | "fermentation.error" | "fermentation.empty" | "fermentation.retry" | "fermentation.date" | "fermentation.measurement" | "fermentation.value" | "fermentation.source" | "fermentation.table_region_label" | "fermentation.load_more" | "fermentation.type_label" | "fermentation.value_label" | "fermentation.date_label" | "fermentation.source_label" | "fermentation.submit" | "fermentation.submit_error" | "fermentation.read_only" | "fermentation.module_disabled" | "fermentation.module_loading" | "fermentation.kind_sg" | "fermentation.kind_temp_c" | "fermentation.kind_ph" | "fermentation.source_manual" | "fermentation.source_paper" | "fermentation.source_device" | "production_board.title" | "production_board.limitation" | "production_board.vessels" | "production_board.batches" | "production_board.loading" | "production_board.error" | "production_board.denied" | "production_board.empty_vessels" | "production_board.empty_batches" | "production_board.retry" | "production_board.more" | "production_board.cleaning_status" | "production_board.unknown_status" | "production_board.batch_stage_planned" | "production_board.batch_stage_brewing" | "production_board.batch_stage_fermenting" | "production_board.batch_stage_conditioning" | "production_board.batch_stage_packaging" | "production_board.batch_stage_completed" | "production_board.batch_stage_cancelled" | "production_board.cleaning_status_clean" | "production_board.cleaning_status_needs_clean" | "inventory.inventory" | "inventory.lots" | "inventory.ingredients" | "inventory.ingredient_detail" | "inventory.loading" | "inventory.empty" | "inventory.error" | "inventory.unavailable" | "inventory.denied" | "inventory.retry" | "inventory.all" | "inventory.unknown" | "inventory.kind_fermentable" | "inventory.kind_hop" | "inventory.kind_yeast" | "inventory.kind_misc" | "inventory.source_library" | "inventory.source_user" | "inventory.negative_stock" | "inventory.search" | "inventory.ingredient_id" | "inventory.negative_only" | "inventory.kind" | "inventory.source" | "inventory.updated_since" | "inventory.invalid_date" | "inventory.include_deleted" | "inventory.sort" | "inventory.ascending" | "inventory.descending" | "inventory.limit" | "inventory.apply" | "inventory.next" | "inventory.previous" | "inventory.name" | "inventory.quantity" | "inventory.unit" | "inventory.lot_code" | "inventory.manufacturer" | "inventory.origin" | "inventory.notes" | "inventory.select_ingredient" | "inventory.yes" | "inventory.no" | "inventory.detail_color_srm" | "inventory.detail_diastatic_power_lintner" | "inventory.detail_grain_type" | "inventory.detail_ibu_l_per_kg" | "inventory.detail_max_in_batch_pct" | "inventory.detail_moisture_pct" | "inventory.detail_not_fermentable" | "inventory.detail_protein_pct" | "inventory.detail_yield_pct" | "inventory.detail_alpha_pct" | "inventory.detail_beta_pct" | "inventory.detail_form" | "inventory.detail_hsi_pct" | "inventory.detail_default_usage" | "inventory.detail_is_liquid" | "inventory.detail_misc_kind" | "inventory.detail_cells_per_ml_billion" | "inventory.detail_dry_pitch_rate_g_per_hl" | "inventory.detail_flocculation" | "inventory.detail_max_attenuation_pct" | "inventory.detail_max_temp_c" | "inventory.detail_min_attenuation_pct" | "inventory.detail_min_temp_c" | "inventory.detail_tolerance_abv_pct" | "inventory.detail_total_cells_billion" | "stock_receiving.title" | "stock_receiving.receipt_title" | "stock_receiving.count_title" | "stock_receiving.ingredient" | "stock_receiving.select_ingredient" | "stock_receiving.quantity" | "stock_receiving.unit" | "stock_receiving.unit_kg" | "stock_receiving.unit_l" | "stock_receiving.unit_count" | "stock_receiving.lot_code" | "stock_receiving.stock_lot" | "stock_receiving.select_lot" | "stock_receiving.lot_option" | "stock_receiving.current_stock" | "stock_receiving.receive" | "stock_receiving.count" | "stock_receiving.retry" | "stock_receiving.loading" | "stock_receiving.load_error" | "stock_receiving.no_lots" | "stock_receiving.no_ingredients" | "stock_receiving.denied" | "stock_receiving.read_only" | "stock_receiving.stale_workspace" | "stock_receiving.change_workspace" | "stock_receiving.conflict" | "stock_receiving.already_committed" | "stock_receiving.refresh" | "stock_receiving.new_operation" | "stock_receiving.validation" | "stock_receiving.validation_issue" | "stock_receiving.invalid_quantity" | "stock_receiving.error" | "stock_receiving.submitting" | "stock_receiving.completed" | "stock_receiving.receipt_result" | "stock_receiving.count_result" | "stock_receiving.negative_stock" | "search.title" | "search.query" | "search.category" | "search.all" | "search.category_recipe" | "search.category_batch" | "search.category_ingredient" | "search.category_stock" | "search.initial" | "search.loading" | "search.empty" | "search.results" | "search.forbidden" | "search.error" | "search.retry" | "search.query_too_long" | "style_comparison.title" | "style_comparison.first_guide" | "style_comparison.second_guide" | "style_comparison.first_style" | "style_comparison.second_style" | "style_comparison.choose_guide" | "style_comparison.choose_style" | "style_comparison.loading" | "style_comparison.empty_guides" | "style_comparison.empty_styles" | "style_comparison.unavailable_values" | "style_comparison.error" | "style_comparison.access" | "style_comparison.retry" | "style_comparison.metric" | "style_comparison.recipe" | "style_comparison.table" | "style_comparison.missing" | "style_comparison.metric_og" | "style_comparison.metric_fg" | "style_comparison.metric_ibu" | "style_comparison.metric_color" | "style_comparison.metric_abv" | "style_comparison.metric_co2" | "start_batch.title" | "start_batch.version" | "start_batch.version_number" | "start_batch.name" | "start_batch.planned_date" | "start_batch.target_volume" | "start_batch.invalid_volume" | "start_batch.create" | "start_batch.retry" | "start_batch.loading" | "start_batch.empty" | "start_batch.load_error" | "start_batch.denied" | "start_batch.read_only" | "start_batch.conflict" | "start_batch.work_committed" | "start_batch.error" | "start_batch.submitting" | "start_batch.created" | "water_profiles.title" | "water_profiles.source" | "water_profiles.target" | "water_profiles.loading" | "water_profiles.load_error" | "water_profiles.empty" | "water_profiles.retry" | "water_profiles.denied" | "water_profiles.read_only" | "water_profiles.stale" | "water_profiles.change_workspace" | "water_profiles.name" | "water_profiles.kind" | "water_profiles.calcium" | "water_profiles.magnesium" | "water_profiles.sodium" | "water_profiles.chloride" | "water_profiles.sulfate" | "water_profiles.bicarbonate" | "water_profiles.alkalinity" | "water_profiles.ph" | "water_profiles.source_document" | "water_profiles.notes" | "water_profiles.create" | "water_profiles.edit" | "water_profiles.cancel" | "water_profiles.save" | "water_profiles.select" | "water_profiles.validation" | "water_profiles.invalid_values" | "water_profiles.stale_save" | "water_profiles.conflict" | "water_profiles.in_progress" | "water_profiles.idempotency_conflict" | "water_profiles.error" | "water_profiles.saved" | "equipment.title" | "equipment.subtitle" | "equipment.wizard_title" | "equipment.open_wizard" | "equipment.loading" | "equipment.error" | "equipment.empty" | "equipment.retry" | "equipment.default_label" | "equipment.batch_volume" | "equipment.kettle_volume" | "equipment.efficiency" | "equipment.method" | "equipment.name" | "equipment.all_grain" | "equipment.biab" | "equipment.extract" | "equipment.create" | "equipment.cancel" | "equipment.created" | "equipment.close" | "equipment.invalid_fields" | "equipment.field_invalid" | "batches.title" | "batches.loading" | "batches.error" | "batches.empty" | "batches.retry" | "batches.load_more" | "batches.search" | "batches.stage" | "batches.all_stages" | "batches.summary" | "batches.close" | "batches.planned" | "batches.brewing" | "batches.fermenting" | "batches.conditioning" | "batches.packaging" | "batches.completed" | "batches.cancelled" | "batches.volume" | "batches.planned_volume" | "batches.actual_volume" | "batches.steps_done" | "batches.open_brew_day" | "batches.back_to_summary" | "batches.batch_name" | "batches.brew_day_title" | "batches.brew_day_active_step" | "batches.brew_day_steps" | "batches.brew_day_loading" | "batches.brew_day_load_error" | "batches.brew_day_retry" | "batches.brew_day_empty" | "batches.brew_day_status_pending" | "batches.brew_day_status_running" | "batches.brew_day_status_done" | "batches.brew_day_status_skipped" | "batches.brew_day_unknown_status" | "batches.brew_day_start" | "batches.brew_day_finish" | "batches.brew_day_read_only" | "batches.brew_day_action_error" | "batches.brew_day_stale_action" | "batches.brew_day_package_created" | "batches.brew_day_package_error" | "batches.brew_day_actual_start" | "batches.brew_day_actual_end";
export type FieldErrorCode = "invalid_number" | "out_of_range";

export interface UnitDef {
  quantity: QuantityId;
  /** SI = (değer + pre) × mul / div + post */
  mul: number;
  div: number;
  pre: number;
  post: number;
  nonlinear: "plato" | "brix" | null;
}
export interface FieldLimits {
  min: number;
  max: number;
}
export interface FieldDef extends FieldLimits {
  quantity: QuantityId;
  /** Alanın SI birimi; API ve veritabanı bu birimle çalışır. */
  unit: UnitId;
  step: number;
  decimals: number;
  required: boolean;
  /** true: sınır ürün kararıdır, kaynakla doğrulanmadı. */
  verify: boolean;
  modes: Partial<Record<Mode, Partial<FieldLimits>>>;
}
export interface LocaleTexts {
  quantities: Record<QuantityId, string>;
  units: Record<UnitId, { name: string; symbol: string }>;
  fields: Record<FieldKey, { label: string; hint?: string }>;
  errors: Record<FieldErrorCode | "required" | "unknown_field", string>;
  ui: Record<UiKey, string>;
}

export const SI_UNIT: Record<QuantityId, UnitId> = {
  volume: "l",
  mass: "kg",
  temperature: "c",
  gravity: "sg",
  color: "srm",
  pressure: "bar",
  time: "min",
  length: "m",
  percent: "pct",
  concentration: "ppm",
  hardness: "caco3_mg_l",
  co2: "vol",
  dose: "g_l",
  ratio: "l_kg",
  bitterness: "ibu",
  ph: "ph",
};

export const UNITS: Record<UnitId, UnitDef> = {
  l: { quantity: "volume", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  ml: { quantity: "volume", mul: 0.001, div: 1, pre: 0, post: 0, nonlinear: null },
  hl: { quantity: "volume", mul: 100, div: 1, pre: 0, post: 0, nonlinear: null },
  gal_us: { quantity: "volume", mul: 3.785411784, div: 1, pre: 0, post: 0, nonlinear: null },
  qt_us: { quantity: "volume", mul: 0.946352946, div: 1, pre: 0, post: 0, nonlinear: null },
  fl_oz_us: { quantity: "volume", mul: 0.0295735295625, div: 1, pre: 0, post: 0, nonlinear: null },
  gal_uk: { quantity: "volume", mul: 4.54609, div: 1, pre: 0, post: 0, nonlinear: null },
  qt_uk: { quantity: "volume", mul: 1.1365225, div: 1, pre: 0, post: 0, nonlinear: null },
  fl_oz_uk: { quantity: "volume", mul: 0.0284130625, div: 1, pre: 0, post: 0, nonlinear: null },
  bbl_us: { quantity: "volume", mul: 117.347765304, div: 1, pre: 0, post: 0, nonlinear: null },
  bbl_uk: { quantity: "volume", mul: 163.65924, div: 1, pre: 0, post: 0, nonlinear: null },
  kg: { quantity: "mass", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  g: { quantity: "mass", mul: 0.001, div: 1, pre: 0, post: 0, nonlinear: null },
  lb: { quantity: "mass", mul: 0.45359237, div: 1, pre: 0, post: 0, nonlinear: null },
  oz: { quantity: "mass", mul: 0.028349523125, div: 1, pre: 0, post: 0, nonlinear: null },
  c: { quantity: "temperature", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  f: { quantity: "temperature", mul: 5, div: 9, pre: -32, post: 0, nonlinear: null },
  sg: { quantity: "gravity", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  sg_x1000: { quantity: "gravity", mul: 1, div: 1000, pre: 0, post: 0, nonlinear: null },
  plato: { quantity: "gravity", mul: 1, div: 1, pre: 0, post: 0, nonlinear: "plato" },
  brix: { quantity: "gravity", mul: 1, div: 1, pre: 0, post: 0, nonlinear: "brix" },
  srm: { quantity: "color", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  ebc: { quantity: "color", mul: 1, div: 1.97, pre: 0, post: 0, nonlinear: null },
  lovibond: { quantity: "color", mul: 1.3564, div: 1, pre: 0, post: -0.76, nonlinear: null },
  bar: { quantity: "pressure", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  kpa: { quantity: "pressure", mul: 0.01, div: 1, pre: 0, post: 0, nonlinear: null },
  psi: { quantity: "pressure", mul: 0.0689475729316836, div: 1, pre: 0, post: 0, nonlinear: null },
  min: { quantity: "time", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  h: { quantity: "time", mul: 60, div: 1, pre: 0, post: 0, nonlinear: null },
  d: { quantity: "time", mul: 1440, div: 1, pre: 0, post: 0, nonlinear: null },
  m: { quantity: "length", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  ft: { quantity: "length", mul: 0.3048, div: 1, pre: 0, post: 0, nonlinear: null },
  pct: { quantity: "percent", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  ppm: { quantity: "concentration", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  mg_l: { quantity: "concentration", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  caco3_mg_l: { quantity: "hardness", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  dh: { quantity: "hardness", mul: 17.848, div: 1, pre: 0, post: 0, nonlinear: null },
  fh: { quantity: "hardness", mul: 10.009, div: 1, pre: 0, post: 0, nonlinear: null },
  meq_l: { quantity: "hardness", mul: 50.04, div: 1, pre: 0, post: 0, nonlinear: null },
  vol: { quantity: "co2", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  g_l_co2: { quantity: "co2", mul: 1, div: 1.9635, pre: 0, post: 0, nonlinear: null },
  g_l: { quantity: "dose", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  oz_gal_us: { quantity: "dose", mul: 28.349523125, div: 3.785411784, pre: 0, post: 0, nonlinear: null },
  oz_gal_uk: { quantity: "dose", mul: 28.349523125, div: 4.54609, pre: 0, post: 0, nonlinear: null },
  lb_bbl_us: { quantity: "dose", mul: 453.59237, div: 117.347765304, pre: 0, post: 0, nonlinear: null },
  l_kg: { quantity: "ratio", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  qt_lb: { quantity: "ratio", mul: 0.946352946, div: 0.45359237, pre: 0, post: 0, nonlinear: null },
  ibu: { quantity: "bitterness", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
  ph: { quantity: "ph", mul: 1, div: 1, pre: 0, post: 0, nonlinear: null },
};

export const FIELDS: Record<FieldKey, FieldDef> = {
  "recipe.batch_volume_l": { quantity: "volume", unit: "l", min: 0.5, max: 100000, step: 0.5, decimals: 1, required: true, verify: true, modes: { home: { max: 200 }, brewery: { min: 5 } } },
  "recipe.boil_volume_l": { quantity: "volume", unit: "l", min: 0.5, max: 120000, step: 0.5, decimals: 1, required: true, verify: true, modes: { home: { max: 250 }, brewery: { min: 5 } } },
  "recipe.boil_time_min": { quantity: "time", unit: "min", min: 0, max: 600, step: 5, decimals: 0, required: true, verify: true, modes: {} },
  "recipe.efficiency_pct": { quantity: "percent", unit: "pct", min: 1, max: 100, step: 1, decimals: 0, required: true, verify: true, modes: {} },
  "equipment.trub_loss_l": { quantity: "volume", unit: "l", min: 0, max: 5000, step: 0.1, decimals: 1, required: false, verify: true, modes: { home: { max: 50 } } },
  "equipment.pre_trub_loss_l": { quantity: "volume", unit: "l", min: 0, max: 5000, step: 0.1, decimals: 1, required: false, verify: true, modes: { home: { max: 50 } } },
  "equipment.altitude_m": { quantity: "length", unit: "m", min: -500, max: 5000, step: 10, decimals: 0, required: false, verify: true, modes: {} },
  "equipment.hop_util_pct": { quantity: "percent", unit: "pct", min: 0, max: 150, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "equipment.whirlpool_time_min": { quantity: "time", unit: "min", min: 0, max: 240, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "fermentable.amount_kg": { quantity: "mass", unit: "kg", min: 0, max: 20000, step: 0.01, decimals: 2, required: true, verify: true, modes: { home: { max: 100 } } },
  "fermentable.yield_pct": { quantity: "percent", unit: "pct", min: 0, max: 100, step: 0.1, decimals: 1, required: true, verify: false, modes: {} },
  "fermentable.color_srm": { quantity: "color", unit: "srm", min: 0, max: 1000, step: 0.5, decimals: 1, required: true, verify: true, modes: {} },
  "fermentable.late_extract_min": { quantity: "time", unit: "min", min: 0, max: 600, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "hop.amount_kg": { quantity: "mass", unit: "kg", min: 0, max: 100, step: 0.001, decimals: 3, required: true, verify: true, modes: { home: { max: 5 } } },
  "hop.alpha_pct": { quantity: "percent", unit: "pct", min: 0, max: 40, step: 0.1, decimals: 1, required: true, verify: true, modes: {} },
  "hop.time_min": { quantity: "time", unit: "min", min: 0, max: 10080, step: 1, decimals: 0, required: true, verify: true, modes: {} },
  "hop.whirlpool_temp_c": { quantity: "temperature", unit: "c", min: 0, max: 100, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "yeast.min_attenuation_pct": { quantity: "percent", unit: "pct", min: 0, max: 100, step: 1, decimals: 0, required: false, verify: false, modes: {} },
  "yeast.max_attenuation_pct": { quantity: "percent", unit: "pct", min: 0, max: 100, step: 1, decimals: 0, required: false, verify: false, modes: {} },
  "yeast.tolerance_abv_pct": { quantity: "percent", unit: "pct", min: 0, max: 25, step: 0.5, decimals: 1, required: false, verify: true, modes: {} },
  "yeast.viability_pct": { quantity: "percent", unit: "pct", min: 0, max: 100, step: 1, decimals: 0, required: false, verify: false, modes: {} },
  "mash.grain_weight_kg": { quantity: "mass", unit: "kg", min: 0, max: 20000, step: 0.01, decimals: 2, required: false, verify: true, modes: { home: { max: 100 } } },
  "mash.step_temp_c": { quantity: "temperature", unit: "c", min: 0, max: 100, step: 0.5, decimals: 1, required: true, verify: true, modes: {} },
  "mash.step_time_min": { quantity: "time", unit: "min", min: 0, max: 600, step: 1, decimals: 0, required: true, verify: true, modes: {} },
  "mash.thickness_l_per_kg": { quantity: "ratio", unit: "l_kg", min: 0.5, max: 10, step: 0.1, decimals: 1, required: false, verify: true, modes: {} },
  "measurement.sg": { quantity: "gravity", unit: "sg", min: 0.98, max: 1.25, step: 0.001, decimals: 3, required: true, verify: true, modes: {} },
  "measurement.og_sg": { quantity: "gravity", unit: "sg", min: 1, max: 1.25, step: 0.001, decimals: 3, required: true, verify: true, modes: {} },
  "measurement.fg_sg": { quantity: "gravity", unit: "sg", min: 0.98, max: 1.25, step: 0.001, decimals: 3, required: true, verify: true, modes: {} },
  "measurement.temp_c": { quantity: "temperature", unit: "c", min: -20, max: 120, step: 0.5, decimals: 1, required: true, verify: true, modes: {} },
  "measurement.ph": { quantity: "ph", unit: "ph", min: 0, max: 14, step: 0.01, decimals: 2, required: true, verify: true, modes: {} },
  "target.ibu": { quantity: "bitterness", unit: "ibu", min: 0, max: 300, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "target.color_srm": { quantity: "color", unit: "srm", min: 0, max: 200, step: 0.5, decimals: 1, required: false, verify: true, modes: {} },
  "target.mash_ph": { quantity: "ph", unit: "ph", min: 4.5, max: 6.5, step: 0.01, decimals: 2, required: false, verify: true, modes: {} },
  "target.co2_vol": { quantity: "co2", unit: "vol", min: 0, max: 5, step: 0.1, decimals: 2, required: false, verify: true, modes: {} },
  "process.keg_pressure_bar": { quantity: "pressure", unit: "bar", min: 0, max: 6, step: 0.05, decimals: 2, required: false, verify: true, modes: {} },
  "process.priming_g_per_l": { quantity: "dose", unit: "g_l", min: 0, max: 20, step: 0.1, decimals: 1, required: false, verify: true, modes: {} },
  "water.calcium_ppm": { quantity: "concentration", unit: "ppm", min: 0, max: 1000, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "water.magnesium_ppm": { quantity: "concentration", unit: "ppm", min: 0, max: 500, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "water.sodium_ppm": { quantity: "concentration", unit: "ppm", min: 0, max: 1000, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "water.chloride_ppm": { quantity: "concentration", unit: "ppm", min: 0, max: 2000, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "water.sulfate_ppm": { quantity: "concentration", unit: "ppm", min: 0, max: 3000, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "water.bicarbonate_ppm": { quantity: "concentration", unit: "ppm", min: 0, max: 1500, step: 1, decimals: 0, required: false, verify: true, modes: {} },
  "water.ph": { quantity: "ph", unit: "ph", min: 0, max: 14, step: 0.01, decimals: 2, required: false, verify: true, modes: {} },
  "tool.volume_l": { quantity: "volume", unit: "l", min: 0, max: 100000, step: 0.1, decimals: 1, required: false, verify: true, modes: {} },
  "tool.mass_kg": { quantity: "mass", unit: "kg", min: 0, max: 20000, step: 0.01, decimals: 2, required: false, verify: true, modes: {} },
};

export const TEXTS: Record<Locale, LocaleTexts> = {
  "tr": {
    "quantities": {
      "volume": "Hacim",
      "mass": "Kütle",
      "temperature": "Sıcaklık",
      "gravity": "Yoğunluk",
      "color": "Renk",
      "pressure": "Basınç",
      "time": "Süre",
      "length": "Uzunluk",
      "percent": "Yüzde",
      "concentration": "Derişim",
      "hardness": "Sertlik",
      "co2": "CO₂ miktarı",
      "dose": "Doz oranı",
      "ratio": "Su/tahıl oranı",
      "bitterness": "Acılık",
      "ph": "pH"
    },
    "units": {
      "l": {
        "name": "litre",
        "symbol": "L"
      },
      "ml": {
        "name": "mililitre",
        "symbol": "mL"
      },
      "hl": {
        "name": "hektolitre",
        "symbol": "hL"
      },
      "gal_us": {
        "name": "galon (ABD)",
        "symbol": "gal (ABD)"
      },
      "qt_us": {
        "name": "quart (ABD)",
        "symbol": "qt (ABD)"
      },
      "fl_oz_us": {
        "name": "sıvı ons (ABD)",
        "symbol": "fl oz (ABD)"
      },
      "gal_uk": {
        "name": "galon (İngiltere)",
        "symbol": "gal (İng.)"
      },
      "qt_uk": {
        "name": "quart (İngiltere)",
        "symbol": "qt (İng.)"
      },
      "fl_oz_uk": {
        "name": "sıvı ons (İngiltere)",
        "symbol": "fl oz (İng.)"
      },
      "bbl_us": {
        "name": "varil (ABD bira)",
        "symbol": "bbl (ABD)"
      },
      "bbl_uk": {
        "name": "varil (İngiltere bira)",
        "symbol": "bbl (İng.)"
      },
      "kg": {
        "name": "kilogram",
        "symbol": "kg"
      },
      "g": {
        "name": "gram",
        "symbol": "g"
      },
      "lb": {
        "name": "libre",
        "symbol": "lb"
      },
      "oz": {
        "name": "ons",
        "symbol": "oz"
      },
      "c": {
        "name": "santigrat derece",
        "symbol": "°C"
      },
      "f": {
        "name": "fahrenhayt derece",
        "symbol": "°F"
      },
      "sg": {
        "name": "özgül ağırlık",
        "symbol": "SG"
      },
      "sg_x1000": {
        "name": "özgül ağırlık (1050 biçimi)",
        "symbol": "SG×1000"
      },
      "plato": {
        "name": "Plato derecesi",
        "symbol": "°P"
      },
      "brix": {
        "name": "Brix derecesi",
        "symbol": "°Bx"
      },
      "srm": {
        "name": "SRM",
        "symbol": "SRM"
      },
      "ebc": {
        "name": "EBC",
        "symbol": "EBC"
      },
      "lovibond": {
        "name": "Lovibond derecesi",
        "symbol": "°L"
      },
      "bar": {
        "name": "bar",
        "symbol": "bar"
      },
      "kpa": {
        "name": "kilopaskal",
        "symbol": "kPa"
      },
      "psi": {
        "name": "psi",
        "symbol": "psi"
      },
      "min": {
        "name": "dakika",
        "symbol": "dk"
      },
      "h": {
        "name": "saat",
        "symbol": "sa"
      },
      "d": {
        "name": "gün",
        "symbol": "gün"
      },
      "m": {
        "name": "metre",
        "symbol": "m"
      },
      "ft": {
        "name": "fit",
        "symbol": "ft"
      },
      "pct": {
        "name": "yüzde",
        "symbol": "%"
      },
      "ppm": {
        "name": "mg/L (ppm)",
        "symbol": "ppm"
      },
      "mg_l": {
        "name": "miligram/litre",
        "symbol": "mg/L"
      },
      "caco3_mg_l": {
        "name": "mg/L (CaCO₃ olarak)",
        "symbol": "mg/L CaCO₃"
      },
      "dh": {
        "name": "Alman sertliği",
        "symbol": "°dH"
      },
      "fh": {
        "name": "Fransız sertliği",
        "symbol": "°fH"
      },
      "meq_l": {
        "name": "mEq/L",
        "symbol": "mEq/L"
      },
      "vol": {
        "name": "hacim CO₂",
        "symbol": "vol"
      },
      "g_l_co2": {
        "name": "g/L CO₂",
        "symbol": "g/L"
      },
      "g_l": {
        "name": "gram/litre",
        "symbol": "g/L"
      },
      "oz_gal_us": {
        "name": "ons/galon (ABD)",
        "symbol": "oz/gal"
      },
      "oz_gal_uk": {
        "name": "ons/galon (İngiltere)",
        "symbol": "oz/gal (İng.)"
      },
      "lb_bbl_us": {
        "name": "libre/varil (ABD)",
        "symbol": "lb/bbl"
      },
      "l_kg": {
        "name": "litre/kg",
        "symbol": "L/kg"
      },
      "qt_lb": {
        "name": "quart/libre",
        "symbol": "qt/lb"
      },
      "ibu": {
        "name": "IBU",
        "symbol": "IBU"
      },
      "ph": {
        "name": "pH",
        "symbol": "pH"
      }
    },
    "fields": {
      "recipe.batch_volume_l": {
        "label": "Parti hacmi (fermentöre)"
      },
      "recipe.boil_volume_l": {
        "label": "Kaynatma hacmi"
      },
      "recipe.boil_time_min": {
        "label": "Kaynatma süresi"
      },
      "recipe.efficiency_pct": {
        "label": "Verim"
      },
      "equipment.trub_loss_l": {
        "label": "Tortu kaybı"
      },
      "equipment.pre_trub_loss_l": {
        "label": "Tortu öncesi kayıp"
      },
      "equipment.altitude_m": {
        "label": "Rakım"
      },
      "equipment.hop_util_pct": {
        "label": "Hop kullanım oranı"
      },
      "equipment.whirlpool_time_min": {
        "label": "Whirlpool süresi"
      },
      "fermentable.amount_kg": {
        "label": "Malt miktarı"
      },
      "fermentable.yield_pct": {
        "label": "Ekstrakt verimi"
      },
      "fermentable.color_srm": {
        "label": "Malt rengi"
      },
      "fermentable.late_extract_min": {
        "label": "Geç ekstrakt süresi"
      },
      "hop.amount_kg": {
        "label": "Hop miktarı"
      },
      "hop.alpha_pct": {
        "label": "Alfa asit"
      },
      "hop.time_min": {
        "label": "Hop süresi"
      },
      "hop.whirlpool_temp_c": {
        "label": "Whirlpool sıcaklığı"
      },
      "yeast.min_attenuation_pct": {
        "label": "En düşük atenüasyon"
      },
      "yeast.max_attenuation_pct": {
        "label": "En yüksek atenüasyon"
      },
      "yeast.tolerance_abv_pct": {
        "label": "Alkol toleransı"
      },
      "yeast.viability_pct": {
        "label": "Canlılık"
      },
      "mash.grain_weight_kg": {
        "label": "Tahıl ağırlığı"
      },
      "mash.step_temp_c": {
        "label": "Mash adım sıcaklığı"
      },
      "mash.step_time_min": {
        "label": "Mash adım süresi"
      },
      "mash.thickness_l_per_kg": {
        "label": "Su/tahıl oranı"
      },
      "measurement.sg": {
        "label": "Gravite"
      },
      "measurement.og_sg": {
        "label": "Başlangıç gravitesi (OG)"
      },
      "measurement.fg_sg": {
        "label": "Bitiş gravitesi (FG)"
      },
      "measurement.temp_c": {
        "label": "Sıcaklık"
      },
      "measurement.ph": {
        "label": "pH"
      },
      "target.ibu": {
        "label": "Hedef IBU"
      },
      "target.color_srm": {
        "label": "Hedef renk"
      },
      "target.mash_ph": {
        "label": "Hedef mash pH"
      },
      "target.co2_vol": {
        "label": "Hedef karbonasyon"
      },
      "process.keg_pressure_bar": {
        "label": "Fıçı basıncı"
      },
      "process.priming_g_per_l": {
        "label": "Priming şekeri oranı"
      },
      "water.calcium_ppm": {
        "label": "Kalsiyum"
      },
      "water.magnesium_ppm": {
        "label": "Magnezyum"
      },
      "water.sodium_ppm": {
        "label": "Sodyum"
      },
      "water.chloride_ppm": {
        "label": "Klorür"
      },
      "water.sulfate_ppm": {
        "label": "Sülfat"
      },
      "water.bicarbonate_ppm": {
        "label": "Bikarbonat"
      },
      "water.ph": {
        "label": "Su pH'ı"
      },
      "tool.volume_l": {
        "label": "Hacim (araç)"
      },
      "tool.mass_kg": {
        "label": "Kütle (araç)"
      }
    },
    "errors": {
      "required": "{label} gerekli.",
      "invalid_number": "{label} geçerli bir sayı olmalı.",
      "out_of_range": "{label} {min} ile {max} {unit} arasında olmalı.",
      "unknown_field": "Bilinmeyen alan: {field}."
    },
    "ui": {
      "shell.app_name": "GRISTORA",
      "shell.skip_to_content": "Ana içeriğe geç",
      "shell.navigation": "Ana gezinme",
      "nav.home": "Ana sayfa",
      "nav.recipes": "Tarifler",
      "nav.batches": "Partiler",
      "nav.settings": "Ayarlar",
      "subscription.title": "Abonelik",
      "subscription.access_full": "Tam erişim",
      "subscription.access": "Erişim",
      "subscription.access_read_only": "Yalnız okuma",
      "subscription.entry_period_end": "Dönem sonu",
      "subscription.entry_product": "Ürün",
      "subscription.entry_source": "Mağaza",
      "subscription.entry_status": "Durum",
      "subscription.error": "Abonelik bilgisi yüklenemedi.",
      "subscription.list_empty": "Abonelik kaydı yok.",
      "subscription.loading": "Abonelik yükleniyor.",
      "subscription.plan": "Plan",
      "subscription.plan_business": "İşletme",
      "subscription.plan_home": "Ev",
      "subscription.plan_none": "Plan yok",
      "subscription.reload": "Yeniden yükle",
      "subscription.source": "Erişim kaynağı",
      "subscription.source_manual": "Elle verildi",
      "subscription.source_none": "Kaynak yok",
      "subscription.source_promo": "Promosyon",
      "subscription.source_subscription": "Abonelik",
      "subscription.source_trial": "Deneme",
      "subscription.status_active": "Etkin",
      "subscription.status_cancelled": "İptal edildi",
      "subscription.status_expired": "Süresi doldu",
      "subscription.status_grace": "Ek süre",
      "subscription.status_trial": "Deneme",
      "subscription.store_app_store": "App Store",
      "subscription.store_web": "Web",
      "subscription.trial_end": "Deneme bitişi",
      "subscription.valid_until": "Geçerlilik bitişi",
      "theme.label": "Tema",
      "theme.light": "Açık",
      "theme.dark": "Koyu",
      "theme.high_contrast": "Yüksek kontrast",
      "nav.containers": "Fıçılar",
      "modules.title": "Modüller",
      "modules.on": "Açık",
      "modules.off": "Kapalı",
      "modules.read_only": "Salt okunur",
      "modules.loading": "Modüller yükleniyor",
      "modules.empty": "Henüz çalışma alanı yok",
      "modules.error": "Modüller yüklenemedi",
      "modules.error_request_id": "İstek kimliği",
      "modules.sign_in_required": "Oturum açmak gerekir",
      "modules.not_member": "Bu çalışma alanının üyesi değilsin",
      "modules.upgrade_title": "{module} modülü kapalı",
      "modules.upgrade_body": "Bu çalışma alanında {module} modülü kapalı. Bu ekranı kullanmak için modülü aç ya da planını yükselt.",
      "modules.upgrade_link": "Ayarlar › Modüller sayfasını aç",
      "modules.read_only_banner": "{module} modülü salt okunur. Verileri görebilirsin, değiştiremezsin.",
      "modules.read_only_reason": "Salt okunur: {module} modülü veri değişikliğine kapalı.",
      "modules.api_disabled": "Bu işlem için gereken modül bu çalışma alanında kapalı.",
      "modules.api_read_only": "Bu işlem için gereken modül salt okunur, değişiklik yapılamaz.",
      "modules.dismiss": "Kapat",
      "module.core": "Çekirdek",
      "module.devices": "Cihazlar",
      "module.stock": "Stok",
      "module.production": "Üretim",
      "module.quality": "Kalite",
      "module.cost_reports": "Maliyet raporları",
      "module.tax_compliance": "Vergi ve uyumluluk",
      "module.team": "Ekip",
      "containers.title": "Fıçılar",
      "containers.loading": "Fıçılar yükleniyor",
      "containers.empty": "Henüz fıçı yok",
      "containers.error": "Fıçılar yüklenemedi",
      "containers.status_counts": "Durum sayıları",
      "containers.events": "Olay kaydı",
      "containers.events_empty": "Henüz olay yok",
      "containers.print_labels": "Etiket yazdır",
      "containers.paper_a4": "A4",
      "containers.paper_letter": "Letter",
      "containers.module_off": "Üretim modülü kapalı",
      "containers.status_clean": "Temiz",
      "containers.status_filled": "Dolu",
      "containers.status_out": "Dışarıda",
      "containers.status_dirty": "Kirli",
      "containers.status_maintenance": "Bakımda",
      "containers.status_retired": "Emekli",
      "containers.serial": "Seri no",
      "containers.status": "Durum",
      "containers.package_type": "Ambalaj türü",
      "containers.filter_all": "Tümü",
      "containers.load_more": "Daha fazla göster",
      "containers.select_one": "Etiket için seç: {serial}",
      "containers.paper": "Kâğıt",
      "containers.print_none": "Etiket için en az bir fıçı seç",
      "containers.print_error": "Etiket dosyası oluşturulamadı",
      "containers.detail": "Fıçı detayı",
      "containers.close_detail": "Detayı kapat",
      "containers.col_event": "Olay",
      "containers.col_note": "Not",
      "containers.col_when": "Ne zaman",
      "containers.event_scan": "Tarandı",
      "containers.event_status_changed": "Durum değişti",
      "containers.event_fill": "Dolduruldu",
      "containers.event_note": "Not eklendi",
      "containers.retire": "Emekliye ayır",
      "containers.retire_note": "Neden (isteğe bağlı)",
      "containers.action_error": "İşlem tamamlanamadı",
      "containers.create_title": "Fıçı ekle",
      "containers.prefix": "Seri öneki",
      "containers.count": "Adet",
      "containers.create": "Ekle",
      "containers.package_types_empty": "Önce bir ambalaj türü tanımla",
      "connected_apps.title": "Bağlı uygulamalar",
      "connected_apps.remove": "Kaldır",
      "connected_apps.clear": "Tümünü kaldır",
      "connected_apps.last_used": "Son kullanım",
      "connected_apps.never_used": "Hiç kullanılmadı",
      "nav.scan": "Tara",
      "scan.title": "Tara",
      "scan.intro": "Tank, lot veya fıçı kodunu okut ya da elle yaz.",
      "scan.code_label": "Kod",
      "scan.code_placeholder": "Kodu yaz veya yapıştır",
      "scan.resolve": "Kodu aç",
      "scan.camera": "Kamerayla tara",
      "scan.camera_close": "Kamerayı kapat",
      "scan.camera_unavailable": "Bu cihazda kamerayla tarama kullanılamıyor. Kodu elle yaz.",
      "scan.resolving": "Kod aranıyor",
      "scan.result_title": "Okunan kayıt",
      "scan.kind_container": "Fıçı",
      "scan.kind_vessel": "Tank",
      "scan.kind_lot": "Lot",
      "scan.actions_title": "Eylemler",
      "scan.no_actions": "Bu kayıt için yapabileceğin eylem yok.",
      "scan.action_view": "Görüntüle",
      "scan.action_change_status": "Durumu değiştir",
      "scan.action_fill": "Doldur",
      "scan.action_retire": "Emekliye ayır",
      "scan.action_recall": "Geri çağır",
      "scan.action_print_label": "Etiket yazdır",
      "scan.detail_serial": "Seri no",
      "scan.detail_status": "Durum",
      "scan.detail_package": "Ambalaj türü",
      "scan.detail_volume": "Hacim",
      "scan.detail_code": "Kod",
      "scan.detail_name": "Ad",
      "scan.detail_capacity": "Kapasite",
      "scan.detail_cleaning": "Temizlik durumu",
      "scan.detail_ingredient": "Malzeme",
      "scan.detail_quantity": "Miktar",
      "scan.detail_expires": "Son kullanma",
      "scan.error_not_found": "Bu kod bulunamadı.",
      "scan.error_forbidden": "Bu işlem için yetkin yok veya Üretim modülü kapalı.",
      "scan.error_generic": "Kod okunamadı. Tekrar dene.",
      "scan.batch_title": "Seri tarama",
      "scan.batch_close": "Tek kod taramaya dön",
      "scan.batch_add": "Ekle",
      "scan.batch_codes": "Okunan kodlar ({count})",
      "scan.batch_empty": "Henüz kod yok. Kodları okut veya yaz.",
      "scan.batch_remove": "Kaldır",
      "scan.batch_submit": "Hepsine uygula",
      "scan.batch_clear": "Listeyi temizle",
      "scan.batch_summary": "{changed} değişti, {failed} başarısız",
      "scan.batch_result_ok": "Değişti",
      "scan.batch_result_unchanged": "Zaten bu durumda",
      "scan.batch_error_not_found": "Bulunamadı",
      "scan.batch_error_not_a_container": "Fıçı değil",
      "scan.batch_error_container_retired": "Fıçı emekli",
      "scan.batch_error_other": "Değiştirilemedi",
      "scan.new_status": "Yeni durum",
      "scan.note": "Not (isteğe bağlı)",
      "scan.cancel": "Vazgeç",
      "scan.retire_confirm": "Bu fıçı emekliye ayrılsın mı?",
      "scan.action_done": "Kaydedildi",
      "scan.action_error": "İşlem tamamlanamadı. Tekrar dene.",
      "scan.action_conflict": "Kayıt bu arada değişti. Kodu yeniden okut.",
      "connected_apps.confirm_cancel": "Vazgeç",
      "connected_apps.confirm_clear_first": "Tüm bağlantılar kaldırılsın mı?",
      "connected_apps.confirm_clear_second": "Bu işlem geri alınamaz. Tümü kaldırılsın mı?",
      "connected_apps.confirm_continue": "Devam et",
      "connected_apps.confirm_remove": "Kaldır",
      "connected_apps.confirm_remove_all": "Tümünü kaldır",
      "connected_apps.confirm_revoke_title": "Bu bağlantı kaldırılsın mı?",
      "connected_apps.empty_message": "Hesabına bağladığın uygulamalar burada görünür.",
      "connected_apps.empty_title": "Bağlı uygulama yok",
      "connected_apps.error_clear": "Tüm bağlantılar kaldırılamadı. Yeniden dene.",
      "connected_apps.error_message": "İşlem tamamlanamadı",
      "connected_apps.error_retry": "Yeniden dene.",
      "connected_apps.error_revoke": "Uygulama kaldırılamadı. Yeniden dene.",
      "connected_apps.error_title": "Yüklenemedi",
      "connected_apps.notice_title": "Bilgi",
      "boil_program.title": "Kaynatma programı",
      "boil_program.loading": "Kaynatma programı yükleniyor",
      "boil_program.error": "Kaynatma programı yüklenemedi",
      "boil_program.denied": "Kaynatma programını görüntüleme iznin yok",
      "boil_program.empty": "Kaynatma eklemesi yok",
      "boil_program.retry": "Yeniden dene",
      "boil_program.boil_time": "Kaynatma süresi",
      "boil_program.boil_volume": "Kaynatma hacmi",
      "boil_program.total_bitterness": "Toplam acılık",
      "boil_program.ingredient": "Malzeme",
      "boil_program.amount": "Miktar",
      "boil_program.alpha": "Alfa",
      "boil_program.use": "Kullanım",
      "boil_program.time": "Süre",
      "boil_program.temperature": "Sıcaklık",
      "boil_program.minute_unit": "dk",
      "boil_program.volume_unit": "L",
      "boil_program.mass_unit": "g",
      "boil_program.bitterness_unit": "IBU",
      "boil_program.temperature_unit": "°C",
      "boil_program.unknown": "Bilinmiyor",
      "boil_program.no_value": "Yok",
      "boil_program.usage_boil": "Kaynatma",
      "boil_program.usage_dry_hop": "Kuru şerbetçiotu",
      "boil_program.usage_mash": "Mash",
      "boil_program.usage_first_wort": "İlk wort",
      "boil_program.usage_whirlpool": "Whirlpool",
      "paper_transfer.title": "Kâğıttan aktarma",
      "paper_transfer.loading": "Adımlar yükleniyor",
      "paper_transfer.error": "Adımlar yüklenemedi",
      "paper_transfer.denied": "Parti adımlarını görüntüleme iznin yok",
      "paper_transfer.empty": "Adım yok",
      "paper_transfer.retry": "Yeniden dene",
      "paper_transfer.step": "Adım",
      "paper_transfer.planned": "Planlanan",
      "paper_transfer.started": "Başlangıç",
      "paper_transfer.ended": "Bitiş",
      "paper_transfer.status": "Durum",
      "paper_transfer.save": "Kaydet",
      "paper_transfer.read_only": "Salt okunur",
      "paper_transfer.action_error": "Adım kaydedilemedi",
      "paper_transfer.stale": "Veri değişti. Adımları yeniden yükle.",
      "paper_transfer.invalid_range": "Bitiş, başlangıçtan önce olamaz",
      "paper_transfer.unknown_status": "Bilinmiyor",
      "paper_transfer.status_pending": "Bekliyor",
      "paper_transfer.status_running": "Sürüyor",
      "paper_transfer.status_done": "Tamamlandı",
      "paper_transfer.status_skipped": "Atlandı",
      "mash_profiles.title": "Mash",
      "mash_profiles.profiles": "Mash profilleri",
      "mash_profiles.new_profile": "Yeni profil",
      "mash_profiles.loading": "Mash profilleri yükleniyor",
      "mash_profiles.empty": "Mash profili yok",
      "mash_profiles.error": "Mash isteği başarısız",
      "mash_profiles.retry": "Yeniden dene",
      "mash_profiles.load_more": "Daha fazla yükle",
      "mash_profiles.name": "Ad",
      "mash_profiles.notes": "Notlar",
      "mash_profiles.biab": "Torba içinde demleme",
      "mash_profiles.grain_temperature": "Tahıl sıcaklığı",
      "mash_profiles.sparge_temperature": "Sıcaklık",
      "mash_profiles.target_ph": "Hedef pH",
      "mash_profiles.steps": "Adımlar",
      "mash_profiles.add_step": "Adım ekle",
      "mash_profiles.remove_step": "Adımı kaldır",
      "mash_profiles.move_step_up": "Adımı yukarı taşı",
      "mash_profiles.move_step_down": "Adımı aşağı taşı",
      "mash_profiles.step_name": "Adım adı",
      "mash_profiles.kind": "Tür",
      "mash_profiles.kind_infusion": "İnfüzyon",
      "mash_profiles.kind_decoction": "Dekoksiyon",
      "mash_profiles.kind_temperature": "Sıcaklık",
      "mash_profiles.temperature": "Sıcaklık",
      "mash_profiles.duration": "Süre",
      "mash_profiles.ramp": "Geçiş",
      "mash_profiles.infusion_volume": "İnfüzyon hacmi",
      "mash_profiles.infusion_temperature": "İnfüzyon sıcaklığı",
      "mash_profiles.save": "Kaydet",
      "mash_profiles.saving": "Kaydediliyor",
      "mash_profiles.delete": "Sil",
      "mash_profiles.deleting": "Siliniyor",
      "mash_profiles.edit": "Düzenle",
      "mash_profiles.cancel": "Vazgeç",
      "mash_profiles.read_only": "Salt okunur",
      "batch_deviations.title": "Parti sapmaları",
      "batch_deviations.loading": "Planlanan ve gerçekleşen miktarlar yükleniyor",
      "batch_deviations.empty": "Sapma yok",
      "batch_deviations.error": "Miktarlar yüklenemedi",
      "batch_deviations.denied": "Miktarları görüntüleme iznin yok",
      "batch_deviations.retry": "Yeniden dene",
      "batch_deviations.previous": "Önceki",
      "batch_deviations.next": "Sonraki",
      "batch_deviations.ingredient": "Malzeme",
      "batch_deviations.planned": "Planlanan",
      "batch_deviations.actual": "Gerçekleşen",
      "batch_deviations.deviation": "Sapma",
      "batch_deviations.notes": "Notlar",
      "batch_deviations.unknown": "Bilinmiyor",
      "batch_deviations.amount_unit": "kg",
      "batch_deviations.unspecified_amount_unit": "birim",
      "batch_deviations.percent_unit": "%",
      "lot_traceability.title": "Lot izlenebilirliği",
      "lot_traceability.lot": "Lot",
      "lot_traceability.loading": "Lot bağlantıları yükleniyor",
      "lot_traceability.empty": "Bu lota bağlı kap yok",
      "lot_traceability.error": "Lot bağlantıları yüklenemedi",
      "lot_traceability.denied": "Lot izlenebilirliğini görüntüleme iznin yok",
      "lot_traceability.retry": "Yeniden dene",
      "lot_traceability.previous": "Önceki",
      "lot_traceability.next": "Sonraki",
      "lot_traceability.serial": "Seri no",
      "lot_traceability.package_type": "Ambalaj türü",
      "lot_traceability.status": "Durum",
      "lot_traceability.volume": "Hacim",
      "lot_traceability.filled_at": "Dolum zamanı",
      "lot_traceability.note": "Not",
      "lot_traceability.unknown": "Bilinmiyor",
      "lot_traceability.volume_unit": "L",
      "how_calculated.title": "Nasıl hesaplandı",
      "how_calculated.version": "Sürüm {number}",
      "how_calculated.loading": "Sunucu sonucu yükleniyor",
      "how_calculated.unavailable": "Hesap sonucu yok",
      "how_calculated.error": "Hesap sonucu yüklenemedi",
      "how_calculated.denied": "Hesap sonucunu görüntüleme iznin yok",
      "how_calculated.retry": "Yeniden dene",
      "how_calculated.batch_volume": "Parti hacmi",
      "how_calculated.boil_time": "Kaynatma süresi",
      "how_calculated.efficiency": "Verim",
      "how_calculated.server_result": "Sunucu sonucu",
      "how_calculated.source": "Kaynak",
      "how_calculated.engine_version": "Hesap motoru sürümü",
      "how_calculated.result_og": "OG",
      "how_calculated.result_fg": "FG",
      "how_calculated.result_abv": "ABV",
      "how_calculated.result_ibu": "IBU",
      "how_calculated.result_color": "Renk",
      "how_calculated.result_honey": "Bal oranı",
      "how_calculated.result_cells": "Tahmini hücre",
      "how_calculated.volume_unit": "L",
      "how_calculated.time_unit": "dk",
      "how_calculated.percent_unit": "%",
      "alternative_recipe.title": "Yeni alternatif içecek",
      "alternative_recipe.description": "Sunucunun kabul ettiği mead, cider veya seltzer taslağını oluştur.",
      "alternative_recipe.name": "Ad",
      "alternative_recipe.kind": "Tür",
      "alternative_recipe.kind_mead": "Mead",
      "alternative_recipe.kind_cider": "Cider",
      "alternative_recipe.kind_seltzer": "Seltzer",
      "alternative_recipe.batch_volume": "Parti hacmi (L)",
      "alternative_recipe.target_gravity": "Hedef başlangıç yoğunluğu",
      "alternative_recipe.efficiency": "Verim (%)",
      "alternative_recipe.create": "Tarif oluştur",
      "alternative_recipe.creating": "Oluşturuluyor",
      "alternative_recipe.invalid_form": "Geçerli ad ve miktarlar gir.",
      "alternative_recipe.denied": "Tarif oluşturma iznin yok.",
      "alternative_recipe.read_only": "Çalışma alanı salt okunur.",
      "alternative_recipe.error": "Tarif oluşturulamadı.",
      "alternative_recipe.created": "Tarif oluşturuldu.",
      "shared_device.title": "Ortak cihaz kullanıcısı",
      "shared_device.select_member": "Kullanıcı seç",
      "shared_device.pin": "Altı haneli PIN",
      "shared_device.unlock": "Kilidi aç",
      "shared_device.unlocking": "Açılıyor",
      "shared_device.loading": "Kullanıcılar yükleniyor",
      "shared_device.empty": "Bu cihaz için kullanıcı yok",
      "shared_device.load_error": "Kullanıcılar yüklenemedi",
      "shared_device.retry": "Yeniden dene",
      "shared_device.invalid_pin": "Geçerli kullanıcı ve altı haneli PIN gir.",
      "shared_device.locked": "Çok fazla deneme var. Daha sonra tekrar dene.",
      "shared_device.denied": "Bu cihazda kullanıcı değiştirme iznin yok.",
      "shared_device.error": "Kullanıcı değiştirilemedi.",
      "invitation.title": "Kullanıcı davet et",
      "invitation.email": "E-posta",
      "invitation.role": "Rol",
      "invitation.scope": "Kapsam",
      "invitation.workspace_scope": "Çalışma alanı",
      "invitation.send": "Davet gönder",
      "invitation.sending": "Gönderiliyor",
      "invitation.pending_title": "Bekleyen davetler",
      "invitation.no_invitations": "Bekleyen davet yok",
      "invitation.invitation": "{role}, {expires} tarihine kadar",
      "invitation.revoke": "Geri al",
      "invitation.revoking": "Geri alınıyor",
      "invitation.loading": "Davetler yükleniyor",
      "invitation.empty_roles": "Kullanılabilir rol yok",
      "invitation.load_error": "Davetler yüklenemedi",
      "invitation.retry": "Yeniden dene",
      "invitation.invalid_email": "Geçerli e-posta ve rol gir.",
      "invitation.denied": "Kullanıcıları yönetme iznin yok.",
      "invitation.step_up": "Kimliğini yeniden doğrula.",
      "invitation.error": "İstek tamamlanamadı.",
      "invitation.sent": "Davet gönderildi.",
      "invitation.sent_no_mail": "Davet oluştu, ancak e-posta gönderilmedi.",
      "invitation.revoked": "Davet geri alındı.",
      "invitation.read_only": "Bu çalışma alanı salt okunur.",
      "recipe_wizard.title": "Yeni tarif",
      "recipe_wizard.description": "Boş bir tarif oluştur.",
      "recipe_wizard.form": "Tarif sihirbazı",
      "recipe_wizard.progress": "Tarif adımları",
      "recipe_wizard.step_kind": "Tür ve yöntem",
      "recipe_wizard.step_equipment": "Ekipman",
      "recipe_wizard.step_style": "Stil",
      "recipe_wizard.step_targets": "Hedefler",
      "recipe_wizard.step_review": "Gözden geçir",
      "recipe_wizard.kind_label": "Tür ve yöntem",
      "recipe_wizard.kind_description": "Desteklenen bir tarif türü seç.",
      "recipe_wizard.kind_all_grain": "Tam tahıl",
      "recipe_wizard.kind_extract": "Ekstrakt",
      "recipe_wizard.kind_partial_mash": "Kısmi mash",
      "recipe_wizard.kind_cider": "Cider",
      "recipe_wizard.kind_mead": "Mead",
      "recipe_wizard.kind_wine": "Şarap",
      "recipe_wizard.kind_seltzer": "Seltzer",
      "recipe_wizard.equipment_label": "Ekipman profili",
      "recipe_wizard.no_equipment": "Kullanılabilir ekipman profili yok.",
      "recipe_wizard.style_guide_label": "Stil kılavuzu",
      "recipe_wizard.style_label": "Stil",
      "recipe_wizard.batch_volume_label": "Parti hacmi",
      "recipe_wizard.bitterness_label": "Acılık",
      "recipe_wizard.color_label": "Renk",
      "recipe_wizard.no_style_guides": "Kullanılabilir stil kılavuzu yok.",
      "recipe_wizard.no_styles": "Kullanılabilir stil yok.",
      "recipe_wizard.select_placeholder": "Bir seçenek seç",
      "recipe_wizard.targets_description": "Desteklenen tarif hedeflerini belirle.",
      "recipe_wizard.original_gravity_label": "Başlangıç yoğunluğu",
      "recipe_wizard.name_label": "Tarif adı",
      "recipe_wizard.review_empty_value": "Belirlenmedi",
      "recipe_wizard.loading": "Tarif seçenekleri yükleniyor.",
      "recipe_wizard.load_error_title": "Tarif seçenekleri yüklenemedi.",
      "recipe_wizard.load_error_description": "Yeniden dene.",
      "recipe_wizard.retry": "Yeniden dene",
      "recipe_wizard.cancel": "İptal",
      "recipe_wizard.back": "Geri",
      "recipe_wizard.next": "İleri",
      "recipe_wizard.create_draft": "Taslak oluştur",
      "recipe_wizard.error_kind_required": "Tür ve yöntem seç.",
      "recipe_wizard.error_equipment_required": "Ekipman seç.",
      "recipe_wizard.error_style_guide_required": "Stil kılavuzu seç.",
      "recipe_wizard.error_style_required": "Stil seç.",
      "recipe_wizard.error_target_invalid": "Geçerli hedef değerleri gir.",
      "recipe_wizard.error_name_required": "Tarif adı gir.",
      "recipe_draft.create_title": "Tarif oluştur",
      "recipe_draft.edit_title": "Taslağı düzenle",
      "recipe_draft.recipe_name": "Tarif adı",
      "recipe_draft.recipe_notes": "Tarif notları",
      "recipe_draft.folder_id": "Klasör kimliği",
      "recipe_draft.tag_ids": "Etiket kimlikleri",
      "recipe_draft.version_heading": "Taslak ayrıntıları",
      "recipe_draft.kind": "Tarif türü",
      "recipe_draft.style_id": "Stil kimliği",
      "recipe_draft.equipment_id": "Ekipman kimliği",
      "recipe_draft.batch_volume": "Parti hacmi",
      "recipe_draft.boil_volume": "Kaynatma hacmi",
      "recipe_draft.boil_time": "Kaynatma süresi",
      "recipe_draft.efficiency": "Verim",
      "recipe_draft.target_og": "Hedef OG",
      "recipe_draft.target_fg": "Hedef FG",
      "recipe_draft.target_ibu": "Hedef IBU",
      "recipe_draft.target_srm": "Hedef SRM",
      "recipe_draft.target_abv": "Hedef ABV",
      "recipe_draft.target_co2": "Hedef CO₂",
      "recipe_draft.change_note": "Değişiklik notu",
      "recipe_draft.save": "Kaydet",
      "recipe_draft.saving": "Kaydediliyor",
      "recipe_draft.saved": "Kaydedildi",
      "recipe_draft.cancel": "İptal",
      "recipe_draft.calculate": "Hesapla",
      "recipe_draft.calculating": "Hesaplanıyor",
      "recipe_draft.calculation_complete": "Hesaplama tamamlandı",
      "recipe_draft.name_required": "Tarif adı gerekli",
      "recipe_draft.name_too_long": "Tarif adı çok uzun",
      "recipe_draft.number_invalid": "Geçerli bir sayı gir",
      "recipe_draft.validation_failed": "Sunucu değerleri reddetti",
      "recipe_draft.save_failed": "Kaydedilemedi",
      "recipe_draft.permission_denied": "İzin yok",
      "recipe_draft.module_read_only": "Bu modül salt okunur",
      "recipe_draft.module_disabled": "Bu modül kapalı",
      "recipe_draft.access_unknown": "Yazma erişimi yok",
      "recipe_draft.conflict": "Taslak başka yerde değişti",
      "recipe_draft.reapply_changes": "Değişikliklerimi yeniden uygula",
      "recipe_draft.discard_changes": "Sunucu sürümünü kullan",
      "recipe_draft.calculation_failed": "Hesaplanamadı",
      "recipe_reader.loading": "Tarif yükleniyor.",
      "recipe_reader.loading_version": "Sürüm yükleniyor.",
      "recipe_reader.load_error": "Tarif yüklenemedi.",
      "recipe_reader.stale_workspace": "Çalışma alanı değişiyor.",
      "recipe_reader.cancelled": "Yükleme iptal edildi.",
      "recipe_reader.empty": "Tarif sürümü yok.",
      "recipe_reader.retry": "Tekrar dene",
      "recipe_reader.cancel": "İptal",
      "recipe_reader.version_select": "Sürüm",
      "recipe_reader.version": "Sürüm {number}",
      "recipe_reader.status_approved": "Yayında",
      "recipe_reader.status_draft": "Taslak",
      "recipe_reader.recipe_kind": "Tür",
      "recipe_reader.kind_unknown": "Bilinmeyen tür",
      "recipe_reader.batch_volume": "Parti hacmi (L)",
      "recipe_reader.boil_time": "Kaynatma süresi (dk)",
      "recipe_reader.efficiency": "Verim (%)",
      "recipe_reader.change_note": "Değişiklik notu",
      "recipe_reader.summary": "Sunucu özeti",
      "recipe_reader.original_gravity": "İlk yoğunluk",
      "recipe_reader.final_gravity": "Son yoğunluk",
      "recipe_reader.bitterness": "Acılık (IBU)",
      "recipe_reader.color": "Renk (SRM)",
      "recipe_reader.alcohol": "Alkol (%)",
      "recipe_reader.ingredients": "Malzemeler",
      "recipe_reader.fermentables": "Mayalanabilirler",
      "recipe_reader.hops": "Şerbetçiotları",
      "recipe_reader.yeasts": "Mayalar",
      "recipe_reader.miscs": "Diğer malzemeler",
      "recipe_reader.water_additions": "Su ilaveleri",
      "recipe_reader.amount_kg": "Miktar (kg)",
      "recipe_reader.amount": "Miktar",
      "recipe_reader.usage": "Kullanım",
      "recipe_reader.usage_unknown": "Bilinmeyen kullanım",
      "recipe_reader.yield_percent": "Verim (%)",
      "recipe_reader.color_srm": "Renk (SRM)",
      "recipe_reader.alpha_percent": "Alfa (%)",
      "recipe_reader.time_minutes": "Süre (dk)",
      "recipe_reader.packs": "Paket",
      "recipe_reader.liquid_amount": "Miktar (L)",
      "recipe_reader.water_agent": "Madde",
      "recipe_reader.stage": "Aşama",
      "recipe_reader.water_stage_mash": "Mash",
      "recipe_reader.water_stage_unknown": "Bilinmeyen aşama",
      "recipe_reader.unnamed_ingredient": "İsimsiz malzeme",
      "recipe_reader.no_ingredients": "Malzeme yok.",
      "recipe_reader.number_locale": "tr-TR",
      "fermentation.title": "Fermantasyon ölçümleri",
      "fermentation.loading": "Ölçümler yükleniyor.",
      "fermentation.error": "Ölçümler yüklenemedi.",
      "fermentation.empty": "Ölçüm yok.",
      "fermentation.retry": "Yeniden dene",
      "fermentation.date": "Tarih",
      "fermentation.measurement": "Ölçüm",
      "fermentation.value": "Değer",
      "fermentation.source": "Kaynak",
      "fermentation.table_region_label": "Fermantasyon ölçümleri tablosu",
      "fermentation.load_more": "Daha fazla yükle",
      "fermentation.type_label": "Ölçüm türü",
      "fermentation.value_label": "Ölçüm değeri",
      "fermentation.date_label": "Ölçüm zamanı",
      "fermentation.source_label": "Ölçüm kaynağı",
      "fermentation.submit": "Ölçüm ekle",
      "fermentation.submit_error": "Ölçüm kaydedilemedi.",
      "fermentation.read_only": "Bu çalışma alanı salt okunur.",
      "fermentation.module_disabled": "Bu modül kullanılamıyor.",
      "fermentation.module_loading": "Modül erişimi denetleniyor.",
      "fermentation.kind_sg": "Özgül ağırlık",
      "fermentation.kind_temp_c": "Sıcaklık",
      "fermentation.kind_ph": "pH",
      "fermentation.source_manual": "Elle",
      "fermentation.source_paper": "Kâğıt",
      "fermentation.source_device": "Cihaz",
      "production_board.title": "Üretim panosu",
      "production_board.limitation": "Kap ve parti bağlantısı sözleşmede doğrulanmadığı için listeler ayrı gösterilir.",
      "production_board.vessels": "Kaplar",
      "production_board.batches": "Partiler",
      "production_board.loading": "Yükleniyor",
      "production_board.error": "Veriler yüklenemedi.",
      "production_board.denied": "Erişim izni yok.",
      "production_board.empty_vessels": "Kap yok.",
      "production_board.empty_batches": "Parti yok.",
      "production_board.retry": "Tekrar dene",
      "production_board.more": "Daha fazla",
      "production_board.cleaning_status": "Kayıtlı yıkama durumu:",
      "production_board.unknown_status": "Bilinmeyen",
      "production_board.batch_stage_planned": "Planlandı",
      "production_board.batch_stage_brewing": "Demleniyor",
      "production_board.batch_stage_fermenting": "Fermantasyon",
      "production_board.batch_stage_conditioning": "Dinlendirme",
      "production_board.batch_stage_packaging": "Paketleme",
      "production_board.batch_stage_completed": "Tamamlandı",
      "production_board.batch_stage_cancelled": "İptal edildi",
      "production_board.cleaning_status_clean": "Temiz",
      "production_board.cleaning_status_needs_clean": "Yıkanmalı",
      "inventory.inventory": "Stok",
      "inventory.lots": "Lotlar",
      "inventory.ingredients": "Malzemeler",
      "inventory.ingredient_detail": "Malzeme detayı",
      "inventory.loading": "Yükleniyor",
      "inventory.empty": "Kayıt yok",
      "inventory.error": "Stok yüklenemedi",
      "inventory.unavailable": "Kullanılamıyor",
      "inventory.denied": "Erişim izni yok",
      "inventory.retry": "Yeniden dene",
      "inventory.all": "Tümü",
      "inventory.unknown": "Bilinmiyor",
      "inventory.kind_fermentable": "Malt",
      "inventory.kind_hop": "Şerbetçiotu",
      "inventory.kind_yeast": "Maya",
      "inventory.kind_misc": "Diğer",
      "inventory.source_library": "Ortak",
      "inventory.source_user": "Özel",
      "inventory.negative_stock": "Negatif stok",
      "inventory.search": "Ara",
      "inventory.ingredient_id": "Malzeme kimliği",
      "inventory.negative_only": "Yalnız negatif",
      "inventory.kind": "Tür",
      "inventory.source": "Kaynak",
      "inventory.updated_since": "Güncelleme tarihi (en erken)",
      "inventory.invalid_date": "Geçersiz tarih",
      "inventory.include_deleted": "Silinenleri dahil et",
      "inventory.sort": "Sırala",
      "inventory.ascending": "Artan",
      "inventory.descending": "Azalan",
      "inventory.limit": "Sınır",
      "inventory.apply": "Uygula",
      "inventory.next": "Sonraki",
      "inventory.previous": "Önceki",
      "inventory.name": "Ad",
      "inventory.quantity": "Miktar",
      "inventory.unit": "Birim",
      "inventory.lot_code": "Lot kodu",
      "inventory.manufacturer": "Üretici",
      "inventory.origin": "Menşe",
      "inventory.notes": "Notlar",
      "inventory.select_ingredient": "Malzeme seç",
      "inventory.yes": "Evet",
      "inventory.no": "Hayır",
      "inventory.detail_color_srm": "Renk (SRM)",
      "inventory.detail_diastatic_power_lintner": "Diastatik güç (Lintner)",
      "inventory.detail_grain_type": "Tahıl türü",
      "inventory.detail_ibu_l_per_kg": "IBU (L/kg)",
      "inventory.detail_max_in_batch_pct": "Partide en çok (%)",
      "inventory.detail_moisture_pct": "Nem (%)",
      "inventory.detail_not_fermentable": "Mayalanamaz",
      "inventory.detail_protein_pct": "Protein (%)",
      "inventory.detail_yield_pct": "Verim (%)",
      "inventory.detail_alpha_pct": "Alfa asit (%)",
      "inventory.detail_beta_pct": "Beta asit (%)",
      "inventory.detail_form": "Biçim",
      "inventory.detail_hsi_pct": "HSI (%)",
      "inventory.detail_default_usage": "Varsayılan kullanım",
      "inventory.detail_is_liquid": "Sıvı",
      "inventory.detail_misc_kind": "Diğer malzeme türü",
      "inventory.detail_cells_per_ml_billion": "Hücre (milyar/mL)",
      "inventory.detail_dry_pitch_rate_g_per_hl": "Kuru ekim oranı (g/hL)",
      "inventory.detail_flocculation": "Çökelme",
      "inventory.detail_max_attenuation_pct": "En yüksek atenüasyon (%)",
      "inventory.detail_max_temp_c": "En yüksek sıcaklık (°C)",
      "inventory.detail_min_attenuation_pct": "En düşük atenüasyon (%)",
      "inventory.detail_min_temp_c": "En düşük sıcaklık (°C)",
      "inventory.detail_tolerance_abv_pct": "Alkol toleransı (%)",
      "inventory.detail_total_cells_billion": "Toplam hücre (milyar)",
      "stock_receiving.title": "Mal kabul ve stok sayımı",
      "stock_receiving.receipt_title": "Mal kabul",
      "stock_receiving.count_title": "Stok sayımı",
      "stock_receiving.ingredient": "Malzeme",
      "stock_receiving.select_ingredient": "Malzeme seç",
      "stock_receiving.quantity": "Miktar",
      "stock_receiving.unit": "Birim",
      "stock_receiving.unit_kg": "Kilogram",
      "stock_receiving.unit_l": "Litre",
      "stock_receiving.unit_count": "Adet",
      "stock_receiving.lot_code": "Lot kodu",
      "stock_receiving.stock_lot": "Stok lotu",
      "stock_receiving.select_lot": "Lot seç",
      "stock_receiving.lot_option": "{ingredient} / {lot}",
      "stock_receiving.current_stock": "Sunucudaki miktar: {quantity} {unit}",
      "stock_receiving.receive": "Mal kabul et",
      "stock_receiving.count": "Sayımı kaydet",
      "stock_receiving.retry": "Yeniden dene",
      "stock_receiving.loading": "Stok yükleniyor",
      "stock_receiving.load_error": "Stok yüklenemedi",
      "stock_receiving.no_lots": "Stok lotu yok",
      "stock_receiving.no_ingredients": "Kullanılabilir malzeme yok",
      "stock_receiving.denied": "Erişim izni yok",
      "stock_receiving.read_only": "Salt okunur",
      "stock_receiving.stale_workspace": "Çalışma alanı eski",
      "stock_receiving.change_workspace": "Çalışma alanını değiştir",
      "stock_receiving.conflict": "Stok değişti, yeniden dene",
      "stock_receiving.already_committed": "İşlem zaten kaydedilmiş olabilir",
      "stock_receiving.refresh": "Stoku yenile",
      "stock_receiving.new_operation": "Yeni işlem başlat",
      "stock_receiving.validation": "Sunucu girdiyi reddetti",
      "stock_receiving.validation_issue": "Sunucu miktarı reddetti",
      "stock_receiving.invalid_quantity": "Geçerli bir miktar gir",
      "stock_receiving.error": "İstek başarısız",
      "stock_receiving.submitting": "Stok kaydediliyor",
      "stock_receiving.completed": "Stok kaydedildi",
      "stock_receiving.receipt_result": "{lot} lotuna kabul edildi",
      "stock_receiving.count_result": "Sunucudaki hareket: {quantity}",
      "stock_receiving.negative_stock": "{ingredient} sıfırın altında: {quantity}",
      "search.title": "Ara",
      "search.query": "Sorgu",
      "search.category": "Kategori",
      "search.all": "Tümü",
      "search.category_recipe": "Tarifler",
      "search.category_batch": "Partiler",
      "search.category_ingredient": "Malzemeler",
      "search.category_stock": "Stok",
      "search.initial": "Bir sorgu gir",
      "search.loading": "Yükleniyor",
      "search.empty": "Sonuç yok",
      "search.results": "Sonuçlar",
      "search.forbidden": "Arama erişimi yok",
      "search.error": "Arama başarısız",
      "search.retry": "Yeniden dene",
      "search.query_too_long": "Sorgu çok uzun",
      "style_comparison.title": "Stil kılavuzu karşılaştırması",
      "style_comparison.first_guide": "Birinci kılavuz",
      "style_comparison.second_guide": "İkinci kılavuz",
      "style_comparison.first_style": "Birinci stil",
      "style_comparison.second_style": "İkinci stil",
      "style_comparison.choose_guide": "Kılavuz seç",
      "style_comparison.choose_style": "Stil seç",
      "style_comparison.loading": "Yükleniyor",
      "style_comparison.empty_guides": "Stil kılavuzu yok",
      "style_comparison.empty_styles": "Bu kılavuzda stil yok",
      "style_comparison.unavailable_values": "Tarif değerleri yok.",
      "style_comparison.error": "İstek başarısız",
      "style_comparison.access": "Erişim izni yok",
      "style_comparison.retry": "Tekrar dene",
      "style_comparison.metric": "Ölçüm",
      "style_comparison.recipe": "Tarif",
      "style_comparison.table": "Stil aralığı tablosu",
      "style_comparison.missing": "Yok",
      "style_comparison.metric_og": "OG",
      "style_comparison.metric_fg": "FG",
      "style_comparison.metric_ibu": "IBU",
      "style_comparison.metric_color": "Renk",
      "style_comparison.metric_abv": "ABV",
      "style_comparison.metric_co2": "CO₂",
      "start_batch.title": "Parti başlat",
      "start_batch.version": "Sürüm",
      "start_batch.version_number": "Sürüm {number}",
      "start_batch.name": "Ad",
      "start_batch.planned_date": "Tarih",
      "start_batch.target_volume": "Hacim",
      "start_batch.invalid_volume": "Geçersiz hacim",
      "start_batch.create": "Oluştur",
      "start_batch.retry": "Yeniden dene",
      "start_batch.loading": "Yükleniyor",
      "start_batch.empty": "Onaylı sürüm yok",
      "start_batch.load_error": "Yüklenemedi",
      "start_batch.denied": "İzin yok",
      "start_batch.read_only": "Salt okunur",
      "start_batch.conflict": "Çakışma",
      "start_batch.work_committed": "Yeniden denemeden önce oluşturulan partiyi bul.",
      "start_batch.error": "Hata",
      "start_batch.submitting": "Gönderiliyor",
      "start_batch.created": "Oluşturuldu",
      "water_profiles.title": "Su profilleri",
      "water_profiles.source": "Kaynak",
      "water_profiles.target": "Hedef",
      "water_profiles.loading": "Su profilleri yükleniyor.",
      "water_profiles.load_error": "Su profilleri yüklenemedi.",
      "water_profiles.empty": "Su profili yok.",
      "water_profiles.retry": "Tekrar dene",
      "water_profiles.denied": "Su profillerini görüntüleme izniniz yok.",
      "water_profiles.read_only": "Bu çalışma alanında su profilleri salt okunur.",
      "water_profiles.stale": "Çalışma alanı değişti. Profilleri yeniden yükleyin.",
      "water_profiles.change_workspace": "Başka çalışma alanı seçin",
      "water_profiles.name": "Profil adı",
      "water_profiles.kind": "Profil türü",
      "water_profiles.calcium": "Kalsiyum (mg/L)",
      "water_profiles.magnesium": "Magnezyum (mg/L)",
      "water_profiles.sodium": "Sodyum (mg/L)",
      "water_profiles.chloride": "Klorür (mg/L)",
      "water_profiles.sulfate": "Sülfat (mg/L)",
      "water_profiles.bicarbonate": "Bikarbonat (mg/L)",
      "water_profiles.alkalinity": "Alkalinite (mg/L)",
      "water_profiles.ph": "pH",
      "water_profiles.source_document": "Kaynak belge",
      "water_profiles.notes": "Notlar",
      "water_profiles.create": "Profil oluştur",
      "water_profiles.edit": "Düzenle",
      "water_profiles.cancel": "İptal",
      "water_profiles.save": "Profili kaydet",
      "water_profiles.select": "Seç",
      "water_profiles.validation": "Profil değerlerini kontrol edin.",
      "water_profiles.invalid_values": "Geçerli değerler girin.",
      "water_profiles.stale_save": "Profil değişti. Kaydetmeden önce yeniden yükleyin.",
      "water_profiles.conflict": "Başka bir güncelleme tamamlandığı için profil kaydedilemedi.",
      "water_profiles.in_progress": "Bu profil için bir istek sürüyor.",
      "water_profiles.idempotency_conflict": "Tekrar denemesi ilk istekle aynı değil.",
      "water_profiles.error": "Profil kaydedilemedi.",
      "water_profiles.saved": "Su profili kaydedildi.",
      "equipment.title": "Ekipman",
      "equipment.subtitle": "Demleme ekipmanı profillerini yönetin.",
      "equipment.wizard_title": "Yeni ekipman",
      "equipment.open_wizard": "Sihirbazla oluştur",
      "equipment.loading": "Ekipmanlar yükleniyor.",
      "equipment.error": "Ekipmanlar yüklenemedi.",
      "equipment.empty": "Ekipman profili yok.",
      "equipment.retry": "Tekrar dene",
      "equipment.default_label": "Varsayılan",
      "equipment.batch_volume": "Parti hacmi (L)",
      "equipment.kettle_volume": "Kazanın hacmi (L)",
      "equipment.efficiency": "Verim (%)",
      "equipment.method": "Yöntem",
      "equipment.name": "Ad",
      "equipment.all_grain": "Tam tahıl",
      "equipment.biab": "BIAB",
      "equipment.extract": "Ekstrakt",
      "equipment.create": "Ekipman oluştur",
      "equipment.cancel": "İptal",
      "equipment.created": "Ekipman oluşturuldu.",
      "equipment.close": "Kapat",
      "equipment.invalid_fields": "Zorunlu alanlar için geçerli değerler girin.",
      "equipment.field_invalid": "Lütfen geçerli bir değer girin.",
      "batches.title": "Partiler",
      "batches.loading": "Partiler yükleniyor.",
      "batches.error": "Partiler yüklenemedi.",
      "batches.empty": "Parti yok.",
      "batches.retry": "Tekrar dene",
      "batches.load_more": "Daha fazla yükle",
      "batches.search": "Parti ara",
      "batches.stage": "Aşama",
      "batches.all_stages": "Tüm aşamalar",
      "batches.summary": "Özet",
      "batches.close": "Kapat",
      "batches.planned": "Planlandı",
      "batches.brewing": "Demleniyor",
      "batches.fermenting": "Fermantasyon",
      "batches.conditioning": "Olgunlaşma",
      "batches.packaging": "Paketleme",
      "batches.completed": "Tamamlandı",
      "batches.cancelled": "İptal",
      "batches.volume": "Hacim",
      "batches.planned_volume": "Planlanan hacim",
      "batches.actual_volume": "Gerçek hacim",
      "batches.steps_done": "Tamamlanan adım",
      "batches.open_brew_day": "Demleme gününü aç",
      "batches.back_to_summary": "Parti özetine dön",
      "batches.batch_name": "Parti",
      "batches.brew_day_title": "Demleme günü",
      "batches.brew_day_active_step": "Etkin adım",
      "batches.brew_day_steps": "Demleme günü adımları",
      "batches.brew_day_loading": "Demleme günü yükleniyor.",
      "batches.brew_day_load_error": "Demleme günü yüklenemedi.",
      "batches.brew_day_retry": "Tekrar dene",
      "batches.brew_day_empty": "Demleme günü adımı yok.",
      "batches.brew_day_status_pending": "Bekliyor",
      "batches.brew_day_status_running": "Sürüyor",
      "batches.brew_day_status_done": "Tamamlandı",
      "batches.brew_day_status_skipped": "Atlandı",
      "batches.brew_day_unknown_status": "Bilinmeyen durum",
      "batches.brew_day_start": "Adımı başlat",
      "batches.brew_day_finish": "Adımı bitir",
      "batches.brew_day_read_only": "Bu parti için kayıt yapılamaz.",
      "batches.brew_day_action_error": "Adım güncellenemedi.",
      "batches.brew_day_stale_action": "Bu adım değişti. Yeniden denemeden önce demleme gününü yenileyin.",
      "batches.brew_day_package_created": "Demleme paketi {version}",
      "batches.brew_day_package_error": "Demleme paketi yüklenemedi.",
      "batches.brew_day_actual_start": "Gerçek başlangıç",
      "batches.brew_day_actual_end": "Gerçek bitiş"
    }
  },
  "en": {
    "quantities": {
      "volume": "Volume",
      "mass": "Mass",
      "temperature": "Temperature",
      "gravity": "Gravity",
      "color": "Colour",
      "pressure": "Pressure",
      "time": "Duration",
      "length": "Length",
      "percent": "Percent",
      "concentration": "Concentration",
      "hardness": "Hardness",
      "co2": "CO₂ amount",
      "dose": "Dose rate",
      "ratio": "Water-to-grain ratio",
      "bitterness": "Bitterness",
      "ph": "pH"
    },
    "units": {
      "l": {
        "name": "litre",
        "symbol": "L"
      },
      "ml": {
        "name": "millilitre",
        "symbol": "mL"
      },
      "hl": {
        "name": "hectolitre",
        "symbol": "hL"
      },
      "gal_us": {
        "name": "gallon (US)",
        "symbol": "gal (US)"
      },
      "qt_us": {
        "name": "quart (US)",
        "symbol": "qt (US)"
      },
      "fl_oz_us": {
        "name": "fluid ounce (US)",
        "symbol": "fl oz (US)"
      },
      "gal_uk": {
        "name": "gallon (UK)",
        "symbol": "gal (UK)"
      },
      "qt_uk": {
        "name": "quart (UK)",
        "symbol": "qt (UK)"
      },
      "fl_oz_uk": {
        "name": "fluid ounce (UK)",
        "symbol": "fl oz (UK)"
      },
      "bbl_us": {
        "name": "barrel (US beer)",
        "symbol": "bbl (US)"
      },
      "bbl_uk": {
        "name": "barrel (UK brewer's)",
        "symbol": "bbl (UK)"
      },
      "kg": {
        "name": "kilogram",
        "symbol": "kg"
      },
      "g": {
        "name": "gram",
        "symbol": "g"
      },
      "lb": {
        "name": "pound",
        "symbol": "lb"
      },
      "oz": {
        "name": "ounce",
        "symbol": "oz"
      },
      "c": {
        "name": "degree Celsius",
        "symbol": "°C"
      },
      "f": {
        "name": "degree Fahrenheit",
        "symbol": "°F"
      },
      "sg": {
        "name": "specific gravity",
        "symbol": "SG"
      },
      "sg_x1000": {
        "name": "specific gravity (1050 form)",
        "symbol": "SG×1000"
      },
      "plato": {
        "name": "degrees Plato",
        "symbol": "°P"
      },
      "brix": {
        "name": "degrees Brix",
        "symbol": "°Bx"
      },
      "srm": {
        "name": "SRM",
        "symbol": "SRM"
      },
      "ebc": {
        "name": "EBC",
        "symbol": "EBC"
      },
      "lovibond": {
        "name": "degrees Lovibond",
        "symbol": "°L"
      },
      "bar": {
        "name": "bar",
        "symbol": "bar"
      },
      "kpa": {
        "name": "kilopascal",
        "symbol": "kPa"
      },
      "psi": {
        "name": "psi",
        "symbol": "psi"
      },
      "min": {
        "name": "minute",
        "symbol": "min"
      },
      "h": {
        "name": "hour",
        "symbol": "h"
      },
      "d": {
        "name": "day",
        "symbol": "d"
      },
      "m": {
        "name": "metre",
        "symbol": "m"
      },
      "ft": {
        "name": "foot",
        "symbol": "ft"
      },
      "pct": {
        "name": "percent",
        "symbol": "%"
      },
      "ppm": {
        "name": "mg/L (ppm)",
        "symbol": "ppm"
      },
      "mg_l": {
        "name": "milligram per litre",
        "symbol": "mg/L"
      },
      "caco3_mg_l": {
        "name": "mg/L (as CaCO₃)",
        "symbol": "mg/L CaCO₃"
      },
      "dh": {
        "name": "German degree",
        "symbol": "°dH"
      },
      "fh": {
        "name": "French degree",
        "symbol": "°fH"
      },
      "meq_l": {
        "name": "mEq/L",
        "symbol": "mEq/L"
      },
      "vol": {
        "name": "volumes CO₂",
        "symbol": "vol"
      },
      "g_l_co2": {
        "name": "g/L CO₂",
        "symbol": "g/L"
      },
      "g_l": {
        "name": "gram per litre",
        "symbol": "g/L"
      },
      "oz_gal_us": {
        "name": "ounce per US gallon",
        "symbol": "oz/gal"
      },
      "oz_gal_uk": {
        "name": "ounce per UK gallon",
        "symbol": "oz/gal (UK)"
      },
      "lb_bbl_us": {
        "name": "pound per US barrel",
        "symbol": "lb/bbl"
      },
      "l_kg": {
        "name": "litre per kilogram",
        "symbol": "L/kg"
      },
      "qt_lb": {
        "name": "quart per pound",
        "symbol": "qt/lb"
      },
      "ibu": {
        "name": "IBU",
        "symbol": "IBU"
      },
      "ph": {
        "name": "pH",
        "symbol": "pH"
      }
    },
    "fields": {
      "recipe.batch_volume_l": {
        "label": "Batch volume (into fermenter)"
      },
      "recipe.boil_volume_l": {
        "label": "Boil volume"
      },
      "recipe.boil_time_min": {
        "label": "Boil time"
      },
      "recipe.efficiency_pct": {
        "label": "Efficiency"
      },
      "equipment.trub_loss_l": {
        "label": "Trub loss"
      },
      "equipment.pre_trub_loss_l": {
        "label": "Pre-trub loss"
      },
      "equipment.altitude_m": {
        "label": "Altitude"
      },
      "equipment.hop_util_pct": {
        "label": "Hop utilization"
      },
      "equipment.whirlpool_time_min": {
        "label": "Whirlpool time"
      },
      "fermentable.amount_kg": {
        "label": "Fermentable amount"
      },
      "fermentable.yield_pct": {
        "label": "Extract yield"
      },
      "fermentable.color_srm": {
        "label": "Fermentable colour"
      },
      "fermentable.late_extract_min": {
        "label": "Late extract time"
      },
      "hop.amount_kg": {
        "label": "Hop amount"
      },
      "hop.alpha_pct": {
        "label": "Alpha acid"
      },
      "hop.time_min": {
        "label": "Hop time"
      },
      "hop.whirlpool_temp_c": {
        "label": "Whirlpool temperature"
      },
      "yeast.min_attenuation_pct": {
        "label": "Minimum attenuation"
      },
      "yeast.max_attenuation_pct": {
        "label": "Maximum attenuation"
      },
      "yeast.tolerance_abv_pct": {
        "label": "Alcohol tolerance"
      },
      "yeast.viability_pct": {
        "label": "Viability"
      },
      "mash.grain_weight_kg": {
        "label": "Grain weight"
      },
      "mash.step_temp_c": {
        "label": "Mash step temperature"
      },
      "mash.step_time_min": {
        "label": "Mash step time"
      },
      "mash.thickness_l_per_kg": {
        "label": "Water-to-grain ratio"
      },
      "measurement.sg": {
        "label": "Gravity"
      },
      "measurement.og_sg": {
        "label": "Original gravity (OG)"
      },
      "measurement.fg_sg": {
        "label": "Final gravity (FG)"
      },
      "measurement.temp_c": {
        "label": "Temperature"
      },
      "measurement.ph": {
        "label": "pH"
      },
      "target.ibu": {
        "label": "Target IBU"
      },
      "target.color_srm": {
        "label": "Target colour"
      },
      "target.mash_ph": {
        "label": "Target mash pH"
      },
      "target.co2_vol": {
        "label": "Target carbonation"
      },
      "process.keg_pressure_bar": {
        "label": "Keg pressure"
      },
      "process.priming_g_per_l": {
        "label": "Priming sugar rate"
      },
      "water.calcium_ppm": {
        "label": "Calcium"
      },
      "water.magnesium_ppm": {
        "label": "Magnesium"
      },
      "water.sodium_ppm": {
        "label": "Sodium"
      },
      "water.chloride_ppm": {
        "label": "Chloride"
      },
      "water.sulfate_ppm": {
        "label": "Sulfate"
      },
      "water.bicarbonate_ppm": {
        "label": "Bicarbonate"
      },
      "water.ph": {
        "label": "Water pH"
      },
      "tool.volume_l": {
        "label": "Volume (tool)"
      },
      "tool.mass_kg": {
        "label": "Mass (tool)"
      }
    },
    "errors": {
      "required": "{label} is required.",
      "invalid_number": "{label} must be a valid number.",
      "out_of_range": "{label} must be between {min} and {max} {unit}.",
      "unknown_field": "Unknown field: {field}."
    },
    "ui": {
      "shell.app_name": "GRISTORA",
      "shell.skip_to_content": "Skip to content",
      "shell.navigation": "Main navigation",
      "nav.home": "Home",
      "nav.recipes": "Recipes",
      "nav.batches": "Batches",
      "nav.settings": "Settings",
      "subscription.title": "Subscription",
      "subscription.access_full": "Full access",
      "subscription.access": "Access",
      "subscription.access_read_only": "Read only",
      "subscription.entry_period_end": "Period end",
      "subscription.entry_product": "Product",
      "subscription.entry_source": "Store",
      "subscription.entry_status": "Status",
      "subscription.error": "Subscription details could not be loaded.",
      "subscription.list_empty": "No subscription records.",
      "subscription.loading": "Loading subscription.",
      "subscription.plan": "Plan",
      "subscription.plan_business": "Business",
      "subscription.plan_home": "Home",
      "subscription.plan_none": "No plan",
      "subscription.reload": "Reload",
      "subscription.source": "Access source",
      "subscription.source_manual": "Granted manually",
      "subscription.source_none": "No source",
      "subscription.source_promo": "Promotion",
      "subscription.source_subscription": "Subscription",
      "subscription.source_trial": "Trial",
      "subscription.status_active": "Active",
      "subscription.status_cancelled": "Cancelled",
      "subscription.status_expired": "Expired",
      "subscription.status_grace": "Grace period",
      "subscription.status_trial": "Trial",
      "subscription.store_app_store": "App Store",
      "subscription.store_web": "Web",
      "subscription.trial_end": "Trial end",
      "subscription.valid_until": "Valid until",
      "theme.label": "Theme",
      "theme.light": "Light",
      "theme.dark": "Dark",
      "theme.high_contrast": "High contrast",
      "nav.containers": "Kegs",
      "modules.title": "Modules",
      "modules.on": "On",
      "modules.off": "Off",
      "modules.read_only": "Read only",
      "modules.loading": "Loading modules",
      "modules.empty": "No workspace yet",
      "modules.error": "Modules could not be loaded",
      "modules.error_request_id": "Request ID",
      "modules.sign_in_required": "Sign in required",
      "modules.not_member": "You are not a member of this workspace",
      "modules.upgrade_title": "The {module} module is off",
      "modules.upgrade_body": "The {module} module is off in this workspace. Turn it on or upgrade your plan to use this screen.",
      "modules.upgrade_link": "Open Settings › Modules",
      "modules.read_only_banner": "The {module} module is read only. You can view data but not change it.",
      "modules.read_only_reason": "Read only: the {module} module does not allow changes.",
      "modules.api_disabled": "The module this action needs is off in this workspace.",
      "modules.api_read_only": "The module this action needs is read only, so it cannot be changed.",
      "modules.dismiss": "Dismiss",
      "module.core": "Core",
      "module.devices": "Devices",
      "module.stock": "Stock",
      "module.production": "Production",
      "module.quality": "Quality",
      "module.cost_reports": "Cost reports",
      "module.tax_compliance": "Tax and compliance",
      "module.team": "Team",
      "containers.title": "Kegs",
      "containers.loading": "Loading kegs",
      "containers.empty": "No kegs yet",
      "containers.error": "Kegs could not be loaded",
      "containers.status_counts": "Status counts",
      "containers.events": "Event log",
      "containers.events_empty": "No events yet",
      "containers.print_labels": "Print labels",
      "containers.paper_a4": "A4",
      "containers.paper_letter": "Letter",
      "containers.module_off": "The Production module is off",
      "containers.status_clean": "Clean",
      "containers.status_filled": "Filled",
      "containers.status_out": "Out",
      "containers.status_dirty": "Dirty",
      "containers.status_maintenance": "Maintenance",
      "containers.status_retired": "Retired",
      "containers.serial": "Serial no.",
      "containers.status": "Status",
      "containers.package_type": "Package type",
      "containers.filter_all": "All",
      "containers.load_more": "Show more",
      "containers.select_one": "Select for label: {serial}",
      "containers.paper": "Paper",
      "containers.print_none": "Select at least one keg for the labels",
      "containers.print_error": "The label file could not be created",
      "containers.detail": "Keg detail",
      "containers.close_detail": "Close detail",
      "containers.col_event": "Event",
      "containers.col_note": "Note",
      "containers.col_when": "When",
      "containers.event_scan": "Scanned",
      "containers.event_status_changed": "Status changed",
      "containers.event_fill": "Filled",
      "containers.event_note": "Note added",
      "containers.retire": "Retire",
      "containers.retire_note": "Reason (optional)",
      "containers.action_error": "The action could not be completed",
      "containers.create_title": "Add kegs",
      "containers.prefix": "Serial prefix",
      "containers.count": "Count",
      "containers.create": "Add",
      "containers.package_types_empty": "Define a package type first",
      "connected_apps.title": "Connected apps",
      "connected_apps.remove": "Remove",
      "connected_apps.clear": "Remove all",
      "connected_apps.last_used": "Last used",
      "connected_apps.never_used": "Never used",
      "nav.scan": "Scan",
      "scan.title": "Scan",
      "scan.intro": "Scan a tank, lot or keg code, or type it.",
      "scan.code_label": "Code",
      "scan.code_placeholder": "Type or paste the code",
      "scan.resolve": "Open code",
      "scan.camera": "Scan with camera",
      "scan.camera_close": "Close camera",
      "scan.camera_unavailable": "Camera scanning is not available on this device. Type the code.",
      "scan.resolving": "Looking up the code",
      "scan.result_title": "Scanned record",
      "scan.kind_container": "Keg",
      "scan.kind_vessel": "Tank",
      "scan.kind_lot": "Lot",
      "scan.actions_title": "Actions",
      "scan.no_actions": "You have no actions for this record.",
      "scan.action_view": "View",
      "scan.action_change_status": "Change status",
      "scan.action_fill": "Fill",
      "scan.action_retire": "Retire",
      "scan.action_recall": "Recall",
      "scan.action_print_label": "Print label",
      "scan.detail_serial": "Serial no.",
      "scan.detail_status": "Status",
      "scan.detail_package": "Package type",
      "scan.detail_volume": "Volume",
      "scan.detail_code": "Code",
      "scan.detail_name": "Name",
      "scan.detail_capacity": "Capacity",
      "scan.detail_cleaning": "Cleaning status",
      "scan.detail_ingredient": "Ingredient",
      "scan.detail_quantity": "Quantity",
      "scan.detail_expires": "Expires",
      "scan.error_not_found": "This code was not found.",
      "scan.error_forbidden": "You have no permission for this, or the Production module is off.",
      "scan.error_generic": "The code could not be read. Try again.",
      "scan.batch_title": "Batch scan",
      "scan.batch_close": "Back to single scan",
      "scan.batch_add": "Add",
      "scan.batch_codes": "Scanned codes ({count})",
      "scan.batch_empty": "No codes yet. Scan or type the codes.",
      "scan.batch_remove": "Remove",
      "scan.batch_submit": "Apply to all",
      "scan.batch_clear": "Clear the list",
      "scan.batch_summary": "{changed} changed, {failed} failed",
      "scan.batch_result_ok": "Changed",
      "scan.batch_result_unchanged": "Already in this status",
      "scan.batch_error_not_found": "Not found",
      "scan.batch_error_not_a_container": "Not a keg",
      "scan.batch_error_container_retired": "Keg is retired",
      "scan.batch_error_other": "Could not be changed",
      "scan.new_status": "New status",
      "scan.note": "Note (optional)",
      "scan.cancel": "Cancel",
      "scan.retire_confirm": "Retire this keg?",
      "scan.action_done": "Saved",
      "scan.action_error": "The action could not be completed. Try again.",
      "scan.action_conflict": "The record changed in the meantime. Scan the code again.",
      "connected_apps.confirm_cancel": "Cancel",
      "connected_apps.confirm_clear_first": "Remove all connections?",
      "connected_apps.confirm_clear_second": "This cannot be undone. Remove all?",
      "connected_apps.confirm_continue": "Continue",
      "connected_apps.confirm_remove": "Remove",
      "connected_apps.confirm_remove_all": "Remove all",
      "connected_apps.confirm_revoke_title": "Remove this connection?",
      "connected_apps.empty_message": "Apps you connect with your account appear here.",
      "connected_apps.empty_title": "No connected apps",
      "connected_apps.error_clear": "Could not remove all connections. Try again.",
      "connected_apps.error_message": "Failed",
      "connected_apps.error_retry": "Try again.",
      "connected_apps.error_revoke": "Could not remove the app. Try again.",
      "connected_apps.error_title": "Could not load",
      "connected_apps.notice_title": "Notice",
      "boil_program.title": "Boil program",
      "boil_program.loading": "Loading the boil program",
      "boil_program.error": "The boil program could not be loaded",
      "boil_program.denied": "You cannot view the boil program",
      "boil_program.empty": "No boil additions",
      "boil_program.retry": "Try again",
      "boil_program.boil_time": "Boil time",
      "boil_program.boil_volume": "Boil volume",
      "boil_program.total_bitterness": "Total bitterness",
      "boil_program.ingredient": "Ingredient",
      "boil_program.amount": "Amount",
      "boil_program.alpha": "Alpha",
      "boil_program.use": "Use",
      "boil_program.time": "Time",
      "boil_program.temperature": "Temperature",
      "boil_program.minute_unit": "min",
      "boil_program.volume_unit": "L",
      "boil_program.mass_unit": "g",
      "boil_program.bitterness_unit": "IBU",
      "boil_program.temperature_unit": "°C",
      "boil_program.unknown": "Unknown",
      "boil_program.no_value": "Not available",
      "boil_program.usage_boil": "Boil",
      "boil_program.usage_dry_hop": "Dry hop",
      "boil_program.usage_mash": "Mash",
      "boil_program.usage_first_wort": "First wort",
      "boil_program.usage_whirlpool": "Whirlpool",
      "paper_transfer.title": "Paper transfer",
      "paper_transfer.loading": "Loading steps",
      "paper_transfer.error": "The steps could not be loaded",
      "paper_transfer.denied": "You cannot view the batch steps",
      "paper_transfer.empty": "No steps",
      "paper_transfer.retry": "Try again",
      "paper_transfer.step": "Step",
      "paper_transfer.planned": "Planned",
      "paper_transfer.started": "Started",
      "paper_transfer.ended": "Ended",
      "paper_transfer.status": "Status",
      "paper_transfer.save": "Save",
      "paper_transfer.read_only": "Read only",
      "paper_transfer.action_error": "The step could not be saved",
      "paper_transfer.stale": "The record changed. Reload the steps.",
      "paper_transfer.invalid_range": "The end cannot be before the start",
      "paper_transfer.unknown_status": "Unknown",
      "paper_transfer.status_pending": "Pending",
      "paper_transfer.status_running": "Running",
      "paper_transfer.status_done": "Done",
      "paper_transfer.status_skipped": "Skipped",
      "mash_profiles.title": "Mash",
      "mash_profiles.profiles": "Mash profiles",
      "mash_profiles.new_profile": "New profile",
      "mash_profiles.loading": "Loading mash profiles",
      "mash_profiles.empty": "No mash profiles",
      "mash_profiles.error": "The mash request failed",
      "mash_profiles.retry": "Try again",
      "mash_profiles.load_more": "Load more",
      "mash_profiles.name": "Name",
      "mash_profiles.notes": "Notes",
      "mash_profiles.biab": "Brew in a bag",
      "mash_profiles.grain_temperature": "Grain temperature",
      "mash_profiles.sparge_temperature": "Sparge temperature",
      "mash_profiles.target_ph": "Target pH",
      "mash_profiles.steps": "Steps",
      "mash_profiles.add_step": "Add step",
      "mash_profiles.remove_step": "Remove step",
      "mash_profiles.move_step_up": "Move step up",
      "mash_profiles.move_step_down": "Move step down",
      "mash_profiles.step_name": "Step name",
      "mash_profiles.kind": "Kind",
      "mash_profiles.kind_infusion": "Infusion",
      "mash_profiles.kind_decoction": "Decoction",
      "mash_profiles.kind_temperature": "Temperature",
      "mash_profiles.temperature": "Temperature",
      "mash_profiles.duration": "Duration",
      "mash_profiles.ramp": "Ramp",
      "mash_profiles.infusion_volume": "Infusion volume",
      "mash_profiles.infusion_temperature": "Infusion temperature",
      "mash_profiles.save": "Save",
      "mash_profiles.saving": "Saving",
      "mash_profiles.delete": "Delete",
      "mash_profiles.deleting": "Deleting",
      "mash_profiles.edit": "Edit",
      "mash_profiles.cancel": "Cancel",
      "mash_profiles.read_only": "Read only",
      "batch_deviations.title": "Batch deviations",
      "batch_deviations.loading": "Loading planned and actual amounts",
      "batch_deviations.empty": "No deviations",
      "batch_deviations.error": "The amounts could not be loaded",
      "batch_deviations.denied": "You cannot view the amounts",
      "batch_deviations.retry": "Try again",
      "batch_deviations.previous": "Previous",
      "batch_deviations.next": "Next",
      "batch_deviations.ingredient": "Ingredient",
      "batch_deviations.planned": "Planned",
      "batch_deviations.actual": "Actual",
      "batch_deviations.deviation": "Deviation",
      "batch_deviations.notes": "Notes",
      "batch_deviations.unknown": "Unknown",
      "batch_deviations.amount_unit": "kg",
      "batch_deviations.unspecified_amount_unit": "units",
      "batch_deviations.percent_unit": "%",
      "lot_traceability.title": "Lot traceability",
      "lot_traceability.lot": "Lot",
      "lot_traceability.loading": "Loading lot links",
      "lot_traceability.empty": "No containers belong to this lot",
      "lot_traceability.error": "The lot links could not be loaded",
      "lot_traceability.denied": "You cannot view lot traceability",
      "lot_traceability.retry": "Try again",
      "lot_traceability.previous": "Previous",
      "lot_traceability.next": "Next",
      "lot_traceability.serial": "Serial no.",
      "lot_traceability.package_type": "Package type",
      "lot_traceability.status": "Status",
      "lot_traceability.volume": "Volume",
      "lot_traceability.filled_at": "Filled at",
      "lot_traceability.note": "Note",
      "lot_traceability.unknown": "Unknown",
      "lot_traceability.volume_unit": "L",
      "how_calculated.title": "How calculated",
      "how_calculated.version": "Version {number}",
      "how_calculated.loading": "Loading the server result",
      "how_calculated.unavailable": "No calculation result",
      "how_calculated.error": "The calculation result could not be loaded",
      "how_calculated.denied": "You cannot view the calculation result",
      "how_calculated.retry": "Try again",
      "how_calculated.batch_volume": "Batch volume",
      "how_calculated.boil_time": "Boil time",
      "how_calculated.efficiency": "Efficiency",
      "how_calculated.server_result": "Server result",
      "how_calculated.source": "Source",
      "how_calculated.engine_version": "Calculation engine version",
      "how_calculated.result_og": "OG",
      "how_calculated.result_fg": "FG",
      "how_calculated.result_abv": "ABV",
      "how_calculated.result_ibu": "IBU",
      "how_calculated.result_color": "Colour",
      "how_calculated.result_honey": "Honey content",
      "how_calculated.result_cells": "Estimated cells",
      "how_calculated.volume_unit": "L",
      "how_calculated.time_unit": "min",
      "how_calculated.percent_unit": "%",
      "alternative_recipe.title": "New alternative drink",
      "alternative_recipe.description": "Create a server-validated mead, cider or seltzer draft.",
      "alternative_recipe.name": "Name",
      "alternative_recipe.kind": "Kind",
      "alternative_recipe.kind_mead": "Mead",
      "alternative_recipe.kind_cider": "Cider",
      "alternative_recipe.kind_seltzer": "Seltzer",
      "alternative_recipe.batch_volume": "Batch volume (L)",
      "alternative_recipe.target_gravity": "Target original gravity",
      "alternative_recipe.efficiency": "Efficiency (%)",
      "alternative_recipe.create": "Create recipe",
      "alternative_recipe.creating": "Creating",
      "alternative_recipe.invalid_form": "Enter a valid name and amounts.",
      "alternative_recipe.denied": "You cannot create recipes.",
      "alternative_recipe.read_only": "This workspace is read only.",
      "alternative_recipe.error": "The recipe could not be created.",
      "alternative_recipe.created": "Recipe created.",
      "shared_device.title": "Shared device user",
      "shared_device.select_member": "Select a user",
      "shared_device.pin": "Six-digit PIN",
      "shared_device.unlock": "Unlock",
      "shared_device.unlocking": "Unlocking",
      "shared_device.loading": "Loading users",
      "shared_device.empty": "No users for this device",
      "shared_device.load_error": "The users could not be loaded",
      "shared_device.retry": "Try again",
      "shared_device.invalid_pin": "Enter a valid user and six-digit PIN.",
      "shared_device.locked": "Too many attempts. Try again later.",
      "shared_device.denied": "You cannot switch users on this device.",
      "shared_device.error": "The user could not be switched.",
      "invitation.title": "Invite user",
      "invitation.email": "Email",
      "invitation.role": "Role",
      "invitation.scope": "Scope",
      "invitation.workspace_scope": "Workspace",
      "invitation.send": "Send invitation",
      "invitation.sending": "Sending",
      "invitation.pending_title": "Pending invitations",
      "invitation.no_invitations": "No pending invitations",
      "invitation.invitation": "{role} until {expires}",
      "invitation.revoke": "Revoke",
      "invitation.revoking": "Revoking",
      "invitation.loading": "Loading invitations",
      "invitation.empty_roles": "No role is available",
      "invitation.load_error": "The invitations could not be loaded",
      "invitation.retry": "Try again",
      "invitation.invalid_email": "Enter a valid email and role.",
      "invitation.denied": "You cannot manage users.",
      "invitation.step_up": "Verify your identity again.",
      "invitation.error": "The request failed.",
      "invitation.sent": "Invitation sent.",
      "invitation.sent_no_mail": "Invitation created, but mail was not sent.",
      "invitation.revoked": "Invitation revoked.",
      "invitation.read_only": "This workspace is read only.",
      "recipe_wizard.title": "New recipe",
      "recipe_wizard.description": "Create a blank recipe.",
      "recipe_wizard.form": "Recipe wizard",
      "recipe_wizard.progress": "Recipe steps",
      "recipe_wizard.step_kind": "Type and method",
      "recipe_wizard.step_equipment": "Equipment",
      "recipe_wizard.step_style": "Style",
      "recipe_wizard.step_targets": "Targets",
      "recipe_wizard.step_review": "Review",
      "recipe_wizard.kind_label": "Type and method",
      "recipe_wizard.kind_description": "Select a supported recipe kind.",
      "recipe_wizard.kind_all_grain": "All grain",
      "recipe_wizard.kind_extract": "Extract",
      "recipe_wizard.kind_partial_mash": "Partial mash",
      "recipe_wizard.kind_cider": "Cider",
      "recipe_wizard.kind_mead": "Mead",
      "recipe_wizard.kind_wine": "Wine",
      "recipe_wizard.kind_seltzer": "Seltzer",
      "recipe_wizard.equipment_label": "Equipment profile",
      "recipe_wizard.no_equipment": "No equipment profiles are available.",
      "recipe_wizard.style_guide_label": "Style guide",
      "recipe_wizard.style_label": "Style",
      "recipe_wizard.batch_volume_label": "Batch volume",
      "recipe_wizard.bitterness_label": "Bitterness",
      "recipe_wizard.color_label": "Color",
      "recipe_wizard.no_style_guides": "No style guides are available.",
      "recipe_wizard.no_styles": "No styles are available.",
      "recipe_wizard.select_placeholder": "Select an option",
      "recipe_wizard.targets_description": "Set supported recipe targets.",
      "recipe_wizard.original_gravity_label": "Original gravity",
      "recipe_wizard.name_label": "Recipe name",
      "recipe_wizard.review_empty_value": "Not set",
      "recipe_wizard.loading": "Loading recipe options.",
      "recipe_wizard.load_error_title": "Recipe options could not be loaded.",
      "recipe_wizard.load_error_description": "Try again.",
      "recipe_wizard.retry": "Retry",
      "recipe_wizard.cancel": "Cancel",
      "recipe_wizard.back": "Back",
      "recipe_wizard.next": "Next",
      "recipe_wizard.create_draft": "Create draft",
      "recipe_wizard.error_kind_required": "Select a type and method.",
      "recipe_wizard.error_equipment_required": "Select equipment.",
      "recipe_wizard.error_style_guide_required": "Select a style guide.",
      "recipe_wizard.error_style_required": "Select a style.",
      "recipe_wizard.error_target_invalid": "Enter valid target values.",
      "recipe_wizard.error_name_required": "Enter a recipe name.",
      "recipe_draft.create_title": "Create recipe",
      "recipe_draft.edit_title": "Edit draft",
      "recipe_draft.recipe_name": "Recipe name",
      "recipe_draft.recipe_notes": "Recipe notes",
      "recipe_draft.folder_id": "Folder ID",
      "recipe_draft.tag_ids": "Tag IDs",
      "recipe_draft.version_heading": "Draft details",
      "recipe_draft.kind": "Recipe kind",
      "recipe_draft.style_id": "Style ID",
      "recipe_draft.equipment_id": "Equipment ID",
      "recipe_draft.batch_volume": "Batch volume",
      "recipe_draft.boil_volume": "Boil volume",
      "recipe_draft.boil_time": "Boil time",
      "recipe_draft.efficiency": "Efficiency",
      "recipe_draft.target_og": "Target OG",
      "recipe_draft.target_fg": "Target FG",
      "recipe_draft.target_ibu": "Target IBU",
      "recipe_draft.target_srm": "Target SRM",
      "recipe_draft.target_abv": "Target ABV",
      "recipe_draft.target_co2": "Target CO2",
      "recipe_draft.change_note": "Change note",
      "recipe_draft.save": "Save",
      "recipe_draft.saving": "Saving",
      "recipe_draft.saved": "Saved",
      "recipe_draft.cancel": "Cancel",
      "recipe_draft.calculate": "Calculate",
      "recipe_draft.calculating": "Calculating",
      "recipe_draft.calculation_complete": "Calculation complete",
      "recipe_draft.name_required": "Recipe name is required",
      "recipe_draft.name_too_long": "Recipe name is too long",
      "recipe_draft.number_invalid": "Enter a valid number",
      "recipe_draft.validation_failed": "The server rejected the values",
      "recipe_draft.save_failed": "Could not save",
      "recipe_draft.permission_denied": "Permission denied",
      "recipe_draft.module_read_only": "This module is read only",
      "recipe_draft.module_disabled": "This module is disabled",
      "recipe_draft.access_unknown": "Write access is not available",
      "recipe_draft.conflict": "The draft changed elsewhere",
      "recipe_draft.reapply_changes": "Reapply my changes",
      "recipe_draft.discard_changes": "Use server version",
      "recipe_draft.calculation_failed": "Could not calculate",
      "recipe_reader.loading": "Loading recipe.",
      "recipe_reader.loading_version": "Loading version.",
      "recipe_reader.load_error": "Recipe could not be loaded.",
      "recipe_reader.stale_workspace": "Changing workspace.",
      "recipe_reader.cancelled": "Loading cancelled.",
      "recipe_reader.empty": "No recipe versions.",
      "recipe_reader.retry": "Retry",
      "recipe_reader.cancel": "Cancel",
      "recipe_reader.version_select": "Version",
      "recipe_reader.version": "Version {number}",
      "recipe_reader.status_approved": "Published",
      "recipe_reader.status_draft": "Draft",
      "recipe_reader.recipe_kind": "Kind",
      "recipe_reader.kind_unknown": "Unknown kind",
      "recipe_reader.batch_volume": "Batch volume (L)",
      "recipe_reader.boil_time": "Boil time (min)",
      "recipe_reader.efficiency": "Efficiency (%)",
      "recipe_reader.change_note": "Change note",
      "recipe_reader.summary": "Server summary",
      "recipe_reader.original_gravity": "Original gravity",
      "recipe_reader.final_gravity": "Final gravity",
      "recipe_reader.bitterness": "Bitterness (IBU)",
      "recipe_reader.color": "Color (SRM)",
      "recipe_reader.alcohol": "Alcohol (%)",
      "recipe_reader.ingredients": "Ingredients",
      "recipe_reader.fermentables": "Fermentables",
      "recipe_reader.hops": "Hops",
      "recipe_reader.yeasts": "Yeasts",
      "recipe_reader.miscs": "Miscs",
      "recipe_reader.water_additions": "Water additions",
      "recipe_reader.amount_kg": "Amount (kg)",
      "recipe_reader.amount": "Amount",
      "recipe_reader.usage": "Usage",
      "recipe_reader.usage_unknown": "Unknown usage",
      "recipe_reader.yield_percent": "Yield (%)",
      "recipe_reader.color_srm": "Color (SRM)",
      "recipe_reader.alpha_percent": "Alpha (%)",
      "recipe_reader.time_minutes": "Time (min)",
      "recipe_reader.packs": "Packs",
      "recipe_reader.liquid_amount": "Amount (L)",
      "recipe_reader.water_agent": "Agent",
      "recipe_reader.stage": "Stage",
      "recipe_reader.water_stage_mash": "Mash",
      "recipe_reader.water_stage_unknown": "Unknown stage",
      "recipe_reader.unnamed_ingredient": "Unnamed ingredient",
      "recipe_reader.no_ingredients": "No ingredients.",
      "recipe_reader.number_locale": "en-US",
      "fermentation.title": "Fermentation readings",
      "fermentation.loading": "Loading readings.",
      "fermentation.error": "Readings could not be loaded.",
      "fermentation.empty": "No readings.",
      "fermentation.retry": "Retry",
      "fermentation.date": "Date",
      "fermentation.measurement": "Measurement",
      "fermentation.value": "Value",
      "fermentation.source": "Source",
      "fermentation.table_region_label": "Fermentation readings table",
      "fermentation.load_more": "Load more",
      "fermentation.type_label": "Measurement type",
      "fermentation.value_label": "Reading",
      "fermentation.date_label": "Measured at",
      "fermentation.source_label": "Reading source",
      "fermentation.submit": "Add reading",
      "fermentation.submit_error": "Reading could not be saved.",
      "fermentation.read_only": "This workspace is read-only.",
      "fermentation.module_disabled": "This module is unavailable.",
      "fermentation.module_loading": "Checking module access.",
      "fermentation.kind_sg": "Specific gravity",
      "fermentation.kind_temp_c": "Temperature",
      "fermentation.kind_ph": "pH",
      "fermentation.source_manual": "Manual",
      "fermentation.source_paper": "Paper",
      "fermentation.source_device": "Device",
      "production_board.title": "Production board",
      "production_board.limitation": "Vessel-to-batch links are unavailable, so the verified lists stay separate.",
      "production_board.vessels": "Vessels",
      "production_board.batches": "Batches",
      "production_board.loading": "Loading",
      "production_board.error": "Could not load data.",
      "production_board.denied": "Access denied.",
      "production_board.empty_vessels": "No vessels.",
      "production_board.empty_batches": "No batches.",
      "production_board.retry": "Retry",
      "production_board.more": "Load more",
      "production_board.cleaning_status": "Recorded cleaning status:",
      "production_board.unknown_status": "Unknown",
      "production_board.batch_stage_planned": "Planned",
      "production_board.batch_stage_brewing": "Brewing",
      "production_board.batch_stage_fermenting": "Fermenting",
      "production_board.batch_stage_conditioning": "Conditioning",
      "production_board.batch_stage_packaging": "Packaging",
      "production_board.batch_stage_completed": "Completed",
      "production_board.batch_stage_cancelled": "Cancelled",
      "production_board.cleaning_status_clean": "Clean",
      "production_board.cleaning_status_needs_clean": "Needs cleaning",
      "inventory.inventory": "Inventory",
      "inventory.lots": "Lots",
      "inventory.ingredients": "Ingredients",
      "inventory.ingredient_detail": "Ingredient detail",
      "inventory.loading": "Loading",
      "inventory.empty": "Empty",
      "inventory.error": "Error",
      "inventory.unavailable": "Unavailable",
      "inventory.denied": "Access denied",
      "inventory.retry": "Retry",
      "inventory.all": "All",
      "inventory.unknown": "Unknown",
      "inventory.kind_fermentable": "Malt",
      "inventory.kind_hop": "Hops",
      "inventory.kind_yeast": "Yeast",
      "inventory.kind_misc": "Other",
      "inventory.source_library": "Shared",
      "inventory.source_user": "Custom",
      "inventory.negative_stock": "Negative stock",
      "inventory.search": "Search",
      "inventory.ingredient_id": "Ingredient ID",
      "inventory.negative_only": "Negative only",
      "inventory.kind": "Kind",
      "inventory.source": "Source",
      "inventory.updated_since": "Updated since",
      "inventory.invalid_date": "Invalid date",
      "inventory.include_deleted": "Include deleted",
      "inventory.sort": "Sort",
      "inventory.ascending": "Ascending",
      "inventory.descending": "Descending",
      "inventory.limit": "Limit",
      "inventory.apply": "Apply",
      "inventory.next": "Next",
      "inventory.previous": "Previous",
      "inventory.name": "Name",
      "inventory.quantity": "Quantity",
      "inventory.unit": "Unit",
      "inventory.lot_code": "Lot code",
      "inventory.manufacturer": "Manufacturer",
      "inventory.origin": "Origin",
      "inventory.notes": "Notes",
      "inventory.select_ingredient": "Select ingredient",
      "inventory.yes": "Yes",
      "inventory.no": "No",
      "inventory.detail_color_srm": "Color (SRM)",
      "inventory.detail_diastatic_power_lintner": "Diastatic power (Lintner)",
      "inventory.detail_grain_type": "Grain type",
      "inventory.detail_ibu_l_per_kg": "IBU (L/kg)",
      "inventory.detail_max_in_batch_pct": "Maximum in batch (%)",
      "inventory.detail_moisture_pct": "Moisture (%)",
      "inventory.detail_not_fermentable": "Not fermentable",
      "inventory.detail_protein_pct": "Protein (%)",
      "inventory.detail_yield_pct": "Yield (%)",
      "inventory.detail_alpha_pct": "Alpha acid (%)",
      "inventory.detail_beta_pct": "Beta acid (%)",
      "inventory.detail_form": "Form",
      "inventory.detail_hsi_pct": "HSI (%)",
      "inventory.detail_default_usage": "Default usage",
      "inventory.detail_is_liquid": "Liquid",
      "inventory.detail_misc_kind": "Misc kind",
      "inventory.detail_cells_per_ml_billion": "Cells (billion/mL)",
      "inventory.detail_dry_pitch_rate_g_per_hl": "Dry pitch rate (g/hL)",
      "inventory.detail_flocculation": "Flocculation",
      "inventory.detail_max_attenuation_pct": "Maximum attenuation (%)",
      "inventory.detail_max_temp_c": "Maximum temperature (°C)",
      "inventory.detail_min_attenuation_pct": "Minimum attenuation (%)",
      "inventory.detail_min_temp_c": "Minimum temperature (°C)",
      "inventory.detail_tolerance_abv_pct": "Alcohol tolerance (%)",
      "inventory.detail_total_cells_billion": "Total cells (billion)",
      "stock_receiving.title": "Stock receiving",
      "stock_receiving.receipt_title": "Receive stock",
      "stock_receiving.count_title": "Count stock",
      "stock_receiving.ingredient": "Ingredient",
      "stock_receiving.select_ingredient": "Select ingredient",
      "stock_receiving.quantity": "Quantity",
      "stock_receiving.unit": "Unit",
      "stock_receiving.unit_kg": "Kilograms",
      "stock_receiving.unit_l": "Litres",
      "stock_receiving.unit_count": "Items",
      "stock_receiving.lot_code": "Lot code",
      "stock_receiving.stock_lot": "Stock lot",
      "stock_receiving.select_lot": "Select lot",
      "stock_receiving.lot_option": "{ingredient} / {lot}",
      "stock_receiving.current_stock": "Server quantity: {quantity} {unit}",
      "stock_receiving.receive": "Receive stock",
      "stock_receiving.count": "Record count",
      "stock_receiving.retry": "Retry",
      "stock_receiving.loading": "Loading stock",
      "stock_receiving.load_error": "Stock load failed",
      "stock_receiving.no_lots": "No stock lots",
      "stock_receiving.no_ingredients": "No ingredients available",
      "stock_receiving.denied": "Access denied",
      "stock_receiving.read_only": "Read only",
      "stock_receiving.stale_workspace": "Workspace is stale",
      "stock_receiving.change_workspace": "Change workspace",
      "stock_receiving.conflict": "Stock changed; retry",
      "stock_receiving.already_committed": "The operation may already be recorded",
      "stock_receiving.refresh": "Refresh stock",
      "stock_receiving.new_operation": "Start a new operation",
      "stock_receiving.validation": "The server rejected the input",
      "stock_receiving.validation_issue": "Server quantity error",
      "stock_receiving.invalid_quantity": "Enter a valid quantity",
      "stock_receiving.error": "Request failed",
      "stock_receiving.submitting": "Saving stock",
      "stock_receiving.completed": "Stock saved",
      "stock_receiving.receipt_result": "Received into {lot}",
      "stock_receiving.count_result": "Server movement: {quantity}",
      "stock_receiving.negative_stock": "{ingredient} is below zero: {quantity}",
      "search.title": "Search",
      "search.query": "Query",
      "search.category": "Category",
      "search.all": "All",
      "search.category_recipe": "Recipes",
      "search.category_batch": "Batches",
      "search.category_ingredient": "Ingredients",
      "search.category_stock": "Stock",
      "search.initial": "Enter a query",
      "search.loading": "Loading",
      "search.empty": "No results",
      "search.results": "Results",
      "search.forbidden": "Search access denied",
      "search.error": "Search failed",
      "search.retry": "Retry",
      "search.query_too_long": "Query is too long",
      "style_comparison.title": "Style guide comparison",
      "style_comparison.first_guide": "First guide",
      "style_comparison.second_guide": "Second guide",
      "style_comparison.first_style": "First style",
      "style_comparison.second_style": "Second style",
      "style_comparison.choose_guide": "Choose guide",
      "style_comparison.choose_style": "Choose style",
      "style_comparison.loading": "Loading",
      "style_comparison.empty_guides": "No style guides",
      "style_comparison.empty_styles": "No styles in this guide",
      "style_comparison.unavailable_values": "Recipe values are unavailable.",
      "style_comparison.error": "Request failed",
      "style_comparison.access": "Access denied",
      "style_comparison.retry": "Retry",
      "style_comparison.metric": "Metric",
      "style_comparison.recipe": "Recipe",
      "style_comparison.table": "Style range table",
      "style_comparison.missing": "Unavailable",
      "style_comparison.metric_og": "OG",
      "style_comparison.metric_fg": "FG",
      "style_comparison.metric_ibu": "IBU",
      "style_comparison.metric_color": "Color",
      "style_comparison.metric_abv": "ABV",
      "style_comparison.metric_co2": "CO₂",
      "start_batch.title": "Start batch",
      "start_batch.version": "Version",
      "start_batch.version_number": "Version {number}",
      "start_batch.name": "Name",
      "start_batch.planned_date": "Date",
      "start_batch.target_volume": "Volume",
      "start_batch.invalid_volume": "Invalid volume",
      "start_batch.create": "Create",
      "start_batch.retry": "Retry",
      "start_batch.loading": "Loading",
      "start_batch.empty": "No approved versions",
      "start_batch.load_error": "Load failed",
      "start_batch.denied": "Denied",
      "start_batch.read_only": "Read only",
      "start_batch.conflict": "Conflict",
      "start_batch.work_committed": "Find the created batch before you retry.",
      "start_batch.error": "Error",
      "start_batch.submitting": "Submitting",
      "start_batch.created": "Created",
      "water_profiles.title": "Water profiles",
      "water_profiles.source": "Source",
      "water_profiles.target": "Target",
      "water_profiles.loading": "Loading water profiles.",
      "water_profiles.load_error": "Water profiles could not be loaded.",
      "water_profiles.empty": "No water profiles.",
      "water_profiles.retry": "Retry",
      "water_profiles.denied": "You do not have permission to view water profiles.",
      "water_profiles.read_only": "Water profiles are read-only in this workspace.",
      "water_profiles.stale": "The workspace changed. Reload the profiles.",
      "water_profiles.change_workspace": "Choose another workspace",
      "water_profiles.name": "Profile name",
      "water_profiles.kind": "Profile kind",
      "water_profiles.calcium": "Calcium (mg/L)",
      "water_profiles.magnesium": "Magnesium (mg/L)",
      "water_profiles.sodium": "Sodium (mg/L)",
      "water_profiles.chloride": "Chloride (mg/L)",
      "water_profiles.sulfate": "Sulfate (mg/L)",
      "water_profiles.bicarbonate": "Bicarbonate (mg/L)",
      "water_profiles.alkalinity": "Alkalinity (mg/L)",
      "water_profiles.ph": "pH",
      "water_profiles.source_document": "Source document",
      "water_profiles.notes": "Notes",
      "water_profiles.create": "Create profile",
      "water_profiles.edit": "Edit",
      "water_profiles.cancel": "Cancel",
      "water_profiles.save": "Save profile",
      "water_profiles.select": "Select",
      "water_profiles.validation": "Check the profile values.",
      "water_profiles.invalid_values": "Enter valid values.",
      "water_profiles.stale_save": "The profile changed. Reload it before saving.",
      "water_profiles.conflict": "The profile could not be saved because another update completed.",
      "water_profiles.in_progress": "A request for this profile is still in progress.",
      "water_profiles.idempotency_conflict": "The retry does not match the first request.",
      "water_profiles.error": "The profile could not be saved.",
      "water_profiles.saved": "Water profile saved.",
      "equipment.title": "Equipment",
      "equipment.subtitle": "Manage brew house profiles.",
      "equipment.wizard_title": "New equipment",
      "equipment.open_wizard": "Create with wizard",
      "equipment.loading": "Loading equipment.",
      "equipment.error": "Equipment could not be loaded.",
      "equipment.empty": "No equipment profiles.",
      "equipment.retry": "Retry",
      "equipment.default_label": "Default",
      "equipment.batch_volume": "Batch volume (L)",
      "equipment.kettle_volume": "Kettle volume (L)",
      "equipment.efficiency": "Efficiency (%)",
      "equipment.method": "Method",
      "equipment.name": "Name",
      "equipment.all_grain": "All grain",
      "equipment.biab": "BIAB",
      "equipment.extract": "Extract",
      "equipment.create": "Create equipment",
      "equipment.cancel": "Cancel",
      "equipment.created": "Equipment created.",
      "equipment.close": "Close",
      "equipment.invalid_fields": "Enter valid values for the required fields.",
      "equipment.field_invalid": "Please enter a valid value.",
      "batches.title": "Batches",
      "batches.loading": "Loading batches.",
      "batches.error": "Batches could not be loaded.",
      "batches.empty": "No batches.",
      "batches.retry": "Retry",
      "batches.load_more": "Load more",
      "batches.search": "Search batches",
      "batches.stage": "Stage",
      "batches.all_stages": "All stages",
      "batches.summary": "Summary",
      "batches.close": "Close",
      "batches.planned": "Planned",
      "batches.brewing": "Brewing",
      "batches.fermenting": "Fermenting",
      "batches.conditioning": "Conditioning",
      "batches.packaging": "Packaging",
      "batches.completed": "Completed",
      "batches.cancelled": "Cancelled",
      "batches.volume": "Volume",
      "batches.planned_volume": "Planned volume",
      "batches.actual_volume": "Actual volume",
      "batches.steps_done": "Steps done",
      "batches.open_brew_day": "Open brew day",
      "batches.back_to_summary": "Back to summary",
      "batches.batch_name": "Batch",
      "batches.brew_day_title": "Brew day",
      "batches.brew_day_active_step": "Active step",
      "batches.brew_day_steps": "Brew day steps",
      "batches.brew_day_loading": "Loading brew day.",
      "batches.brew_day_load_error": "Brew day could not be loaded.",
      "batches.brew_day_retry": "Retry",
      "batches.brew_day_empty": "No brew day steps are available.",
      "batches.brew_day_status_pending": "Pending",
      "batches.brew_day_status_running": "In progress",
      "batches.brew_day_status_done": "Done",
      "batches.brew_day_status_skipped": "Skipped",
      "batches.brew_day_unknown_status": "Unknown status",
      "batches.brew_day_start": "Start step",
      "batches.brew_day_finish": "Finish step",
      "batches.brew_day_read_only": "Recording is unavailable for this batch.",
      "batches.brew_day_action_error": "The step could not be updated.",
      "batches.brew_day_stale_action": "This step changed. Reload the brew day before you try again.",
      "batches.brew_day_package_created": "Brew day package {version}",
      "batches.brew_day_package_error": "The brew day package could not be loaded.",
      "batches.brew_day_actual_start": "Actual start",
      "batches.brew_day_actual_end": "Actual finish"
    }
  }
};

/** SG → °Plato (formuller/01 §1.1). */
export function sgToPlato(sg: number): number {
  return 135.997 * sg ** 3 - 630.272 * sg ** 2 + 1111.14 * sg - 616.868;
}
/** °Plato → SG (formuller/01 §1.2). */
export function platoToSg(p: number): number {
  return 1 + p / (258.6 - (p / 258.6) * 227.1);
}
/** SG → °Brix (formuller/01 §1.3). */
export function sgToBrix(sg: number): number {
  return ((182.4601 * sg - 775.6821) * sg + 1262.7794) * sg - 669.5622;
}
/** °Brix → SG (formuller/01 §1.3; paydadaki 258.2 BeerSmith'te böyledir). */
export function brixToSg(bx: number): number {
  return 1 + bx / (258.6 - (bx / 258.2) * 227.1);
}

/** Birimdeki değeri büyüklüğün SI birimine çevirir. */
export function toSi(unit: UnitId, value: number): number {
  const u = UNITS[unit];
  if (u.nonlinear === "plato") return platoToSg(value);
  if (u.nonlinear === "brix") return brixToSg(value);
  return ((value + u.pre) * u.mul) / u.div + u.post;
}

/** SI değerini birime çevirir. */
export function fromSi(unit: UnitId, si: number): number {
  const u = UNITS[unit];
  if (u.nonlinear === "plato") return sgToPlato(si);
  if (u.nonlinear === "brix") return sgToBrix(si);
  return ((si - u.post) * u.div) / u.mul - u.pre;
}

/** Aynı büyüklükteki iki birim arasında çevirir; farklı büyüklükte hata fırlatır. */
export function convert(from: UnitId, to: UnitId, value: number): number {
  if (UNITS[from].quantity !== UNITS[to].quantity) {
    throw new Error(`incompatible units: ${from} -> ${to}`);
  }
  return fromSi(to, toSi(from, value));
}

/** Alanın sınırları; mode verilirse ev veya işletme sınırı uygulanır. */
export function limitsFor(key: FieldKey, mode?: Mode): FieldLimits {
  const f = FIELDS[key];
  const m = mode ? f.modes[mode] : undefined;
  return { min: m?.min ?? f.min, max: m?.max ?? f.max };
}

/** SI değerini alanın sınırlarına göre denetler; geçerliyse null. */
export function validateField(key: FieldKey, value: number, mode?: Mode): FieldErrorCode | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return "invalid_number";
  const { min, max } = limitsFor(key, mode);
  return value < min || value > max ? "out_of_range" : null;
}

function plain(x: number): string {
  return String(Number(x.toPrecision(6)));
}

/** Hata kodunun kullanıcı metni. displayUnit verilirse sınırlar o birimde yazılır. */
export function errorMessage(
  locale: Locale,
  key: FieldKey,
  code: FieldErrorCode,
  options: { mode?: Mode; displayUnit?: UnitId } = {},
): string {
  const t = TEXTS[locale];
  const { min, max } = limitsFor(key, options.mode);
  const unit = options.displayUnit ?? FIELDS[key].unit;
  const lo = fromSi(unit, min);
  const hi = fromSi(unit, max);
  return t.errors[code]
    .replace("{label}", t.fields[key].label)
    .replace("{min}", plain(Math.min(lo, hi)))
    .replace("{max}", plain(Math.max(lo, hi)))
    .replace("{unit}", t.units[unit].symbol);
}

