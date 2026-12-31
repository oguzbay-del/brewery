import { useEffect, useId, useState } from 'react';
import { listBatches, type Batch } from '../../batches/api';
import { useLocale } from '../../i18n/locale';
import { Heading, TextLink } from '../../kit/Elements/Elements';
import { BATCHES_HASH, brewDayHash, fermentationHash } from '../../shell/screenLinks';
import { activeBatchText } from './text';
import './activeBatch.css';

const ACTIVE_STAGES: readonly Batch['stage'][] = [
  'brewing',
  'fermenting',
  'conditioning',
  'packaging',
];

function batchLink(batch: Batch): string {
  if (batch.stage === 'brewing') return brewDayHash(batch.id);
  if (batch.stage === 'fermenting' || batch.stage === 'conditioning') {
    return fermentationHash(batch.id);
  }
  return BATCHES_HASH;
}

/**
 * E11: the newest batch that is in work, above the recipe list. It reads one page of batches.
 * Nothing shows without an active batch or when the read fails.
 */
export function ActiveBatchCard({ workspaceId }: { workspaceId: string }) {
  const text = activeBatchText(useLocale());
  const titleId = useId();
  const [state, setState] = useState<{ workspaceId: string; batch: Batch } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listBatches(workspaceId, { sort: '-id' }, controller.signal).then(
      (page) => {
        const batch = page.items.find((item) => ACTIVE_STAGES.includes(item.stage));
        if (!controller.signal.aborted && batch) setState({ workspaceId, batch });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId]);

  if (state?.workspaceId !== workspaceId) return null;
  const { batch } = state;
  return (
    <section className="active-batch" aria-labelledby={titleId}>
      <Heading level={2} id={titleId}>
        {text.title}
      </Heading>
      <p>
        <strong>{batch.name}</strong> · {batch.code} · {text.stages[batch.stage]}
      </p>
      <TextLink look="button" href={batchLink(batch)}>
        {text.open}
      </TextLink>
    </section>
  );
}
