import type { E25Text } from './E25Screen';

type Translate = (key: string) => string;

export function e25Text(translate: Translate): E25Text {
  return {
    title: translate('ui.yeast.title'),
    description: translate('ui.yeast.description'),
    tableLabel: translate('ui.yeast.table_label'),
    columnName: translate('ui.yeast.column_yeast'),
    columnStrain: translate('ui.yeast.column_source'),
    columnGeneration: translate('ui.yeast.column_generation'),
    columnHarvestedAt: translate('ui.yeast.column_harvested'),
    columnViability: translate('ui.yeast.column_viability'),
    columnAmount: translate('ui.yeast.column_amount'),
    // The route has no status column, no row action and no generation limit.
    columnStatus: '',
    harvestAction: translate('ui.yeast.harvest'),
    harvestNoteLabel: translate('ui.yeast.notes'),
    harvestNoteDescription: '',
    retryAction: translate('ui.yeast.retry'),
    loadingTitle: translate('ui.yeast.loading'),
    emptyTitle: translate('ui.yeast.empty_title'),
    emptyDescription: translate('ui.yeast.empty_body'),
    errorTitle: translate('ui.yeast.error_title'),
    errorDescription: translate('ui.yeast.error_body'),
    permissionTitle: translate('ui.yeast.denied_title'),
    permissionDescription: translate('ui.yeast.denied_body'),
    generationLimitTitle: '',
    generationLimitDescription: '',
  };
}
