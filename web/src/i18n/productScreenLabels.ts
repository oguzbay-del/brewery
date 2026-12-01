import type { PaperTransferLabels } from '../batches/paper/PaperTransfer';
import type { BoilProgramLabels } from '../recipes/boil/BoilProgram';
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
