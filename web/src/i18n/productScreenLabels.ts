import type { InvitationLabels, SharedDeviceSwitchLabels } from '../access';
import { formatGravity, formatNumber } from './numbers';
import type { PaperTransferLabels } from '../batches/paper/PaperTransfer';
import type { LotTraceabilityLabels } from '../production/traceability/LotTraceability';
import type { BatchDeviationsLabels } from '../quality/deviations/BatchDeviations';
import type { AlternativeRecipeLabels } from '../recipes/alternative';
import type { BoilProgramLabels } from '../recipes/boil/BoilProgram';
import type { HowCalculatedLabels } from '../recipes/explanation/HowCalculated';
import type { MashScreenLabels } from '../recipes/mash/MashScreen';
import type { RecipeWizardLabels } from '../recipes/wizard/RecipeWizard';
import type { RecipeDraftEditorLabels } from '../recipes/draft/RecipeDraftEditor';
import type { RecipeVersionReaderLabels } from '../recipes/editor/RecipeVersionReader';
import type { FermentationLabels } from '../batches/fermentation/FermentationMeasurements';
import type { ProductionBoardLabels } from '../production/board/ProductionBoard';
import type { InventoryLabels } from '../inventory/InventoryReadView';
import type { StockReceivingLabels } from '../stock/receiving/StockReceiving';
import type { SearchLabels } from '../search/SearchScreen';
import type { StyleComparisonLabels } from '../recipes/style-comparison/StyleComparison';
import type { StartBatchLabels } from '../batches/start/StartBatchForm';
import type { WaterProfileText } from '../recipes/water/text';
import type { EquipmentText } from '../equipment/text';
import type { BatchText } from '../batches/text';
import type { ConnectedAppsLabels } from '../connected/ConnectedAppsScreen';
import { scopeTextKey } from '../consent/scopes';
import type { RecipeStyleValues, Style } from '../recipes/style-comparison/api';
import type { SubscriptionDetailsLabels } from '../settings/SubscriptionDetails';
import type { TextKey, TextParams } from './catalog';

type Translate = (key: TextKey, params?: TextParams) => string;

export function boilProgramLabels(translate: Translate): BoilProgramLabels {
  return {
    title: translate('ui.boil_program.title'),
    loading: translate('ui.boil_program.loading'),
    error: translate('ui.boil_program.error'),
    denied: translate('ui.boil_program.denied'),
    empty: translate('ui.boil_program.empty'),
    retry: translate('ui.boil_program.retry'),
    boilTime: translate('ui.boil_program.boil_time'),
    boilVolume: translate('ui.boil_program.boil_volume'),
    totalBitterness: translate('ui.boil_program.total_bitterness'),
    ingredient: translate('ui.boil_program.ingredient'),
    amount: translate('ui.boil_program.amount'),
    alpha: translate('ui.boil_program.alpha'),
    use: translate('ui.boil_program.use'),
    time: translate('ui.boil_program.time'),
    temperature: translate('ui.boil_program.temperature'),
    minuteUnit: translate('ui.boil_program.minute_unit'),
    volumeUnit: translate('ui.boil_program.volume_unit'),
    massUnit: translate('ui.boil_program.mass_unit'),
    bitternessUnit: translate('ui.boil_program.bitterness_unit'),
    temperatureUnit: translate('ui.boil_program.temperature_unit'),
    unknown: translate('ui.boil_program.unknown'),
    noValue: translate('ui.boil_program.no_value'),
    usages: {
      boil: translate('ui.boil_program.usage_boil'),
      dry_hop: translate('ui.boil_program.usage_dry_hop'),
      mash: translate('ui.boil_program.usage_mash'),
      first_wort: translate('ui.boil_program.usage_first_wort'),
      whirlpool: translate('ui.boil_program.usage_whirlpool'),
    },
  };
}

export function paperTransferLabels(translate: Translate): PaperTransferLabels {
  return {
    title: translate('ui.paper_transfer.title'),
    loading: translate('ui.paper_transfer.loading'),
    error: translate('ui.paper_transfer.error'),
    denied: translate('ui.paper_transfer.denied'),
    empty: translate('ui.paper_transfer.empty'),
    retry: translate('ui.paper_transfer.retry'),
    step: translate('ui.paper_transfer.step'),
    planned: translate('ui.paper_transfer.planned'),
    started: translate('ui.paper_transfer.started'),
    ended: translate('ui.paper_transfer.ended'),
    status: translate('ui.paper_transfer.status'),
    save: translate('ui.paper_transfer.save'),
    readOnly: translate('ui.paper_transfer.read_only'),
    actionError: translate('ui.paper_transfer.action_error'),
    stale: translate('ui.paper_transfer.stale'),
    invalidRange: translate('ui.paper_transfer.invalid_range'),
    reason: translate('ui.paper_transfer.reason'),
    reasonRequired: translate('ui.paper_transfer.reason_required'),
    unknownStatus: translate('ui.paper_transfer.unknown_status'),
    statuses: {
      pending: translate('ui.paper_transfer.status_pending'),
      running: translate('ui.paper_transfer.status_running'),
      done: translate('ui.paper_transfer.status_done'),
      skipped: translate('ui.paper_transfer.status_skipped'),
    },
  };
}

export function mashScreenLabels(translate: Translate): MashScreenLabels {
  return {
    title: translate('ui.mash_profiles.title'),
    profiles: translate('ui.mash_profiles.profiles'),
    newProfile: translate('ui.mash_profiles.new_profile'),
    loading: translate('ui.mash_profiles.loading'),
    empty: translate('ui.mash_profiles.empty'),
    error: translate('ui.mash_profiles.error'),
    retry: translate('ui.mash_profiles.retry'),
    loadMore: translate('ui.mash_profiles.load_more'),
    name: translate('ui.mash_profiles.name'),
    notes: translate('ui.mash_profiles.notes'),
    biab: translate('ui.mash_profiles.biab'),
    grainTemperature: translate('ui.mash_profiles.grain_temperature'),
    spargeTemperature: translate('ui.mash_profiles.sparge_temperature'),
    targetPh: translate('ui.mash_profiles.target_ph'),
    steps: translate('ui.mash_profiles.steps'),
    addStep: translate('ui.mash_profiles.add_step'),
    removeStep: translate('ui.mash_profiles.remove_step'),
    moveStepUp: translate('ui.mash_profiles.move_step_up'),
    moveStepDown: translate('ui.mash_profiles.move_step_down'),
    stepName: translate('ui.mash_profiles.step_name'),
    kind: translate('ui.mash_profiles.kind'),
    kinds: {
      infusion: translate('ui.mash_profiles.kind_infusion'),
      decoction: translate('ui.mash_profiles.kind_decoction'),
      temperature: translate('ui.mash_profiles.kind_temperature'),
    },
    temperature: translate('ui.mash_profiles.temperature'),
    duration: translate('ui.mash_profiles.duration'),
    ramp: translate('ui.mash_profiles.ramp'),
    infusionVolume: translate('ui.mash_profiles.infusion_volume'),
    infusionTemperature: translate('ui.mash_profiles.infusion_temperature'),
    save: translate('ui.mash_profiles.save'),
    saving: translate('ui.mash_profiles.saving'),
    delete: translate('ui.mash_profiles.delete'),
    deleting: translate('ui.mash_profiles.deleting'),
    edit: translate('ui.mash_profiles.edit'),
    cancel: translate('ui.mash_profiles.cancel'),
    readOnly: translate('ui.mash_profiles.read_only'),
    emptySteps: translate('ui.mash_profiles.empty_steps'),
    starter: {
      title: translate('ui.mash_profiles.starter_title'),
      intro: translate('ui.mash_profiles.starter_intro'),
      yeast: translate('ui.mash_profiles.starter_yeast'),
      yeastPlaceholder: translate('ui.mash_profiles.starter_yeast_placeholder'),
      noYeasts: translate('ui.mash_profiles.starter_no_yeasts'),
      yeastsError: translate('ui.mash_profiles.starter_yeasts_error'),
      loadingYeasts: translate('ui.mash_profiles.starter_loading_yeasts'),
      packs: translate('ui.mash_profiles.starter_packs'),
      cellsPerPack: translate('ui.mash_profiles.starter_cells_per_pack'),
      cellsPerPackHint: translate('ui.mash_profiles.starter_cells_per_pack_hint'),
      packagedOn: translate('ui.mash_profiles.starter_packaged_on'),
      method: translate('ui.mash_profiles.starter_method'),
      volume: translate('ui.mash_profiles.starter_volume'),
      og: translate('ui.mash_profiles.starter_og'),
      targetCells: translate('ui.mash_profiles.starter_target_cells'),
      optional: translate('ui.mash_profiles.starter_optional'),
      calculate: translate('ui.mash_profiles.starter_calculate'),
      calculating: translate('ui.mash_profiles.starter_calculating'),
      viability: translate('ui.mash_profiles.starter_viability'),
      requiredCells: translate('ui.mash_profiles.starter_required_cells'),
      totalDme: translate('ui.mash_profiles.starter_total_dme'),
      steps: translate('ui.mash_profiles.starter_steps'),
      step: translate('ui.mash_profiles.starter_step'),
      stepVolume: translate('ui.mash_profiles.starter_step_volume'),
      stepDme: translate('ui.mash_profiles.starter_step_dme'),
      stepCells: translate('ui.mash_profiles.starter_step_cells'),
      warnings: translate('ui.mash_profiles.starter_warnings'),
      invalid: translate('ui.mash_profiles.starter_invalid'),
      forbidden: translate('ui.mash_profiles.starter_forbidden'),
      error: translate('ui.mash_profiles.starter_error'),
      unitLitres: translate('ui.mash_profiles.starter_unit_litres'),
      unitGrams: translate('ui.mash_profiles.starter_unit_grams'),
      unitBillionCells: translate('ui.mash_profiles.starter_unit_billion_cells'),
      methods: {
        stir_plate: translate('ui.mash_profiles.starter_method_stir_plate'),
        shaken: translate('ui.mash_profiles.starter_method_shaken'),
        still: translate('ui.mash_profiles.starter_method_still'),
      },
      warningTexts: {
        no_starter_needed: translate('ui.mash_profiles.starter_warning_no_starter_needed'),
        target_not_reached: translate('ui.mash_profiles.starter_warning_target_not_reached'),
      },
    },
  };
}

export function batchDeviationsLabels(translate: Translate): BatchDeviationsLabels {
  return {
    title: translate('ui.batch_deviations.title'),
    loading: translate('ui.batch_deviations.loading'),
    empty: translate('ui.batch_deviations.empty'),
    error: translate('ui.batch_deviations.error'),
    denied: translate('ui.batch_deviations.denied'),
    retry: translate('ui.batch_deviations.retry'),
    previous: translate('ui.batch_deviations.previous'),
    next: translate('ui.batch_deviations.next'),
    ingredient: translate('ui.batch_deviations.ingredient'),
    planned: translate('ui.batch_deviations.planned'),
    actual: translate('ui.batch_deviations.actual'),
    deviation: translate('ui.batch_deviations.deviation'),
    notes: translate('ui.batch_deviations.notes'),
    unknown: translate('ui.batch_deviations.unknown'),
    amountUnit: translate('ui.batch_deviations.amount_unit'),
    unspecifiedAmountUnit: translate('ui.batch_deviations.unspecified_amount_unit'),
    percentUnit: translate('ui.batch_deviations.percent_unit'),
  };
}

export function lotTraceabilityLabels(translate: Translate): LotTraceabilityLabels {
  return {
    title: translate('ui.lot_traceability.title'),
    lot: translate('ui.lot_traceability.lot'),
    loading: translate('ui.lot_traceability.loading'),
    empty: translate('ui.lot_traceability.empty'),
    error: translate('ui.lot_traceability.error'),
    denied: translate('ui.lot_traceability.denied'),
    retry: translate('ui.lot_traceability.retry'),
    previous: translate('ui.lot_traceability.previous'),
    next: translate('ui.lot_traceability.next'),
    serial: translate('ui.lot_traceability.serial'),
    packageType: translate('ui.lot_traceability.package_type'),
    status: translate('ui.lot_traceability.status'),
    volume: translate('ui.lot_traceability.volume'),
    filledAt: translate('ui.lot_traceability.filled_at'),
    note: translate('ui.lot_traceability.note'),
    unknown: translate('ui.lot_traceability.unknown'),
    volumeUnit: translate('ui.lot_traceability.volume_unit'),
    statuses: {
      clean: translate('ui.containers.status_clean'),
      filled: translate('ui.containers.status_filled'),
      out: translate('ui.containers.status_out'),
      dirty: translate('ui.containers.status_dirty'),
      maintenance: translate('ui.containers.status_maintenance'),
      retired: translate('ui.containers.status_retired'),
    },
  };
}

export function howCalculatedLabels(translate: Translate): HowCalculatedLabels {
  return {
    title: translate('ui.how_calculated.title'),
    version: (number) => translate('ui.how_calculated.version', { number }),
    loading: translate('ui.how_calculated.loading'),
    unavailable: translate('ui.how_calculated.unavailable'),
    error: translate('ui.how_calculated.error'),
    denied: translate('ui.how_calculated.denied'),
    retry: translate('ui.how_calculated.retry'),
    batchVolume: translate('ui.how_calculated.batch_volume'),
    boilTime: translate('ui.how_calculated.boil_time'),
    efficiency: translate('ui.how_calculated.efficiency'),
    serverResult: translate('ui.how_calculated.server_result'),
    source: translate('ui.how_calculated.source'),
    engineVersion: translate('ui.how_calculated.engine_version'),
    results: {
      og_sg: translate('ui.how_calculated.result_og'),
      fg_sg: translate('ui.how_calculated.result_fg'),
      abv_pct: translate('ui.how_calculated.result_abv'),
      ibu: translate('ui.how_calculated.result_ibu'),
      color_srm: translate('ui.how_calculated.result_color'),
      honey_pct: translate('ui.how_calculated.result_honey'),
      est_cells_ml: translate('ui.how_calculated.result_cells'),
    },
    volumeUnit: translate('ui.how_calculated.volume_unit'),
    timeUnit: translate('ui.how_calculated.time_unit'),
    percentUnit: translate('ui.how_calculated.percent_unit'),
  };
}

export function alternativeRecipeLabels(translate: Translate): AlternativeRecipeLabels {
  return {
    title: translate('ui.alternative_recipe.title'),
    description: translate('ui.alternative_recipe.description'),
    name: translate('ui.alternative_recipe.name'),
    kind: translate('ui.alternative_recipe.kind'),
    kinds: {
      mead: translate('ui.alternative_recipe.kind_mead'),
      cider: translate('ui.alternative_recipe.kind_cider'),
      seltzer: translate('ui.alternative_recipe.kind_seltzer'),
    },
    batchVolume: translate('ui.alternative_recipe.batch_volume'),
    targetGravity: translate('ui.alternative_recipe.target_gravity'),
    efficiency: translate('ui.alternative_recipe.efficiency'),
    create: translate('ui.alternative_recipe.create'),
    creating: translate('ui.alternative_recipe.creating'),
    invalidForm: translate('ui.alternative_recipe.invalid_form'),
    denied: translate('ui.alternative_recipe.denied'),
    readOnly: translate('ui.alternative_recipe.read_only'),
    error: translate('ui.alternative_recipe.error'),
    created: translate('ui.alternative_recipe.created'),
  };
}

export function sharedDeviceSwitchLabels(translate: Translate): SharedDeviceSwitchLabels {
  return {
    title: translate('ui.shared_device.title'),
    selectMember: translate('ui.shared_device.select_member'),
    pin: translate('ui.shared_device.pin'),
    unlock: translate('ui.shared_device.unlock'),
    unlocking: translate('ui.shared_device.unlocking'),
    loading: translate('ui.shared_device.loading'),
    empty: translate('ui.shared_device.empty'),
    loadError: translate('ui.shared_device.load_error'),
    retry: translate('ui.shared_device.retry'),
    invalidPin: translate('ui.shared_device.invalid_pin'),
    locked: translate('ui.shared_device.locked'),
    denied: translate('ui.shared_device.denied'),
    error: translate('ui.shared_device.error'),
  };
}

export function invitationLabels(translate: Translate): InvitationLabels {
  return {
    title: translate('ui.invitation.title'),
    email: translate('ui.invitation.email'),
    role: translate('ui.invitation.role'),
    scope: translate('ui.invitation.scope'),
    workspaceScope: translate('ui.invitation.workspace_scope'),
    send: translate('ui.invitation.send'),
    sending: translate('ui.invitation.sending'),
    pendingTitle: translate('ui.invitation.pending_title'),
    noInvitations: translate('ui.invitation.no_invitations'),
    invitation: (role, expires) => translate('ui.invitation.invitation', { role, expires }),
    revoke: translate('ui.invitation.revoke'),
    revoking: translate('ui.invitation.revoking'),
    loading: translate('ui.invitation.loading'),
    emptyRoles: translate('ui.invitation.empty_roles'),
    loadError: translate('ui.invitation.load_error'),
    retry: translate('ui.invitation.retry'),
    invalidEmail: translate('ui.invitation.invalid_email'),
    denied: translate('ui.invitation.denied'),
    stepUp: translate('ui.invitation.step_up'),
    error: translate('ui.invitation.error'),
    sent: translate('ui.invitation.sent'),
    sentNoMail: translate('ui.invitation.sent_no_mail'),
    revoked: translate('ui.invitation.revoked'),
    readOnly: translate('ui.invitation.read_only'),
  };
}

const RECIPE_KIND_KEYS: Record<string, TextKey> = {
  all_grain: 'ui.recipe_wizard.kind_all_grain',
  extract: 'ui.recipe_wizard.kind_extract',
  partial_mash: 'ui.recipe_wizard.kind_partial_mash',
  cider: 'ui.recipe_wizard.kind_cider',
  mead: 'ui.recipe_wizard.kind_mead',
  wine: 'ui.recipe_wizard.kind_wine',
  seltzer: 'ui.recipe_wizard.kind_seltzer',
};

const INGREDIENT_USAGE_KEYS: Record<string, TextKey> = {
  mash: 'ui.boil_program.usage_mash',
  boil: 'ui.boil_program.usage_boil',
  dry_hop: 'ui.boil_program.usage_dry_hop',
  first_wort: 'ui.boil_program.usage_first_wort',
  whirlpool: 'ui.boil_program.usage_whirlpool',
};

type StyleMetric = 'og' | 'fg' | 'ibu' | 'color' | 'abv' | 'co2';

const METRIC_KEYS: Record<StyleMetric, TextKey> = {
  og: 'ui.style_comparison.metric_og',
  fg: 'ui.style_comparison.metric_fg',
  ibu: 'ui.style_comparison.metric_ibu',
  color: 'ui.style_comparison.metric_color',
  abv: 'ui.style_comparison.metric_abv',
  co2: 'ui.style_comparison.metric_co2',
};

function recipeKindText(translate: Translate, kind: string): string {
  return translate(RECIPE_KIND_KEYS[kind] ?? 'ui.recipe_reader.kind_unknown');
}

function ingredientUsageText(translate: Translate, usage: string): string {
  return translate(INGREDIENT_USAGE_KEYS[usage] ?? 'ui.recipe_reader.usage_unknown');
}

/** OG and FG show three decimals; the other style values show at most two. */
function styleNumber(translate: Translate, metric: StyleMetric, value: number): string {
  const locale = translate('ui.recipe_reader.number_locale');
  return metric === 'og' || metric === 'fg'
    ? formatGravity(value, locale)
    : formatNumber(value, { maximumFractionDigits: 2 }, locale);
}

function recipeStyleValue(
  translate: Translate,
  metric: StyleMetric,
  values: RecipeStyleValues,
): string {
  const value = {
    og: values.og_sg,
    fg: values.fg_sg,
    ibu: values.ibu,
    color: values.color_srm,
    abv: values.abv_pct,
    co2: null,
  }[metric];
  return value == null ? '' : styleNumber(translate, metric, value);
}

function styleRange(translate: Translate, metric: StyleMetric, style: Style): string {
  const pair = {
    og: [style.og_min_sg, style.og_max_sg],
    fg: [style.fg_min_sg, style.fg_max_sg],
    ibu: [style.ibu_min, style.ibu_max],
    color: [style.srm_min, style.srm_max],
    abv: [style.abv_min_pct, style.abv_max_pct],
    co2: [style.co2_min_vols, style.co2_max_vols],
  }[metric];
  return pair[0] == null || pair[1] == null
    ? ''
    : `${styleNumber(translate, metric, pair[0])}–${styleNumber(translate, metric, pair[1])}`;
}

export function recipeWizardLabels(translate: Translate): RecipeWizardLabels {
  return {
    title: translate('ui.recipe_wizard.title'),
    description: translate('ui.recipe_wizard.description'),
    form: translate('ui.recipe_wizard.form'),
    progress: translate('ui.recipe_wizard.progress'),
    steps: {
      kind: translate('ui.recipe_wizard.step_kind'),
      equipment: translate('ui.recipe_wizard.step_equipment'),
      style: translate('ui.recipe_wizard.step_style'),
      targets: translate('ui.recipe_wizard.step_targets'),
      review: translate('ui.recipe_wizard.step_review'),
    },
    kindLabel: translate('ui.recipe_wizard.kind_label'),
    kindDescription: translate('ui.recipe_wizard.kind_description'),
    kindOptions: {
      all_grain: translate('ui.recipe_wizard.kind_all_grain'),
      extract: translate('ui.recipe_wizard.kind_extract'),
      partial_mash: translate('ui.recipe_wizard.kind_partial_mash'),
      cider: translate('ui.recipe_wizard.kind_cider'),
      mead: translate('ui.recipe_wizard.kind_mead'),
      wine: translate('ui.recipe_wizard.kind_wine'),
      seltzer: translate('ui.recipe_wizard.kind_seltzer'),
    },
    equipmentLabel: translate('ui.recipe_wizard.equipment_label'),
    noEquipment: translate('ui.recipe_wizard.no_equipment'),
    addEquipment: translate('ui.recipe_wizard.add_equipment'),
    styleGuideLabel: translate('ui.recipe_wizard.style_guide_label'),
    styleLabel: translate('ui.recipe_wizard.style_label'),
    batchVolumeLabel: translate('ui.recipe_wizard.batch_volume_label'),
    efficiencyLabel: translate('ui.recipe_wizard.efficiency_label'),
    efficiencyHint: translate('ui.recipe_wizard.efficiency_hint'),
    bitternessLabel: translate('ui.recipe_wizard.bitterness_label'),
    colorLabel: translate('ui.recipe_wizard.color_label'),
    noStyleGuides: translate('ui.recipe_wizard.no_style_guides'),
    noStyles: translate('ui.recipe_wizard.no_styles'),
    selectPlaceholder: translate('ui.recipe_wizard.select_placeholder'),
    targetsDescription: translate('ui.recipe_wizard.targets_description'),
    originalGravityLabel: translate('ui.recipe_wizard.original_gravity_label'),
    nameLabel: translate('ui.recipe_wizard.name_label'),
    reviewEmptyValue: translate('ui.recipe_wizard.review_empty_value'),
    loading: translate('ui.recipe_wizard.loading'),
    loadErrorTitle: translate('ui.recipe_wizard.load_error_title'),
    loadErrorDescription: translate('ui.recipe_wizard.load_error_description'),
    retry: translate('ui.recipe_wizard.retry'),
    cancel: translate('ui.recipe_wizard.cancel'),
    back: translate('ui.recipe_wizard.back'),
    next: translate('ui.recipe_wizard.next'),
    createDraft: translate('ui.recipe_wizard.create_draft'),
    errors: {
      kindRequired: translate('ui.recipe_wizard.error_kind_required'),
      equipmentRequired: translate('ui.recipe_wizard.error_equipment_required'),
      styleGuideRequired: translate('ui.recipe_wizard.error_style_guide_required'),
      styleRequired: translate('ui.recipe_wizard.error_style_required'),
      batchVolumeRequired: translate('ui.recipe_wizard.error_batch_volume_required'),
      efficiencyRequired: translate('ui.recipe_wizard.error_efficiency_required'),
      efficiencyRange: translate('ui.recipe_wizard.error_efficiency_range'),
      targetInvalid: translate('ui.recipe_wizard.error_target_invalid'),
      nameRequired: translate('ui.recipe_wizard.error_name_required'),
    },
  };
}

export function recipeDraftEditorLabels(translate: Translate): RecipeDraftEditorLabels {
  return {
    createTitle: translate('ui.recipe_draft.create_title'),
    editTitle: translate('ui.recipe_draft.edit_title'),
    recipeName: translate('ui.recipe_draft.recipe_name'),
    recipeNotes: translate('ui.recipe_draft.recipe_notes'),
    folderId: translate('ui.recipe_draft.folder_id'),
    tagIds: translate('ui.recipe_draft.tag_ids'),
    versionHeading: translate('ui.recipe_draft.version_heading'),
    kind: translate('ui.recipe_draft.kind'),
    styleId: translate('ui.recipe_draft.style_id'),
    equipmentId: translate('ui.recipe_draft.equipment_id'),
    batchVolume: translate('ui.recipe_draft.batch_volume'),
    boilVolume: translate('ui.recipe_draft.boil_volume'),
    boilTime: translate('ui.recipe_draft.boil_time'),
    efficiency: translate('ui.recipe_draft.efficiency'),
    targetOg: translate('ui.recipe_draft.target_og'),
    targetFg: translate('ui.recipe_draft.target_fg'),
    targetIbu: translate('ui.recipe_draft.target_ibu'),
    targetSrm: translate('ui.recipe_draft.target_srm'),
    targetAbv: translate('ui.recipe_draft.target_abv'),
    targetCo2: translate('ui.recipe_draft.target_co2'),
    changeNote: translate('ui.recipe_draft.change_note'),
    save: translate('ui.recipe_draft.save'),
    saving: translate('ui.recipe_draft.saving'),
    saved: translate('ui.recipe_draft.saved'),
    cancel: translate('ui.recipe_draft.cancel'),
    calculate: translate('ui.recipe_draft.calculate'),
    calculating: translate('ui.recipe_draft.calculating'),
    calculationComplete: translate('ui.recipe_draft.calculation_complete'),
    nameRequired: translate('ui.recipe_draft.name_required'),
    nameTooLong: translate('ui.recipe_draft.name_too_long'),
    numberInvalid: translate('ui.recipe_draft.number_invalid'),
    validationFailed: translate('ui.recipe_draft.validation_failed'),
    saveFailed: translate('ui.recipe_draft.save_failed'),
    permissionDenied: translate('ui.recipe_draft.permission_denied'),
    moduleReadOnly: translate('ui.recipe_draft.module_read_only'),
    moduleDisabled: translate('ui.recipe_draft.module_disabled'),
    accessUnknown: translate('ui.recipe_draft.access_unknown'),
    conflict: translate('ui.recipe_draft.conflict'),
    reapplyChanges: translate('ui.recipe_draft.reapply_changes'),
    discardChanges: translate('ui.recipe_draft.discard_changes'),
    calculationFailed: translate('ui.recipe_draft.calculation_failed'),
  };
}

/** A specific gravity always has three decimals (tasarim-sistemi); IBU and colour have one. */
const PRECISION = {
  gravity: { minimumFractionDigits: 3, maximumFractionDigits: 3 },
  tenth: { maximumFractionDigits: 1 },
} as const;

export function recipeVersionReaderLabels(translate: Translate): RecipeVersionReaderLabels {
  return {
    loading: translate('ui.recipe_reader.loading'),
    loadingVersion: translate('ui.recipe_reader.loading_version'),
    loadError: translate('ui.recipe_reader.load_error'),
    staleWorkspace: translate('ui.recipe_reader.stale_workspace'),
    cancelled: translate('ui.recipe_reader.cancelled'),
    empty: translate('ui.recipe_reader.empty'),
    retry: translate('ui.recipe_reader.retry'),
    cancel: translate('ui.recipe_reader.cancel'),
    versionSelect: translate('ui.recipe_reader.version_select'),
    versionOption: (version) => translate('ui.recipe_reader.version', { number: version.number }),
    versionTitle: (number) => translate('ui.recipe_reader.version', { number }),
    statusLabel: (status) =>
      translate(
        status === 'approved'
          ? 'ui.recipe_reader.status_approved'
          : 'ui.recipe_reader.status_draft',
      ),
    recipeKind: translate('ui.recipe_reader.recipe_kind'),
    recipeKindLabel: (kind) => recipeKindText(translate, kind),
    batchVolume: translate('ui.recipe_reader.batch_volume'),
    boilTime: translate('ui.recipe_reader.boil_time'),
    efficiency: translate('ui.recipe_reader.efficiency'),
    changeNote: translate('ui.recipe_reader.change_note'),
    summary: translate('ui.recipe_reader.summary'),
    originalGravity: translate('ui.recipe_reader.original_gravity'),
    finalGravity: translate('ui.recipe_reader.final_gravity'),
    bitterness: translate('ui.recipe_reader.bitterness'),
    color: translate('ui.recipe_reader.color'),
    alcohol: translate('ui.recipe_reader.alcohol'),
    ingredients: translate('ui.recipe_reader.ingredients'),
    fermentables: translate('ui.recipe_reader.fermentables'),
    hops: translate('ui.recipe_reader.hops'),
    yeasts: translate('ui.recipe_reader.yeasts'),
    miscs: translate('ui.recipe_reader.miscs'),
    waterAdditions: translate('ui.recipe_reader.water_additions'),
    amountKg: translate('ui.recipe_reader.amount_kg'),
    amount: translate('ui.recipe_reader.amount'),
    usage: translate('ui.recipe_reader.usage'),
    ingredientUsageLabel: (usage) => ingredientUsageText(translate, usage),
    yieldPercent: translate('ui.recipe_reader.yield_percent'),
    colorSrm: translate('ui.recipe_reader.color_srm'),
    alphaPercent: translate('ui.recipe_reader.alpha_percent'),
    timeMinutes: translate('ui.recipe_reader.time_minutes'),
    packs: translate('ui.recipe_reader.packs'),
    liquidAmount: translate('ui.recipe_reader.liquid_amount'),
    waterAgent: translate('ui.recipe_reader.water_agent'),
    stage: translate('ui.recipe_reader.stage'),
    waterStageLabel: (stage) =>
      translate(
        stage === 'mash'
          ? 'ui.recipe_reader.water_stage_mash'
          : 'ui.recipe_reader.water_stage_unknown',
      ),
    unnamedIngredient: translate('ui.recipe_reader.unnamed_ingredient'),
    noIngredients: translate('ui.recipe_reader.no_ingredients'),
    formatNumber: (value, precision) =>
      new Intl.NumberFormat(
        translate('ui.recipe_reader.number_locale'),
        precision ? PRECISION[precision] : { maximumFractionDigits: 3 },
      ).format(value),
    share: translate('ui.recipe_reader.share'),
    formatShare: (sharePct) =>
      translate('ui.recipe_reader.share_value', {
        value: new Intl.NumberFormat(translate('ui.recipe_reader.number_locale'), {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(sharePct),
      }),
  };
}

export function fermentationLabels(translate: Translate): FermentationLabels {
  return {
    title: translate('ui.fermentation.title'),
    loading: translate('ui.fermentation.loading'),
    error: translate('ui.fermentation.error'),
    empty: translate('ui.fermentation.empty'),
    retry: translate('ui.fermentation.retry'),
    date: translate('ui.fermentation.date'),
    measurement: translate('ui.fermentation.measurement'),
    value: translate('ui.fermentation.value'),
    source: translate('ui.fermentation.source'),
    tableRegionLabel: translate('ui.fermentation.table_region_label'),
    loadMore: translate('ui.fermentation.load_more'),
    typeLabel: translate('ui.fermentation.type_label'),
    valueLabel: translate('ui.fermentation.value_label'),
    dateLabel: translate('ui.fermentation.date_label'),
    sourceLabel: translate('ui.fermentation.source_label'),
    submit: translate('ui.fermentation.submit'),
    submitError: translate('ui.fermentation.submit_error'),
    readOnly: translate('ui.fermentation.read_only'),
    moduleDisabled: translate('ui.fermentation.module_disabled'),
    moduleLoading: translate('ui.fermentation.module_loading'),
    kinds: {
      sg: translate('ui.fermentation.kind_sg'),
      temp_c: translate('ui.fermentation.kind_temp_c'),
      ph: translate('ui.fermentation.kind_ph'),
    },
    sources: {
      manual: translate('ui.fermentation.source_manual'),
      paper: translate('ui.fermentation.source_paper'),
      device: translate('ui.fermentation.source_device'),
    },
  };
}

export function productionBoardLabels(translate: Translate): ProductionBoardLabels {
  const locale = translate('ui.recipe_reader.number_locale');
  return {
    title: translate('ui.production_board.title'),
    limitation: translate('ui.production_board.limitation'),
    vessels: translate('ui.production_board.vessels'),
    batches: translate('ui.production_board.batches'),
    loading: translate('ui.production_board.loading'),
    error: translate('ui.production_board.error'),
    denied: translate('ui.production_board.denied'),
    emptyVessels: translate('ui.production_board.empty_vessels'),
    emptyBatches: translate('ui.production_board.empty_batches'),
    retry: translate('ui.production_board.retry'),
    more: translate('ui.production_board.more'),
    cleaningStatus: translate('ui.production_board.cleaning_status'),
    unknownStatus: translate('ui.production_board.unknown_status'),
    dataStale: (time) => translate('ui.production_board.data_stale', { time }),
    gravity: (sg) => translate('ui.production_board.gravity', { value: formatGravity(sg, locale) }),
    temperature: (celsius) =>
      translate('ui.production_board.temperature', {
        value: formatNumber(celsius, { maximumFractionDigits: 1 }, locale),
      }),
    day: (day) => translate('ui.production_board.day', { day }),
    due: (time) => translate('ui.production_board.due', { time }),
    emptyTank: translate('ui.production_board.empty_tank'),
    batchStages: {
      planned: translate('ui.production_board.batch_stage_planned'),
      brewing: translate('ui.production_board.batch_stage_brewing'),
      fermenting: translate('ui.production_board.batch_stage_fermenting'),
      conditioning: translate('ui.production_board.batch_stage_conditioning'),
      packaging: translate('ui.production_board.batch_stage_packaging'),
      completed: translate('ui.production_board.batch_stage_completed'),
      cancelled: translate('ui.production_board.batch_stage_cancelled'),
      on_hold: translate('ui.production_board.batch_stage_on_hold'),
    },
    cleaningStatuses: {
      clean: translate('ui.production_board.cleaning_status_clean'),
      needs_clean: translate('ui.production_board.cleaning_status_needs_clean'),
    },
  };
}

export function inventoryLabels(translate: Translate): InventoryLabels {
  return {
    inventory: translate('ui.inventory.inventory'),
    lots: translate('ui.inventory.lots'),
    ingredients: translate('ui.inventory.ingredients'),
    ingredientDetail: translate('ui.inventory.ingredient_detail'),
    loading: translate('ui.inventory.loading'),
    empty: translate('ui.inventory.empty'),
    error: translate('ui.inventory.error'),
    unavailable: translate('ui.inventory.unavailable'),
    denied: translate('ui.inventory.denied'),
    retry: translate('ui.inventory.retry'),
    all: translate('ui.inventory.all'),
    unknown: translate('ui.inventory.unknown'),
    kinds: {
      fermentable: translate('ui.inventory.kind_fermentable'),
      hop: translate('ui.inventory.kind_hop'),
      yeast: translate('ui.inventory.kind_yeast'),
      misc: translate('ui.inventory.kind_misc'),
    },
    sources: {
      library: translate('ui.inventory.source_library'),
      user: translate('ui.inventory.source_user'),
    },
    negativeStock: translate('ui.inventory.negative_stock'),
    search: translate('ui.inventory.search'),
    ingredientId: translate('ui.inventory.ingredient_id'),
    negativeOnly: translate('ui.inventory.negative_only'),
    kind: translate('ui.inventory.kind'),
    source: translate('ui.inventory.source'),
    updatedSince: translate('ui.inventory.updated_since'),
    invalidDate: translate('ui.inventory.invalid_date'),
    includeDeleted: translate('ui.inventory.include_deleted'),
    sort: translate('ui.inventory.sort'),
    ascending: translate('ui.inventory.ascending'),
    descending: translate('ui.inventory.descending'),
    limit: translate('ui.inventory.limit'),
    apply: translate('ui.inventory.apply'),
    next: translate('ui.inventory.next'),
    previous: translate('ui.inventory.previous'),
    name: translate('ui.inventory.name'),
    quantity: translate('ui.inventory.quantity'),
    unit: translate('ui.inventory.unit'),
    lotCode: translate('ui.inventory.lot_code'),
    manufacturer: translate('ui.inventory.manufacturer'),
    origin: translate('ui.inventory.origin'),
    notes: translate('ui.inventory.notes'),
    selectIngredient: translate('ui.inventory.select_ingredient'),
    yes: translate('ui.inventory.yes'),
    no: translate('ui.inventory.no'),
    detailFields: {
      color_srm: translate('ui.inventory.detail_color_srm'),
      diastatic_power_lintner: translate('ui.inventory.detail_diastatic_power_lintner'),
      grain_type: translate('ui.inventory.detail_grain_type'),
      ibu_l_per_kg: translate('ui.inventory.detail_ibu_l_per_kg'),
      max_in_batch_pct: translate('ui.inventory.detail_max_in_batch_pct'),
      moisture_pct: translate('ui.inventory.detail_moisture_pct'),
      not_fermentable: translate('ui.inventory.detail_not_fermentable'),
      protein_pct: translate('ui.inventory.detail_protein_pct'),
      yield_pct: translate('ui.inventory.detail_yield_pct'),
      alpha_pct: translate('ui.inventory.detail_alpha_pct'),
      beta_pct: translate('ui.inventory.detail_beta_pct'),
      form: translate('ui.inventory.detail_form'),
      hsi_pct: translate('ui.inventory.detail_hsi_pct'),
      default_usage: translate('ui.inventory.detail_default_usage'),
      is_liquid: translate('ui.inventory.detail_is_liquid'),
      misc_kind: translate('ui.inventory.detail_misc_kind'),
      cells_per_ml_billion: translate('ui.inventory.detail_cells_per_ml_billion'),
      dry_pitch_rate_g_per_hl: translate('ui.inventory.detail_dry_pitch_rate_g_per_hl'),
      flocculation: translate('ui.inventory.detail_flocculation'),
      max_attenuation_pct: translate('ui.inventory.detail_max_attenuation_pct'),
      max_temp_c: translate('ui.inventory.detail_max_temp_c'),
      min_attenuation_pct: translate('ui.inventory.detail_min_attenuation_pct'),
      min_temp_c: translate('ui.inventory.detail_min_temp_c'),
      tolerance_abv_pct: translate('ui.inventory.detail_tolerance_abv_pct'),
      total_cells_billion: translate('ui.inventory.detail_total_cells_billion'),
    },
  };
}

export function stockReceivingLabels(translate: Translate): StockReceivingLabels {
  return {
    title: translate('ui.stock_receiving.title'),
    receiptTitle: translate('ui.stock_receiving.receipt_title'),
    countTitle: translate('ui.stock_receiving.count_title'),
    ingredient: translate('ui.stock_receiving.ingredient'),
    selectIngredient: translate('ui.stock_receiving.select_ingredient'),
    quantity: translate('ui.stock_receiving.quantity'),
    unit: translate('ui.stock_receiving.unit'),
    units: {
      kg: translate('ui.stock_receiving.unit_kg'),
      l: translate('ui.stock_receiving.unit_l'),
      count: translate('ui.stock_receiving.unit_count'),
    },
    lotCode: translate('ui.stock_receiving.lot_code'),
    stockLot: translate('ui.stock_receiving.stock_lot'),
    selectLot: translate('ui.stock_receiving.select_lot'),
    lotOption: (lot) =>
      translate('ui.stock_receiving.lot_option', {
        ingredient: lot.ingredient_name,
        lot: lot.lot_code,
      }),
    currentStock: (lot) =>
      translate('ui.stock_receiving.current_stock', { quantity: lot.quantity, unit: lot.unit }),
    receive: translate('ui.stock_receiving.receive'),
    count: translate('ui.stock_receiving.count'),
    retry: translate('ui.stock_receiving.retry'),
    loading: translate('ui.stock_receiving.loading'),
    loadError: translate('ui.stock_receiving.load_error'),
    noLots: translate('ui.stock_receiving.no_lots'),
    noIngredients: translate('ui.stock_receiving.no_ingredients'),
    denied: translate('ui.stock_receiving.denied'),
    readOnly: translate('ui.stock_receiving.read_only'),
    staleWorkspace: translate('ui.stock_receiving.stale_workspace'),
    changeWorkspace: translate('ui.stock_receiving.change_workspace'),
    conflict: translate('ui.stock_receiving.conflict'),
    alreadyCommitted: translate('ui.stock_receiving.already_committed'),
    refresh: translate('ui.stock_receiving.refresh'),
    newOperation: translate('ui.stock_receiving.new_operation'),
    validation: translate('ui.stock_receiving.validation'),
    validationErrors: (issues) =>
      issues.map(() => translate('ui.stock_receiving.validation_issue')),
    invalidQuantity: translate('ui.stock_receiving.invalid_quantity'),
    error: translate('ui.stock_receiving.error'),
    submitting: translate('ui.stock_receiving.submitting'),
    completed: translate('ui.stock_receiving.completed'),
    receiptResult: (result) =>
      translate('ui.stock_receiving.receipt_result', { lot: result.lot.lot_code }),
    countResult: (result) =>
      translate('ui.stock_receiving.count_result', { quantity: result.movement.quantity }),
    negativeStock: (warning) =>
      translate('ui.stock_receiving.negative_stock', {
        ingredient: warning.ingredient_name,
        quantity: warning.quantity,
      }),
  };
}

export function searchLabels(translate: Translate): SearchLabels {
  return {
    title: translate('ui.search.title'),
    query: translate('ui.search.query'),
    category: translate('ui.search.category'),
    all: translate('ui.search.all'),
    categories: {
      recipe: translate('ui.search.category_recipe'),
      batch: translate('ui.search.category_batch'),
      ingredient: translate('ui.search.category_ingredient'),
      stock: translate('ui.search.category_stock'),
      customer: translate('ui.search.category_customer'),
      supplier: translate('ui.search.category_supplier'),
      sales_order: translate('ui.search.category_sales_order'),
      purchase_order: translate('ui.search.category_purchase_order'),
      shipment: translate('ui.search.category_shipment'),
      finished_lot: translate('ui.search.category_finished_lot'),
    },
    ingredientKinds: {
      fermentable: translate('ui.inventory.kind_fermentable'),
      hop: translate('ui.inventory.kind_hop'),
      yeast: translate('ui.inventory.kind_yeast'),
      misc: translate('ui.inventory.kind_misc'),
    },
    initial: translate('ui.search.initial'),
    loading: translate('ui.search.loading'),
    empty: translate('ui.search.empty'),
    results: translate('ui.search.results'),
    forbidden: translate('ui.search.forbidden'),
    error: translate('ui.search.error'),
    retry: translate('ui.search.retry'),
    queryTooLong: translate('ui.search.query_too_long'),
  };
}

export function styleComparisonLabels(translate: Translate): StyleComparisonLabels {
  return {
    title: translate('ui.style_comparison.title'),
    firstGuide: translate('ui.style_comparison.first_guide'),
    secondGuide: translate('ui.style_comparison.second_guide'),
    firstStyle: translate('ui.style_comparison.first_style'),
    secondStyle: translate('ui.style_comparison.second_style'),
    chooseGuide: translate('ui.style_comparison.choose_guide'),
    chooseStyle: translate('ui.style_comparison.choose_style'),
    loading: translate('ui.style_comparison.loading'),
    emptyGuides: translate('ui.style_comparison.empty_guides'),
    emptyStyles: translate('ui.style_comparison.empty_styles'),
    unavailableValues: translate('ui.style_comparison.unavailable_values'),
    error: translate('ui.style_comparison.error'),
    access: translate('ui.style_comparison.access'),
    retry: translate('ui.style_comparison.retry'),
    metric: translate('ui.style_comparison.metric'),
    recipe: translate('ui.style_comparison.recipe'),
    table: translate('ui.style_comparison.table'),
    missing: translate('ui.style_comparison.missing'),
    guide: (guide) => `${guide.name} ${guide.year ?? ''}`.trim(),
    style: (style) => (style.code ? `${style.code} · ${style.name}` : style.name),
    metricName: (metric) => translate(METRIC_KEYS[metric]),
    recipeValue: (metric, values) => recipeStyleValue(translate, metric, values),
    range: (metric, style) => styleRange(translate, metric, style),
  };
}

export function startBatchLabels(translate: Translate): StartBatchLabels {
  return {
    title: translate('ui.start_batch.title'),
    version: translate('ui.start_batch.version'),
    versionNumber: (number) => translate('ui.start_batch.version_number', { number }),
    name: translate('ui.start_batch.name'),
    plannedDate: translate('ui.start_batch.planned_date'),
    targetVolume: translate('ui.start_batch.target_volume'),
    invalidVolume: translate('ui.start_batch.invalid_volume'),
    create: translate('ui.start_batch.create'),
    retry: translate('ui.start_batch.retry'),
    loading: translate('ui.start_batch.loading'),
    empty: translate('ui.start_batch.empty'),
    loadError: translate('ui.start_batch.load_error'),
    denied: translate('ui.start_batch.denied'),
    readOnly: translate('ui.start_batch.read_only'),
    conflict: translate('ui.start_batch.conflict'),
    workCommitted: translate('ui.start_batch.work_committed'),
    error: translate('ui.start_batch.error'),
    submitting: translate('ui.start_batch.submitting'),
    created: translate('ui.start_batch.created'),
  };
}

export function waterProfileLabels(translate: Translate): WaterProfileText {
  return {
    title: translate('ui.water_profiles.title'),
    source: translate('ui.water_profiles.source'),
    target: translate('ui.water_profiles.target'),
    loading: translate('ui.water_profiles.loading'),
    loadError: translate('ui.water_profiles.load_error'),
    empty: translate('ui.water_profiles.empty'),
    retry: translate('ui.water_profiles.retry'),
    denied: translate('ui.water_profiles.denied'),
    readOnly: translate('ui.water_profiles.read_only'),
    stale: translate('ui.water_profiles.stale'),
    changeWorkspace: translate('ui.water_profiles.change_workspace'),
    name: translate('ui.water_profiles.name'),
    kind: translate('ui.water_profiles.kind'),
    calcium: translate('ui.water_profiles.calcium'),
    magnesium: translate('ui.water_profiles.magnesium'),
    sodium: translate('ui.water_profiles.sodium'),
    chloride: translate('ui.water_profiles.chloride'),
    sulfate: translate('ui.water_profiles.sulfate'),
    bicarbonate: translate('ui.water_profiles.bicarbonate'),
    alkalinity: translate('ui.water_profiles.alkalinity'),
    ph: translate('ui.water_profiles.ph'),
    sourceDocument: translate('ui.water_profiles.source_document'),
    notes: translate('ui.water_profiles.notes'),
    create: translate('ui.water_profiles.create'),
    edit: translate('ui.water_profiles.edit'),
    cancel: translate('ui.water_profiles.cancel'),
    save: translate('ui.water_profiles.save'),
    select: translate('ui.water_profiles.select'),
    validation: translate('ui.water_profiles.validation'),
    invalidValues: translate('ui.water_profiles.invalid_values'),
    staleSave: translate('ui.water_profiles.stale_save'),
    conflict: translate('ui.water_profiles.conflict'),
    inProgress: translate('ui.water_profiles.in_progress'),
    idempotencyConflict: translate('ui.water_profiles.idempotency_conflict'),
    error: translate('ui.water_profiles.error'),
    saved: translate('ui.water_profiles.saved'),
  };
}

export function equipmentLabels(translate: Translate): EquipmentText {
  return {
    title: translate('ui.equipment.title'),
    subtitle: translate('ui.equipment.subtitle'),
    wizardTitle: translate('ui.equipment.wizard_title'),
    openWizard: translate('ui.equipment.open_wizard'),
    loading: translate('ui.equipment.loading'),
    error: translate('ui.equipment.error'),
    empty: translate('ui.equipment.empty'),
    retry: translate('ui.equipment.retry'),
    defaultLabel: translate('ui.equipment.default_label'),
    batchVolume: translate('ui.equipment.batch_volume'),
    kettleVolume: translate('ui.equipment.kettle_volume'),
    efficiency: translate('ui.equipment.efficiency'),
    method: translate('ui.equipment.method'),
    name: translate('ui.equipment.name'),
    allGrain: translate('ui.equipment.all_grain'),
    biab: translate('ui.equipment.biab'),
    extract: translate('ui.equipment.extract'),
    create: translate('ui.equipment.create'),
    cancel: translate('ui.equipment.cancel'),
    created: translate('ui.equipment.created'),
    close: translate('ui.equipment.close'),
    invalidFields: translate('ui.equipment.invalid_fields'),
    fieldInvalid: translate('ui.equipment.field_invalid'),
  };
}

export function batchListLabels(translate: Translate): BatchText {
  return {
    title: translate('ui.batches.title'),
    loading: translate('ui.batches.loading'),
    error: translate('ui.batches.error'),
    empty: translate('ui.batches.empty'),
    retry: translate('ui.batches.retry'),
    loadMore: translate('ui.batches.load_more'),
    search: translate('ui.batches.search'),
    stage: translate('ui.batches.stage'),
    allStages: translate('ui.batches.all_stages'),
    summary: translate('ui.batches.summary'),
    close: translate('ui.batches.close'),
    planned: translate('ui.batches.planned'),
    brewing: translate('ui.batches.brewing'),
    fermenting: translate('ui.batches.fermenting'),
    conditioning: translate('ui.batches.conditioning'),
    packaging: translate('ui.batches.packaging'),
    completed: translate('ui.batches.completed'),
    cancelled: translate('ui.batches.cancelled'),
    volume: translate('ui.batches.volume'),
    plannedVolume: translate('ui.batches.planned_volume'),
    actualVolume: translate('ui.batches.actual_volume'),
    stepsDone: translate('ui.batches.steps_done'),
    openBrewDay: translate('ui.batches.open_brew_day'),
    backToSummary: translate('ui.batches.back_to_summary'),
    batchName: translate('ui.batches.batch_name'),
    brewDay: {
      title: translate('ui.batches.brew_day_title'),
      activeStep: translate('ui.batches.brew_day_active_step'),
      steps: translate('ui.batches.brew_day_steps'),
      loading: translate('ui.batches.brew_day_loading'),
      loadError: translate('ui.batches.brew_day_load_error'),
      retry: translate('ui.batches.brew_day_retry'),
      empty: translate('ui.batches.brew_day_empty'),
      statuses: {
        pending: translate('ui.batches.brew_day_status_pending'),
        running: translate('ui.batches.brew_day_status_running'),
        done: translate('ui.batches.brew_day_status_done'),
        skipped: translate('ui.batches.brew_day_status_skipped'),
      },
      unknownStatus: translate('ui.batches.brew_day_unknown_status'),
      start: translate('ui.batches.brew_day_start'),
      finish: translate('ui.batches.brew_day_finish'),
      readOnly: translate('ui.batches.brew_day_read_only'),
      actionError: translate('ui.batches.brew_day_action_error'),
      staleAction: translate('ui.batches.brew_day_stale_action'),
      packageCreated: (version) => translate('ui.batches.brew_day_package_created', { version }),
      packageError: translate('ui.batches.brew_day_package_error'),
      actualStart: translate('ui.batches.brew_day_actual_start'),
      actualEnd: translate('ui.batches.brew_day_actual_end'),
    },
  };
}

export function connectedAppsLabels(translate: Translate): ConnectedAppsLabels {
  return {
    title: translate('ui.connected_apps.title'),
    loading: translate('ui.connected_apps.loading'),
    loadError: translate('ui.connected_apps.error_title'),
    retry: translate('ui.connected_apps.retry'),
    empty: translate('ui.connected_apps.empty_title'),
    appName: translate('ui.connected_apps.app_name'),
    workspace: translate('ui.connected_apps.workspace'),
    scopes: translate('ui.connected_apps.scopes'),
    scopeName: (scope) => {
      const key = scopeTextKey(scope);
      return key ? translate(key as TextKey) : scope;
    },
    lastUsed: translate('ui.connected_apps.last_used'),
    neverUsed: translate('ui.connected_apps.never_used'),
    remove: translate('ui.connected_apps.remove'),
    confirm: translate('ui.connected_apps.confirm_remove'),
    cancel: translate('ui.connected_apps.confirm_cancel'),
    removing: translate('ui.connected_apps.removing'),
    removeError: translate('ui.connected_apps.error_revoke'),
    agent: {
      title: translate('ui.connected_apps.agent_title'),
      intro: translate('ui.connected_apps.agent_intro'),
      address: translate('ui.connected_apps.agent_address'),
      copy: translate('ui.connected_apps.agent_copy'),
      copied: translate('ui.connected_apps.agent_copied'),
      copyError: translate('ui.connected_apps.agent_copy_error'),
      steps: [
        translate('ui.connected_apps.agent_step_open'),
        translate('ui.connected_apps.agent_step_paste'),
        translate('ui.connected_apps.agent_step_sign_in'),
      ],
      cost: translate('ui.connected_apps.agent_cost'),
    },
  };
}

export function subscriptionDetailsLabels(translate: Translate): SubscriptionDetailsLabels {
  return {
    title: translate('ui.subscription.title'),
    loading: translate('ui.subscription.loading'),
    errorTitle: translate('ui.subscription.error_title'),
    retry: translate('ui.subscription.retry'),
    emptyTitle: translate('ui.subscription.empty_title'),
    emptyBody: translate('ui.subscription.empty_body'),
    plan: translate('ui.subscription.plan'),
    state: translate('ui.subscription.state'),
    trialEnd: translate('ui.subscription.trial_end'),
    seats: translate('ui.subscription.seats'),
    checkout: translate('ui.subscription.checkout'),
    portal: translate('ui.subscription.portal'),
    pending: translate('ui.subscription.pending'),
    billingUnavailable: translate('ui.subscription.billing_unavailable'),
    alreadySubscribed: translate('ui.subscription.already_subscribed'),
    appStoreNotice: translate('ui.subscription.app_store_notice'),
  };
}
