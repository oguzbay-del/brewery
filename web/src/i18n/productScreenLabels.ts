import type { PaperTransferLabels } from '../batches/paper/PaperTransfer';
import type { BoilProgramLabels } from '../recipes/boil/BoilProgram';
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
