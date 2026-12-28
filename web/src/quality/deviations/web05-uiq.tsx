import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import LotTraceability from '../../production/traceability/LotTraceability';
import type { LotTraceabilityLabels } from '../../production/traceability/LotTraceability';
import HowCalculated from '../../recipes/explanation/HowCalculated';
import type { HowCalculatedLabels } from '../../recipes/explanation/HowCalculated';
import '../../styles/tokens.css';
import BatchDeviations from './BatchDeviations';
import type { BatchDeviationsLabels } from './BatchDeviations';
import './web05-uiq.css';
import { Heading } from '../../kit/Elements/Elements';

const isTurkish = new URLSearchParams(window.location.search).get('locale') === 'tr';

const text = <T,>(turkish: T, english: T): T => (isTurkish ? turkish : english);

window.fetch = async (input: RequestInfo | URL): Promise<Response> => {
  const path = new URL(String(input), window.location.origin).pathname;
  let body: unknown;
  if (path.endsWith('/actuals')) {
    body = {
      items: [
        {
          id: 'actual-1',
          actual_amount_kg: 4.6,
          planned_amount_kg: 4.5,
          deviation_kg: 0.1,
          deviation_pct: 2.2,
          line_id: 'line-1',
          line_kind: 'fermentable',
          line_name: 'Pale malt with a long localized ingredient name',
          notes: 'Server record',
          substitute_ingredient_id: null,
          updated_at: '2026-11-28T09:00:00Z',
          version: 1,
        },
      ],
      next_cursor: null,
    };
  } else if (path.includes('/recall/lots/')) {
    body = {
      items: [
        {
          id: 'container-1',
          serial_number: 'KEG-0001',
          package_type_name: 'Reusable keg 20 L',
          status: 'filled',
          volume_l: 20,
          filled_at: '2026-11-28T09:00:00Z',
          last_fill_line_id: 'fill-1',
          out_note: null,
        },
      ],
      next_cursor: null,
    };
  } else if (path.includes('/recipe-versions/')) {
    body = {
      id: 'version-1',
      number: 3,
      status: 'approved',
      batch_volume_l: 23,
      boil_time_min: 60,
      efficiency_pct: 72,
      calc_summary: {
        og_sg: 1.052,
        fg_sg: 1.012,
        abv_pct: 5.4,
        ibu: 38,
        color_srm: 7.2,
        est_cells_ml: 0,
        source: 'engine',
        engine_version: '1.0.0',
        schema_version: 1,
      },
    };
  } else {
    return new Response(JSON.stringify({ code: 'not_found', status: 404, title: 'Not found' }), {
      status: 404,
      headers: { 'content-type': 'application/problem+json' },
    });
  }
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};

const deviationLabels: BatchDeviationsLabels = {
  title: text('Malzeme sapmaları', 'Ingredient deviations'),
  loading: text('Yükleniyor', 'Loading'),
  empty: text('Sapma yok', 'No deviations'),
  error: text('Yükleme başarısız', 'Load failed'),
  denied: text('Erişim yok', 'Access denied'),
  retry: text('Tekrar dene', 'Retry'),
  previous: text('Önceki', 'Previous'),
  next: text('Sonraki', 'Next'),
  ingredient: text('Malzeme', 'Ingredient'),
  planned: text('Plan', 'Planned'),
  actual: text('Gerçekleşen', 'Actual'),
  deviation: text('Sapma', 'Difference'),
  notes: text('Not', 'Notes'),
  unknown: text('Bilinmiyor', 'Unknown'),
  amountUnit: 'kg',
  unspecifiedAmountUnit: text('birim', 'units'),
  percentUnit: '%',
};

const traceLabels: LotTraceabilityLabels = {
  title: text('Lot izlenebilirliği', 'Lot traceability'),
  lot: 'Lot',
  loading: text('Yükleniyor', 'Loading'),
  empty: text('Kap yok', 'No containers'),
  error: text('Yükleme başarısız', 'Load failed'),
  denied: text('Erişim yok', 'Access denied'),
  retry: text('Tekrar dene', 'Retry'),
  previous: text('Önceki', 'Previous'),
  next: text('Sonraki', 'Next'),
  serial: text('Seri', 'Serial'),
  packageType: text('Ambalaj', 'Package'),
  status: text('Durum', 'Status'),
  volume: text('Hacim', 'Volume'),
  filledAt: text('Doldurma', 'Filled'),
  note: text('Not', 'Note'),
  unknown: text('Bilinmiyor', 'Unknown'),
  volumeUnit: 'L',
};

const calculationLabels: HowCalculatedLabels = {
  title: text('Nasıl hesaplandı', 'How calculated'),
  version: (number) => text(`Sürüm ${number}`, `Version ${number}`),
  loading: text('Yükleniyor', 'Loading'),
  unavailable: text('Sunucu hesaplaması yok', 'No server calculation'),
  error: text('Yükleme başarısız', 'Load failed'),
  denied: text('Erişim yok', 'Access denied'),
  retry: text('Tekrar dene', 'Retry'),
  batchVolume: text('Parti hacmi', 'Batch volume'),
  boilTime: text('Kaynatma süresi', 'Boil time'),
  efficiency: text('Verim', 'Efficiency'),
  serverResult: text('Sunucu sonucu', 'Server result'),
  source: text('Kaynak', 'Source'),
  engineVersion: text('Hesap motoru', 'Engine'),
  results: {
    og_sg: 'OG',
    fg_sg: 'FG',
    abv_pct: text('Alkol', 'ABV'),
    ibu: 'IBU',
    color_srm: text('Renk', 'Color'),
    honey_pct: text('Bal', 'Honey'),
    est_cells_ml: text('Hücre / mL', 'Cells / mL'),
  },
  volumeUnit: 'L',
  timeUnit: text('dk', 'min'),
  percentUnit: '%',
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="web05-uiq">
      <Heading level={1}>WEB-05 UIQ</Heading>
      <BatchDeviations workspaceId="workspace" batchId="batch" canRead labels={deviationLabels} />
      <LotTraceability
        workspaceId="workspace"
        lotId="lot"
        lotName="L-2411 · Citra"
        canRead
        labels={traceLabels}
      />
      <HowCalculated
        workspaceId="workspace"
        versionId="version"
        canRead
        labels={calculationLabels}
      />
    </main>
  </StrictMode>,
);
