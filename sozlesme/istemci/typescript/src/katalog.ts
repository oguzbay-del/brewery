// Bu dosya sozlesme/katalog/uret.py ile katalog.json'dan üretilir; elle düzenlenmez.
// Alan sınırları yalnız kullanıcıya erken uyarı içindir; asıl doğrulama sunucudadır (ADR-0008 madde 7).

export type Locale = "tr" | "en";
export type Mode = "home" | "brewery";
export type QuantityId = "volume" | "mass" | "temperature" | "gravity" | "color" | "pressure" | "time" | "length" | "percent" | "concentration" | "hardness" | "co2" | "dose" | "ratio" | "bitterness" | "ph";
export type UnitId = "l" | "ml" | "hl" | "gal_us" | "qt_us" | "fl_oz_us" | "gal_uk" | "qt_uk" | "fl_oz_uk" | "bbl_us" | "bbl_uk" | "kg" | "g" | "lb" | "oz" | "c" | "f" | "sg" | "sg_x1000" | "plato" | "brix" | "srm" | "ebc" | "lovibond" | "bar" | "kpa" | "psi" | "min" | "h" | "d" | "m" | "ft" | "pct" | "ppm" | "mg_l" | "caco3_mg_l" | "dh" | "fh" | "meq_l" | "vol" | "g_l_co2" | "g_l" | "oz_gal_us" | "oz_gal_uk" | "lb_bbl_us" | "l_kg" | "qt_lb" | "ibu" | "ph";
export type FieldKey = "recipe.batch_volume_l" | "recipe.boil_volume_l" | "recipe.boil_time_min" | "recipe.efficiency_pct" | "equipment.trub_loss_l" | "equipment.pre_trub_loss_l" | "equipment.altitude_m" | "equipment.hop_util_pct" | "equipment.whirlpool_time_min" | "fermentable.amount_kg" | "fermentable.yield_pct" | "fermentable.color_srm" | "fermentable.late_extract_min" | "hop.amount_kg" | "hop.alpha_pct" | "hop.time_min" | "hop.whirlpool_temp_c" | "yeast.min_attenuation_pct" | "yeast.max_attenuation_pct" | "yeast.tolerance_abv_pct" | "yeast.viability_pct" | "mash.grain_weight_kg" | "mash.step_temp_c" | "mash.step_time_min" | "mash.thickness_l_per_kg" | "measurement.sg" | "measurement.og_sg" | "measurement.fg_sg" | "measurement.temp_c" | "measurement.ph" | "target.ibu" | "target.color_srm" | "target.mash_ph" | "target.co2_vol" | "process.keg_pressure_bar" | "process.priming_g_per_l" | "water.calcium_ppm" | "water.magnesium_ppm" | "water.sodium_ppm" | "water.chloride_ppm" | "water.sulfate_ppm" | "water.bicarbonate_ppm" | "water.ph" | "tool.volume_l" | "tool.mass_kg";
export type UiKey = "shell.app_name" | "shell.skip_to_content" | "shell.navigation" | "nav.home" | "nav.recipes" | "nav.batches" | "nav.settings" | "theme.label" | "theme.light" | "theme.dark" | "theme.high_contrast" | "nav.containers" | "modules.title" | "modules.on" | "modules.off" | "modules.read_only" | "modules.loading" | "modules.empty" | "modules.error" | "modules.error_request_id" | "modules.sign_in_required" | "modules.not_member" | "modules.upgrade_title" | "modules.upgrade_body" | "modules.upgrade_link" | "modules.read_only_banner" | "modules.read_only_reason" | "modules.api_disabled" | "modules.api_read_only" | "modules.dismiss" | "module.core" | "module.devices" | "module.stock" | "module.production" | "module.quality" | "module.cost_reports" | "module.tax_compliance" | "module.team" | "containers.title" | "containers.loading" | "containers.empty" | "containers.error" | "containers.status_counts" | "containers.events" | "containers.events_empty" | "containers.print_labels" | "containers.paper_a4" | "containers.paper_letter" | "containers.module_off" | "containers.status_clean" | "containers.status_filled" | "containers.status_out" | "containers.status_dirty" | "containers.status_maintenance" | "containers.status_retired" | "containers.serial" | "containers.status" | "containers.package_type" | "containers.filter_all" | "containers.load_more" | "containers.select_one" | "containers.paper" | "containers.print_none" | "containers.print_error" | "containers.detail" | "containers.close_detail" | "containers.col_event" | "containers.col_note" | "containers.col_when" | "containers.event_scan" | "containers.event_status_changed" | "containers.event_fill" | "containers.event_note" | "containers.retire" | "containers.retire_note" | "containers.action_error" | "containers.create_title" | "containers.prefix" | "containers.count" | "containers.create" | "containers.package_types_empty" | "connected_apps.title" | "connected_apps.remove" | "connected_apps.clear" | "connected_apps.last_used" | "connected_apps.never_used" | "nav.scan" | "scan.title" | "scan.intro" | "scan.code_label" | "scan.code_placeholder" | "scan.resolve" | "scan.camera" | "scan.camera_close" | "scan.camera_unavailable" | "scan.resolving" | "scan.result_title" | "scan.kind_container" | "scan.kind_vessel" | "scan.kind_lot" | "scan.actions_title" | "scan.no_actions" | "scan.action_view" | "scan.action_change_status" | "scan.action_fill" | "scan.action_retire" | "scan.action_recall" | "scan.action_print_label" | "scan.detail_serial" | "scan.detail_status" | "scan.detail_package" | "scan.detail_volume" | "scan.detail_code" | "scan.detail_name" | "scan.detail_capacity" | "scan.detail_cleaning" | "scan.detail_ingredient" | "scan.detail_quantity" | "scan.detail_expires" | "scan.error_not_found" | "scan.error_forbidden" | "scan.error_generic" | "scan.batch_title" | "scan.batch_close" | "scan.batch_add" | "scan.batch_codes" | "scan.batch_empty" | "scan.batch_remove" | "scan.batch_submit" | "scan.batch_clear" | "scan.batch_summary" | "scan.batch_result_ok" | "scan.batch_result_unchanged" | "scan.batch_error_not_found" | "scan.batch_error_not_a_container" | "scan.batch_error_container_retired" | "scan.batch_error_other" | "scan.new_status" | "scan.note" | "scan.cancel" | "scan.retire_confirm" | "scan.action_done" | "scan.action_error" | "scan.action_conflict" | "connected_apps.confirm_cancel" | "connected_apps.confirm_clear_first" | "connected_apps.confirm_clear_second" | "connected_apps.confirm_continue" | "connected_apps.confirm_remove" | "connected_apps.confirm_remove_all" | "connected_apps.confirm_revoke_title" | "connected_apps.empty_message" | "connected_apps.empty_title" | "connected_apps.error_clear" | "connected_apps.error_message" | "connected_apps.error_retry" | "connected_apps.error_revoke" | "connected_apps.error_title" | "connected_apps.notice_title" | "boil_program.title" | "boil_program.loading" | "boil_program.error" | "boil_program.denied" | "boil_program.empty" | "boil_program.retry" | "boil_program.boil_time" | "boil_program.boil_volume" | "boil_program.total_bitterness" | "boil_program.ingredient" | "boil_program.amount" | "boil_program.alpha" | "boil_program.use" | "boil_program.time" | "boil_program.temperature" | "boil_program.minute_unit" | "boil_program.volume_unit" | "boil_program.mass_unit" | "boil_program.bitterness_unit" | "boil_program.temperature_unit" | "boil_program.unknown" | "boil_program.no_value" | "boil_program.usage_boil" | "boil_program.usage_dry_hop" | "boil_program.usage_mash" | "boil_program.usage_first_wort" | "boil_program.usage_whirlpool" | "paper_transfer.title" | "paper_transfer.loading" | "paper_transfer.error" | "paper_transfer.denied" | "paper_transfer.empty" | "paper_transfer.retry" | "paper_transfer.step" | "paper_transfer.planned" | "paper_transfer.started" | "paper_transfer.ended" | "paper_transfer.status" | "paper_transfer.save" | "paper_transfer.read_only" | "paper_transfer.action_error" | "paper_transfer.stale" | "paper_transfer.invalid_range" | "paper_transfer.unknown_status" | "paper_transfer.status_pending" | "paper_transfer.status_running" | "paper_transfer.status_done" | "paper_transfer.status_skipped" | "mash_profiles.title" | "mash_profiles.profiles" | "mash_profiles.new_profile" | "mash_profiles.loading" | "mash_profiles.empty" | "mash_profiles.error" | "mash_profiles.retry" | "mash_profiles.load_more" | "mash_profiles.name" | "mash_profiles.notes" | "mash_profiles.biab" | "mash_profiles.grain_temperature" | "mash_profiles.sparge_temperature" | "mash_profiles.target_ph" | "mash_profiles.steps" | "mash_profiles.add_step" | "mash_profiles.remove_step" | "mash_profiles.step_name" | "mash_profiles.kind" | "mash_profiles.kind_infusion" | "mash_profiles.kind_decoction" | "mash_profiles.kind_temperature" | "mash_profiles.temperature" | "mash_profiles.duration" | "mash_profiles.ramp" | "mash_profiles.infusion_volume" | "mash_profiles.infusion_temperature" | "mash_profiles.save" | "mash_profiles.saving" | "mash_profiles.delete" | "mash_profiles.deleting" | "mash_profiles.edit" | "mash_profiles.cancel" | "mash_profiles.read_only" | "batch_deviations.title" | "batch_deviations.loading" | "batch_deviations.empty" | "batch_deviations.error" | "batch_deviations.denied" | "batch_deviations.retry" | "batch_deviations.previous" | "batch_deviations.next" | "batch_deviations.ingredient" | "batch_deviations.planned" | "batch_deviations.actual" | "batch_deviations.deviation" | "batch_deviations.notes" | "batch_deviations.unknown" | "batch_deviations.amount_unit" | "batch_deviations.percent_unit" | "lot_traceability.title" | "lot_traceability.lot" | "lot_traceability.loading" | "lot_traceability.empty" | "lot_traceability.error" | "lot_traceability.denied" | "lot_traceability.retry" | "lot_traceability.previous" | "lot_traceability.next" | "lot_traceability.serial" | "lot_traceability.package_type" | "lot_traceability.status" | "lot_traceability.volume" | "lot_traceability.filled_at" | "lot_traceability.note" | "lot_traceability.unknown" | "lot_traceability.volume_unit" | "how_calculated.title" | "how_calculated.version" | "how_calculated.loading" | "how_calculated.unavailable" | "how_calculated.error" | "how_calculated.denied" | "how_calculated.retry" | "how_calculated.batch_volume" | "how_calculated.boil_time" | "how_calculated.efficiency" | "how_calculated.server_result" | "how_calculated.source" | "how_calculated.engine_version" | "how_calculated.result_og" | "how_calculated.result_fg" | "how_calculated.result_abv" | "how_calculated.result_ibu" | "how_calculated.result_color" | "how_calculated.result_honey" | "how_calculated.result_cells" | "how_calculated.volume_unit" | "how_calculated.time_unit" | "how_calculated.percent_unit" | "alternative_recipe.title" | "alternative_recipe.description" | "alternative_recipe.name" | "alternative_recipe.kind" | "alternative_recipe.kind_mead" | "alternative_recipe.kind_cider" | "alternative_recipe.kind_seltzer" | "alternative_recipe.batch_volume" | "alternative_recipe.target_gravity" | "alternative_recipe.create" | "alternative_recipe.creating" | "alternative_recipe.invalid_form" | "alternative_recipe.denied" | "alternative_recipe.read_only" | "alternative_recipe.error" | "alternative_recipe.created" | "shared_device.title" | "shared_device.select_member" | "shared_device.pin" | "shared_device.unlock" | "shared_device.unlocking" | "shared_device.loading" | "shared_device.empty" | "shared_device.load_error" | "shared_device.retry" | "shared_device.invalid_pin" | "shared_device.locked" | "shared_device.denied" | "shared_device.error" | "invitation.title" | "invitation.email" | "invitation.role" | "invitation.scope" | "invitation.workspace_scope" | "invitation.send" | "invitation.sending" | "invitation.pending_title" | "invitation.no_invitations" | "invitation.invitation" | "invitation.revoke" | "invitation.revoking" | "invitation.loading" | "invitation.empty_roles" | "invitation.load_error" | "invitation.retry" | "invitation.invalid_email" | "invitation.denied" | "invitation.step_up" | "invitation.error" | "invitation.sent" | "invitation.sent_no_mail" | "invitation.revoked" | "invitation.read_only" | "web06.cancel" | "web06.close" | "web06.create" | "web06.custom_ingredient" | "web06.custom_ingredient_name" | "web06.custom_ingredient_kind" | "web06.custom_ingredient_manufacturer" | "web06.custom_ingredient_origin" | "web06.custom_ingredient_notes" | "web06.custom_ingredients" | "web06.denied" | "web06.efficiency" | "web06.empty" | "web06.equipment" | "web06.fermentation" | "web06.form_error" | "web06.load_error" | "web06.load_more" | "web06.loading" | "web06.malt" | "web06.hop" | "web06.yeast" | "web06.misc" | "web06.retry" | "web06.save" | "web06.source_user" | "web06.calibration" | "web06.wort_volume" | "web06.wort_extract" | "web06.malt_weight" | "web06.measured_hot" | "web06.add_observation" | "web06.propose" | "web06.proposed" | "web06.current" | "web06.spread" | "web06.observations" | "web06.apply_proposal" | "web06.too_few" | "web06.inconsistent" | "web06.operator" | "web06.operator_body" | "web06.planned" | "web06.brewing" | "web06.conditioning" | "web06.packaging" | "web06.completed" | "web06.cancelled" | "web06.today" | "web06.open_batch" | "web06.notification_routing" | "web06.timezone" | "web06.push" | "web06.email" | "web06.daily_summary" | "web06.summary_time" | "web06.quiet_start" | "web06.quiet_end" | "web06.clear_quiet" | "web06.package_types" | "web06.package_name" | "web06.package_kind" | "web06.volume" | "web06.material" | "web06.tare" | "web06.single_use" | "web06.bottle" | "web06.can" | "web06.keg" | "web06.cask" | "web06.system" | "web06.workspace" | "web06.no_api" | "web06.custom_ingredient_body" | "web06.calibration_body" | "web06.notification_routing_body" | "web06.package_types_body" | "signin.title" | "signin.intro" | "signin.email" | "signin.send" | "signin.sending" | "signin.sent" | "signin.sent_detail" | "signin.invalid" | "signin.error" | "signin.verifying" | "signin.verified" | "signin.account_conflict" | "signin.providers" | "signin.retry" | "support.title" | "support.search" | "support.topic_account" | "support.topic_subscription" | "support.topic_recipes" | "support.topic_device" | "support.topic_other" | "support.new_request" | "support.request_title" | "support.description" | "support.send" | "support.sending" | "support.loading" | "support.error" | "support.retry" | "support.empty" | "support.my_requests" | "support.status_open" | "support.status_answered" | "support.status_resolved" | "support.status_closed" | "support.details" | "support.messages" | "support.staff" | "support.customer" | "support.resolve" | "support.resolved" | "support.access_notice" | "support.access_blocked" | "support.required" | "invite.title" | "invite.intro" | "invite.accept" | "invite.accepting" | "invite.missing_title" | "invite.missing" | "invite.accepted" | "invite.sign_in" | "invite.expired" | "invite.error" | "invite.details_blocked" | "invite.pin_blocked";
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
      "web06.cancel": "Vazgeç",
      "web06.close": "Kapat",
      "web06.create": "Oluştur",
      "web06.custom_ingredient": "Kendi malzemeni ekle",
      "web06.custom_ingredient_name": "Ad",
      "web06.custom_ingredient_kind": "Malzeme türü",
      "web06.custom_ingredient_manufacturer": "Üretici",
      "web06.custom_ingredient_origin": "Köken",
      "web06.custom_ingredient_notes": "Notlar",
      "web06.custom_ingredients": "Kendi malzemeleri",
      "web06.denied": "Bu işlem için yetkin yok.",
      "web06.efficiency": "Verim",
      "web06.empty": "Henüz kayıt yok.",
      "web06.equipment": "Ekipman",
      "web06.fermentation": "Fermantasyonda",
      "web06.form_error": "Form değerlerini kontrol et.",
      "web06.load_error": "Kayıtlar yüklenemedi.",
      "web06.load_more": "Daha fazla yükle",
      "web06.loading": "Yükleniyor…",
      "web06.malt": "Malt",
      "web06.hop": "Şerbetçiotu",
      "web06.yeast": "Maya",
      "web06.misc": "Diğer",
      "web06.retry": "Yeniden dene",
      "web06.save": "Kaydet",
      "web06.source_user": "Çalışma alanı",
      "web06.calibration": "Ekipman kalibrasyonu",
      "web06.wort_volume": "Şerbet hacmi (L)",
      "web06.wort_extract": "Şerbet ekstraktı (°P)",
      "web06.malt_weight": "Malt ağırlığı (kg)",
      "web06.measured_hot": "Sıcakken ölçüldü",
      "web06.add_observation": "Gözlem ekle",
      "web06.propose": "Öneri iste",
      "web06.proposed": "Sunucu önerisi",
      "web06.current": "Mevcut",
      "web06.spread": "Dağılım",
      "web06.observations": "gözlem",
      "web06.apply_proposal": "Öneriyi uygula",
      "web06.too_few": "Öneri istemeden önce daha çok gözlem ekle.",
      "web06.inconsistent": "Gözlemler bir öneriyi desteklemiyor.",
      "web06.operator": "Operatör görünümü",
      "web06.operator_body": "Etkin üretim aşamaya göre sıralanır. Partiyi ana uygulamada açmak için seç.",
      "web06.planned": "Planlı",
      "web06.brewing": "Demlemede",
      "web06.conditioning": "Dinlendirmede",
      "web06.packaging": "Ambalajlamada",
      "web06.completed": "Tamamlandı",
      "web06.cancelled": "İptal",
      "web06.today": "Bugün",
      "web06.open_batch": "Partiyi aç",
      "web06.notification_routing": "Bildirim yönlendirme",
      "web06.timezone": "Saat dilimi",
      "web06.push": "Anlık bildirim",
      "web06.email": "E-posta",
      "web06.daily_summary": "Günlük özet",
      "web06.summary_time": "Özet saati",
      "web06.quiet_start": "Sessiz saat başlangıcı",
      "web06.quiet_end": "Sessiz saat bitişi",
      "web06.clear_quiet": "Sessiz saati temizle",
      "web06.package_types": "Kaplar",
      "web06.package_name": "Ad",
      "web06.package_kind": "Tür",
      "web06.volume": "Hacim (L)",
      "web06.material": "Malzeme",
      "web06.tare": "Boş ağırlık (kg)",
      "web06.single_use": "Tek kullanımlık",
      "web06.bottle": "Şişe",
      "web06.can": "Kutu",
      "web06.keg": "Keg",
      "web06.cask": "Cask",
      "web06.system": "Sistem",
      "web06.workspace": "Çalışma alanı",
      "web06.no_api": "Bu bölüm belgelenmiş sunucu API’sini bekler.",
      "web06.custom_ingredient_body": "Malzeme yalnız bu çalışma alanında görünür. Değerler üretici teknik föyünden gelir.",
      "web06.calibration_body": "Sunucu, demleme gözlemlerini mevcut profille karşılaştırır ve değer önerir. Bu istemci hesap yapmaz.",
      "web06.notification_routing_body": "Sunucu API’si kanal, sessiz saat ve günlük özet ayarlarını destekler. Vardiya ve yükseltme ayarları API’de yok.",
      "web06.package_types_body": "Kap türleri şişe, kutu, keg ve cask boyutlarını tanımlar. Yeniden kullanılan kap takibi bu ekranın dışında.",
      "signin.title": "E-postayla giriş",
      "signin.intro": "Tek kullanımlık giriş bağlantısı gönderiyoruz. Şifre kullanmıyoruz.",
      "signin.email": "E-posta adresi",
      "signin.send": "Bağlantı gönder",
      "signin.sending": "Bağlantı gönderiliyor…",
      "signin.sent": "Bağlantı gönderildi",
      "signin.sent_detail": "Bağlantı 15 dakika geçerlidir. Bağlantı gelmezse istenmeyen posta klasörünü kontrol et.",
      "signin.invalid": "Geçerli bir e-posta adresi gir.",
      "signin.error": "Giriş isteği tamamlanamadı.",
      "signin.verifying": "Giriş bağlantısı doğrulanıyor…",
      "signin.verified": "Giriş yapıldı.",
      "signin.account_conflict": "Doğrulanmış bu e-postayı kullanan başka bir hesap var.",
      "signin.providers": "Başka bir yöntem bağlamadan önce o hesaba giriş yap.",
      "signin.retry": "Tekrar dene",
      "support.title": "Yardım ve destek",
      "support.search": "Destek taleplerinde ara",
      "support.topic_account": "Hesap",
      "support.topic_subscription": "Abonelik",
      "support.topic_recipes": "Tarifler",
      "support.topic_device": "Cihaz",
      "support.topic_other": "Diğer",
      "support.new_request": "Destek talebi aç",
      "support.request_title": "Başlık",
      "support.description": "Açıklama",
      "support.send": "Talep gönder",
      "support.sending": "Talep gönderiliyor…",
      "support.loading": "Destek talepleri yükleniyor…",
      "support.error": "Destek talepleri yüklenemedi.",
      "support.retry": "Tekrar dene",
      "support.empty": "Destek talebi yok.",
      "support.my_requests": "Taleplerim",
      "support.status_open": "Açık",
      "support.status_answered": "Yanıtlandı",
      "support.status_resolved": "Çözüldü",
      "support.status_closed": "Kapandı",
      "support.details": "Talep",
      "support.messages": "Mesajlar",
      "support.staff": "Destek",
      "support.customer": "Siz",
      "support.resolve": "Çözüldü olarak işaretle",
      "support.resolved": "Talep çözüldü.",
      "support.access_notice": "Destek erişimi",
      "support.access_blocked": "Bu ekran destek erişimi vermez. Erişim izni ayrı bir yetkili akış gerektirir.",
      "support.required": "Başlık ve açıklama gir.",
      "invite.title": "Daveti kabul et",
      "invite.intro": "Bu daveti, giriş yapılan hesap için kabul et.",
      "invite.accept": "Daveti kabul et",
      "invite.accepting": "Davet kabul ediliyor…",
      "invite.missing_title": "Davet kullanılamıyor",
      "invite.missing": "Eksiksiz bir davet bağlantısı aç.",
      "invite.accepted": "Davet kabul edildi.",
      "invite.sign_in": "Giriş yap, sonra davet bağlantısını yeniden aç.",
      "invite.expired": "Bu davetin süresi dolmuş veya daha önce kullanılmış. Yeni davet iste.",
      "invite.error": "Davet kabul edilemedi.",
      "invite.details_blocked": "Bu API, kabulden önce davet ayrıntılarını ve rolü sunmaz.",
      "invite.pin_blocked": "Web sözleşmesinde ortak cihaz PIN akışı yok."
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
      "web06.cancel": "Cancel",
      "web06.close": "Close",
      "web06.create": "Create",
      "web06.custom_ingredient": "Add a custom ingredient",
      "web06.custom_ingredient_name": "Name",
      "web06.custom_ingredient_kind": "Ingredient type",
      "web06.custom_ingredient_manufacturer": "Manufacturer",
      "web06.custom_ingredient_origin": "Origin",
      "web06.custom_ingredient_notes": "Notes",
      "web06.custom_ingredients": "Custom ingredients",
      "web06.denied": "You do not have permission for this action.",
      "web06.efficiency": "Efficiency",
      "web06.empty": "No records yet.",
      "web06.equipment": "Equipment",
      "web06.fermentation": "Fermenting",
      "web06.form_error": "Check the form values.",
      "web06.load_error": "The records could not be loaded.",
      "web06.load_more": "Load more",
      "web06.loading": "Loading…",
      "web06.malt": "Malt",
      "web06.hop": "Hop",
      "web06.yeast": "Yeast",
      "web06.misc": "Other",
      "web06.retry": "Retry",
      "web06.save": "Save",
      "web06.source_user": "Workspace",
      "web06.calibration": "Equipment calibration",
      "web06.wort_volume": "Wort volume (L)",
      "web06.wort_extract": "Wort extract (°P)",
      "web06.malt_weight": "Malt weight (kg)",
      "web06.measured_hot": "Measured hot",
      "web06.add_observation": "Add observation",
      "web06.propose": "Request proposal",
      "web06.proposed": "Server proposal",
      "web06.current": "Current",
      "web06.spread": "Spread",
      "web06.observations": "observations",
      "web06.apply_proposal": "Apply proposal",
      "web06.too_few": "Add more observations before you request a proposal.",
      "web06.inconsistent": "The observations do not support a proposal.",
      "web06.operator": "Operator view",
      "web06.operator_body": "Active production is ordered by stage. Select a batch to open it in the host.",
      "web06.planned": "Planned",
      "web06.brewing": "Brewing",
      "web06.conditioning": "Conditioning",
      "web06.packaging": "Packaging",
      "web06.completed": "Completed",
      "web06.cancelled": "Cancelled",
      "web06.today": "Today",
      "web06.open_batch": "Open batch",
      "web06.notification_routing": "Notification routing",
      "web06.timezone": "Time zone",
      "web06.push": "Push",
      "web06.email": "Email",
      "web06.daily_summary": "Daily summary",
      "web06.summary_time": "Summary time",
      "web06.quiet_start": "Quiet hours start",
      "web06.quiet_end": "Quiet hours end",
      "web06.clear_quiet": "Clear quiet hours",
      "web06.package_types": "Package types",
      "web06.package_name": "Name",
      "web06.package_kind": "Type",
      "web06.volume": "Volume (L)",
      "web06.material": "Material",
      "web06.tare": "Empty weight (kg)",
      "web06.single_use": "Single use",
      "web06.bottle": "Bottle",
      "web06.can": "Can",
      "web06.keg": "Keg",
      "web06.cask": "Cask",
      "web06.system": "System",
      "web06.workspace": "Workspace",
      "web06.no_api": "This part waits for the documented server API.",
      "web06.custom_ingredient_body": "The ingredient is available only in this workspace. Values come from the manufacturer sheet.",
      "web06.calibration_body": "The server compares brew observations with the current profile and proposes a value. No value is calculated in this client.",
      "web06.notification_routing_body": "The available API controls delivery channels, quiet hours and the daily summary. Shift and escalation controls are not available in the API.",
      "web06.package_types_body": "Package types define bottle, can, keg and cask sizes. Reused-package tracking stays outside this screen.",
      "signin.title": "Sign in with email",
      "signin.intro": "We send a one-time sign-in link. No password is used.",
      "signin.email": "Email address",
      "signin.send": "Send link",
      "signin.sending": "Sending link…",
      "signin.sent": "Link sent",
      "signin.sent_detail": "The link is valid for 15 minutes. If it does not arrive, check your spam folder.",
      "signin.invalid": "Enter a valid email address.",
      "signin.error": "The sign-in request could not be completed.",
      "signin.verifying": "Verifying sign-in link…",
      "signin.verified": "You are signed in.",
      "signin.account_conflict": "Another account uses a sign-in method for this verified email.",
      "signin.providers": "Sign in with that account before you link another method.",
      "signin.retry": "Try again",
      "support.title": "Help and support",
      "support.search": "Search help requests",
      "support.topic_account": "Account",
      "support.topic_subscription": "Subscription",
      "support.topic_recipes": "Recipes",
      "support.topic_device": "Device",
      "support.topic_other": "Other",
      "support.new_request": "Open a support request",
      "support.request_title": "Title",
      "support.description": "Description",
      "support.send": "Send request",
      "support.sending": "Sending request…",
      "support.loading": "Loading support requests…",
      "support.error": "Support requests could not be loaded.",
      "support.retry": "Try again",
      "support.empty": "No support requests.",
      "support.my_requests": "My requests",
      "support.status_open": "Open",
      "support.status_answered": "Answered",
      "support.status_resolved": "Resolved",
      "support.status_closed": "Closed",
      "support.details": "Request",
      "support.messages": "Messages",
      "support.staff": "Support",
      "support.customer": "You",
      "support.resolve": "Mark resolved",
      "support.resolved": "The request is resolved.",
      "support.access_notice": "Support access",
      "support.access_blocked": "This screen does not grant support access. Access grants need a separate authorized flow.",
      "support.required": "Enter a title and description.",
      "invite.title": "Accept invitation",
      "invite.intro": "Accept this invitation for the signed-in account.",
      "invite.accept": "Accept invitation",
      "invite.accepting": "Accepting invitation…",
      "invite.missing_title": "Invitation unavailable",
      "invite.missing": "Open a complete invitation link.",
      "invite.accepted": "Invitation accepted.",
      "invite.sign_in": "Sign in, then open the invitation link again.",
      "invite.expired": "This invitation is expired or already used. Request a new invitation.",
      "invite.error": "The invitation could not be accepted.",
      "invite.details_blocked": "Invitation details and role are not available before acceptance in this API.",
      "invite.pin_blocked": "A shared-device PIN flow is not available in the web contract."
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

