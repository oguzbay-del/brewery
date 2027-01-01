import { useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button } from '../kit';
import { getEarliestDelivery } from './operationsApi';
import { WriteError } from './parts';

/** The first day on which the plan has the packages. Without enough data there is no day. */
export function EarliestDelivery({
  workspaceId,
  productId,
  quantity,
}: {
  workspaceId: string;
  productId: string;
  quantity: number;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [answer, setAnswer] = useState<{ question: string; text: string } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // An answer for other values does not show.
  const question = `${productId}:${quantity}`;
  const ask = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const found = await getEarliestDelivery(workspaceId, { product_id: productId, quantity });
      const day = found.date
        ? t(`ui.planning.earliest_${found.basis}`, { date: formatDay(found.date, locale) })
        : t('ui.planning.earliest_not_calculated');
      const undated =
        !found.date && found.undated_quantity > 0
          ? ` ${t('ui.planning.undated_hint', { count: found.undated_quantity })}`
          : '';
      setAnswer({ question, text: `${day}${undated}` });
    } catch (error) {
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        variant="secondary"
        isDisabled={busy || !productId || !(quantity >= 1)}
        onPress={() => void ask()}
      >
        {t('ui.planning.earliest')}
      </Button>
      {answer?.question === question && <p role="status">{answer.text}</p>}
      {failed !== null && <WriteError error={failed} />}
    </>
  );
}
