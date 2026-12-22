import { fermentationLabels } from '../../i18n/productScreenLabels';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { useModuleAccess, type ModuleAccess } from '../../modules/ModulesProvider';
import { FermentationChartPanel } from './FermentationChartPanel';
import FermentationMeasurements from './FermentationMeasurements';

export interface E06RouteProps {
  workspaceId: string;
  batchId: string;
}

function hostWritePermissionFor(moduleAccess: ModuleAccess): 'granted' | 'denied' | 'unknown' {
  if (moduleAccess === 'on') return 'granted';
  if (moduleAccess === 'read_only') return 'denied';
  return 'unknown';
}

export function E06Route({ workspaceId, batchId }: E06RouteProps) {
  const moduleAccess = useModuleAccess('core');
  const translate = useTranslate();
  const locale = useLocale();

  return (
    <FermentationMeasurements
      workspaceId={workspaceId}
      batchId={batchId}
      moduleAccess={moduleAccess}
      hostWritePermission={hostWritePermissionFor(moduleAccess)}
      labels={fermentationLabels(translate)}
      locale={locale}
      renderChart={(items) => (
        <FermentationChartPanel
          workspaceId={workspaceId}
          batchId={batchId}
          measurements={items}
          locale={locale}
        />
      )}
    />
  );
}
