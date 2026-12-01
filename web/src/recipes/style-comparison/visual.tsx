import { createRoot } from 'react-dom/client';
import StyleComparison, { type StyleComparisonLabels } from './StyleComparison';
import type { RecipeStyleValues, Style } from './api';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.lang = locale;
document.documentElement.dataset.theme = query.get('theme') ?? 'light';

type MetricKey = 'og' | 'fg' | 'ibu' | 'color' | 'abv' | 'co2';

const labels: StyleComparisonLabels =
  locale === 'tr'
    ? {
        title: 'Stil kılavuzu karşılaştırması',
        firstGuide: 'Birinci kılavuz',
        secondGuide: 'İkinci kılavuz',
        firstStyle: 'Birinci stil',
        secondStyle: 'İkinci stil',
        chooseGuide: 'Kılavuz seç',
        chooseStyle: 'Stil seç',
        loading: 'Yükleniyor',
        emptyGuides: 'Stil kılavuzu yok',
        emptyStyles: 'Bu kılavuzda stil yok',
        unavailableValues: 'Tarif değerleri yok.',
        error: 'İstek başarısız',
        access: 'Erişim izni yok',
        retry: 'Tekrar dene',
        metric: 'Ölçüm',
        recipe: 'Tarif',
        table: 'Stil aralığı tablosu',
        missing: 'Yok',
        guide: (guide) => `${guide.name} ${guide.year ?? ''}`.trim(),
        style: (style) => (style.code ? `${style.code} · ${style.name}` : style.name),
        metricName: (metric) =>
          ({ og: 'OG', fg: 'FG', ibu: 'IBU', color: 'Renk', abv: 'ABV', co2: 'CO₂' })[metric],
        recipeValue: recipeValue,
        range: range,
      }
    : {
        title: 'Style guide comparison',
        firstGuide: 'First guide',
        secondGuide: 'Second guide',
        firstStyle: 'First style',
        secondStyle: 'Second style',
        chooseGuide: 'Choose guide',
        chooseStyle: 'Choose style',
        loading: 'Loading',
        emptyGuides: 'No style guides',
        emptyStyles: 'No styles in this guide',
        unavailableValues: 'Recipe values are unavailable.',
        error: 'Request failed',
        access: 'Access denied',
        retry: 'Retry',
        metric: 'Metric',
        recipe: 'Recipe',
        table: 'Style range table',
        missing: 'Unavailable',
        guide: (guide) => `${guide.name} ${guide.year ?? ''}`.trim(),
        style: (style) => (style.code ? `${style.code} · ${style.name}` : style.name),
        metricName: (metric) =>
          ({ og: 'OG', fg: 'FG', ibu: 'IBU', color: 'Color', abv: 'ABV', co2: 'CO₂' })[metric],
        recipeValue: recipeValue,
        range: range,
      };

function recipeValue(metric: MetricKey, values: RecipeStyleValues): string {
  const value = {
    og: values.og_sg,
    fg: values.fg_sg,
    ibu: values.ibu,
    color: values.color_srm,
    abv: values.abv_pct,
    co2: null,
  }[metric];
  return value == null ? '' : String(value);
}

function range(metric: MetricKey, style: Style): string {
  const pair = {
    og: [style.og_min_sg, style.og_max_sg],
    fg: [style.fg_min_sg, style.fg_max_sg],
    ibu: [style.ibu_min, style.ibu_max],
    color: [style.srm_min, style.srm_max],
    abv: [style.abv_min_pct, style.abv_max_pct],
    co2: [style.co2_min_vols, style.co2_max_vols],
  }[metric];
  return pair[0] == null || pair[1] == null ? '' : `${pair[0]}–${pair[1]}`;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StyleComparison workspaceId="visual-workspace" recipeVersionId="version-1" labels={labels} />,
);
