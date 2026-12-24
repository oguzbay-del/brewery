import { BATCH_SCREENS } from './batches';
import type { Screen } from './harness';
import { PRODUCTION_SCREENS } from './production';
import { RECIPE_SCREENS } from './recipes';
import { ACCOUNT_SCREENS, SETTINGS_SCREENS } from './settings';

export const SCREENS: Screen[] = [
  ...RECIPE_SCREENS,
  ...BATCH_SCREENS,
  ...PRODUCTION_SCREENS,
  ...SETTINGS_SCREENS,
  ...ACCOUNT_SCREENS,
];
