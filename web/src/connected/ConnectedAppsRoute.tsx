import { connectedAppsLabels } from '../i18n/productScreenLabels';
import { useLocale, useTranslate } from '../i18n/useText';
import { ConnectedAppsScreen } from './ConnectedAppsScreen';

/** Settings › Connected apps (E08) with its catalog labels. */
export default function ConnectedAppsRoute() {
  const translate = useTranslate();
  const locale = useLocale();
  return <ConnectedAppsScreen labels={connectedAppsLabels(translate)} locale={locale} />;
}
