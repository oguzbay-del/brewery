import { fermentationLabels } from '../../i18n/productScreenLabels';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { useModuleAccess, type ModuleAccess } from '../../modules/ModulesProvider';
import { FermentationChartPanel } from './FermentationChartPanel';
import FermentationMeasurements from './FermentationMeasurements';
import PackageAction from './PackageAction';

export interface E06RouteProps {
  workspaceId: string;
  batchId: string;
  /** Permission `batch.record`: the user may move the batch. */
  canRecord?: boolean;
  /** Permission `container.status`: the user may record a packaging run. */
  canFill?: boolean;
}

function hostWritePermissionFor(moduleAccess: ModuleAccess): 'granted' | 'denied' | 'unknown' {
  if (moduleAccess === 'on') return 'granted';
  if (moduleAccess === 'read_only') return 'denied';
  return 'unknown';
}

export function E06Route({
  workspaceId,
  batchId,
  canRecord = false,
  canFill = false,
}: E06RouteProps) {
  const moduleAccess = useModuleAccess('core');
  const productionAccess = useModuleAccess('production');
  const translate = useTranslate();
  const locale = useLocale();

  return (
    <div className="fermentation-screen">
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
      {canRecord && moduleAccess === 'on' && (
        <PackageAction
          key={`${workspaceId}/${batchId}`}
          workspaceId={workspaceId}
          batchId={batchId}
          countable={canFill && productionAccess === 'on'}
        />
      )}
    </div>
  );
}
