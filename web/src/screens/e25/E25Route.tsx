import { useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import type { WorkspaceMode } from '../../workspace/useWorkspace';
import type { YeastHarvest } from './api';
import { loadYeastData, type YeastData } from './data';
import { E25Screen } from './E25Screen';
import { HarvestForm } from './HarvestForm';
import { e25Text } from './text';
import { Heading, List, ListItem } from '../../kit/Elements/Elements';

export interface E25RouteProps {
  workspaceId: string;
  /** The `batch` query parameter of the link. */
  batchId?: string;
  /** Yeast management is for Business workspaces only. */
  mode?: WorkspaceMode;
  /** False without the `recipe.edit` permission or in a read-only module. */
  canWrite: boolean;
}

type Load = { kind: 'loading' | 'error' | 'permission' } | { kind: 'ready'; data: YeastData };

export function E25Route(props: E25RouteProps) {
  const translate = useTranslate();
  if (props.mode === 'home') {
    return (
      <E25Screen
        state="permission"
        text={{
          ...e25Text(translate),
          permissionTitle: translate('ui.yeast.business_title'),
          permissionDescription: translate('ui.yeast.business_body'),
        }}
      />
    );
  }
  // The key drops the list and the form of the old workspace.
  return <E25Content key={props.workspaceId} {...props} />;
}

/** The harvest chains: from each harvest without a child back to its first known parent. */
function chains(harvests: YeastHarvest[]): YeastHarvest[][] {
  const byId = new Map(harvests.map((harvest) => [harvest.id, harvest]));
  const parents = new Set(harvests.map((harvest) => harvest.parent_harvest_id));
  return harvests
    .filter((harvest) => harvest.parent_harvest_id && !parents.has(harvest.id))
    .map((leaf) => {
      const chain: YeastHarvest[] = [];
      let next: YeastHarvest | undefined = leaf;
      while (next) {
        chain.unshift(next);
        next = next.parent_harvest_id ? byId.get(next.parent_harvest_id) : undefined;
      }
      return chain;
    });
}

function E25Content({ workspaceId, batchId, canWrite }: E25RouteProps) {
  const translate = useTranslate();
  const locale = useLocale();
  const text = e25Text(translate);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadYeastData(workspaceId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', data });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ kind: denied ? 'permission' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  };

  if (load.kind !== 'ready') {
    return <E25Screen text={text} state={load.kind} onRetry={retry} />;
  }

  const { data } = load;
  const yeastNames = new Map(data.yeasts.map((yeast) => [yeast.id, yeast.name]));
  const batchCodes = new Map(data.batches.map((batch) => [batch.id, batch.code]));
  const yeastName = (harvest: YeastHarvest) => yeastNames.get(harvest.strain_id ?? '') ?? '—';
  const batchCode = (harvest: YeastHarvest) => batchCodes.get(harvest.batch_id) ?? '—';
  const date = (value: string) =>
    new Date(value).toLocaleDateString(locale, { dateStyle: 'medium' });
  const fill = (key: string, values: Record<string, string>) =>
    Object.entries(values).reduce(
      (result, [name, value]) => result.replace(`{${name}}`, value),
      translate(key),
    );

  const rows = data.harvests.map((harvest) => ({
    id: harvest.id,
    name: yeastName(harvest),
    strain: batchCode(harvest),
    generation: harvest.generation,
    harvestedAt: date(harvest.harvested_at),
    viabilityLabel:
      harvest.viability_pct === null || harvest.viability_pct === undefined
        ? '—'
        : fill('ui.yeast.viability_pct', { value: harvest.viability_pct.toLocaleString(locale) }),
    amountLabel: fill('ui.yeast.amount_ml', { amount: harvest.amount_ml.toLocaleString(locale) }),
  }));
  const lineage = chains(data.harvests);

  return (
    <E25Screen
      text={text}
      rows={rows}
      form={
        <HarvestForm
          workspaceId={workspaceId}
          data={data}
          batchId={batchId}
          canWrite={canWrite}
          harvestLabel={(harvest) =>
            fill('ui.yeast.option', {
              name: yeastName(harvest),
              generation: String(harvest.generation),
              date: date(harvest.harvested_at),
            })
          }
          // The list stays on the screen while the new data loads.
          onSaved={() => setAttempt((value) => value + 1)}
        />
      }
      lineage={
        lineage.length > 0 && (
          <section className="e25-lineage" aria-labelledby="e25-lineage-title">
            <Heading level={2} className="e25-subtitle" id="e25-lineage-title">
              {translate('ui.yeast.lineage')}
            </Heading>
            {lineage.map((chain) => {
              const leaf = chain[chain.length - 1]!;
              return (
                <div key={leaf.id}>
                  <Heading level={3} className="e25-strain">
                    {yeastName(leaf)}
                  </Heading>
                  <List ordered className="e25-chain">
                    {chain.map((harvest) => (
                      <ListItem key={harvest.id}>
                        {fill('ui.yeast.lineage_item', {
                          batch: batchCode(harvest),
                          generation: String(harvest.generation),
                        })}
                      </ListItem>
                    ))}
                  </List>
                </div>
              );
            })}
          </section>
        )
      }
    />
  );
}
