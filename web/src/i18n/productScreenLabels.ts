import type { InvitationLabels, SharedDeviceSwitchLabels } from '../access';
import type { PaperTransferLabels } from '../batches/paper/PaperTransfer';
import type { LotTraceabilityLabels } from '../production/traceability/LotTraceability';
import type { BatchDeviationsLabels } from '../quality/deviations/BatchDeviations';
import type { AlternativeRecipeLabels } from '../recipes/alternative';
import type { BoilProgramLabels } from '../recipes/boil/BoilProgram';
import type { HowCalculatedLabels } from '../recipes/explanation/HowCalculated';
import type { MashScreenLabels } from '../recipes/mash/MashScreen';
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
