import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import type { Ingredient } from './api';

const OILS = ['myrcene', 'humulene', 'caryophyllene', 'farnesene'] as const;

/** E17: alpha range, oils and aroma of a hop (concept pane `pane-ing`). The server gives each value. */
export function HopProfile({ detail }: { detail: Ingredient['detail'] }) {
  const translate = useTranslate();
  const format = new Intl.NumberFormat(useLocale(), { maximumFractionDigits: 2 });
  const values: Record<string, unknown> = detail;
  const number = (field: string): number | null => {
    const value = values[field];
    return typeof value === 'number' ? value : null;
  };
  const range = (low: number | null, high: number | null): string | null => {
    if (low !== null && high !== null) {
      return low === high ? format.format(low) : `${format.format(low)}–${format.format(high)}`;
    }
    if (high !== null) return translate('ui.hop_profile.up_to', { value: format.format(high) });
    if (low !== null) return translate('ui.hop_profile.at_least', { value: format.format(low) });
    return null;
  };
  const percent = (value: string) => translate('ui.hop_profile.percent', { value });

  const alpha = range(number('alpha_min_pct'), number('alpha_max_pct'));
  const oil = range(number('total_oil_min_ml_per_100g'), number('total_oil_max_ml_per_100g'));
  const shares = OILS.flatMap((name) => {
    const value = number(`${name}_pct`);
    return value === null
      ? []
      : [`${translate(`ui.hop_profile.${name}`)} ${percent(format.format(value))}`];
  });
  const aroma = Array.isArray(values.aroma)
    ? values.aroma.filter((code): code is string => typeof code === 'string')
    : [];
  const none = <p>{translate('ui.hop_profile.none')}</p>;

  return (
    <div className="inventory-hop">
      {alpha && (
        <section>
          <h4>{translate('ui.hop_profile.alpha')}</h4>
          <p>{percent(alpha)}</p>
        </section>
      )}
      <section>
        <h4>{translate('ui.hop_profile.oil')}</h4>
        {oil ? (
          <p>
            {oil} {translate('ui.hop_profile.oil_unit')}
          </p>
        ) : (
          shares.length === 0 && none
        )}
        {shares.length > 0 && (
          <p>
            {translate('ui.hop_profile.oil_shares')}: {shares.join(', ')}
          </p>
        )}
      </section>
      <section>
        <h4>{translate('ui.hop_profile.aroma')}</h4>
        {aroma.length > 0 ? (
          <p>{aroma.map((code) => translate(`ui.hop_aroma.${code}`)).join(', ')}</p>
        ) : (
          none
        )}
      </section>
    </div>
  );
}
