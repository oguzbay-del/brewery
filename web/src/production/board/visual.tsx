import { createRoot } from 'react-dom/client';
import { formatGravity, formatNumber, withUnit } from '../../i18n/numbers';
import ProductionBoard, { type ProductionBoardLabels } from './ProductionBoard';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.dataset.theme = query.get('theme') ?? 'light';

const labels: ProductionBoardLabels =
  locale === 'tr'
    ? {
        title: 'Üretim panosu',
        limitation:
          'Kap ve parti bağlantısı sözleşmede doğrulanmadığı için listeler ayrı gösterilir.',
        vessels: 'Kaplar',
        batches: 'Partiler',
        loading: 'Yükleniyor',
        error: 'Veriler yüklenemedi.',
        denied: 'Erişim izni yok.',
        emptyVessels: 'Kap yok.',
        emptyBatches: 'Parti yok.',
        retry: 'Tekrar dene',
        more: 'Daha fazla',
        cleaningStatus: 'Kayıtlı yıkama durumu:',
        unknownStatus: 'Bilinmeyen',
        dataStale: (time) => `Veri eski · ${time}`,
        gravity: (sg) => `SG ${formatGravity(sg, 'tr')}`,
        temperature: (celsius) => withUnit(formatNumber(celsius, undefined, 'tr'), '°C'),
        day: (day) => `${day}. gün`,
        due: (time) => `Zamanı ${time}`,
        emptyTank: 'Boş',
        batchStages: {
          fermenting: 'Fermantasyon',
          conditioning: 'Dinlendirme',
        },
        cleaningStatuses: {
          clean: 'Temiz',
          needs_clean: 'Yıkanmalı',
        },
      }
    : {
        title: 'Production board',
        limitation: 'Vessel-to-batch links are unavailable, so the verified lists stay separate.',
        vessels: 'Vessels',
        batches: 'Batches',
        loading: 'Loading',
        error: 'Could not load data.',
        denied: 'Access denied.',
        emptyVessels: 'No vessels.',
        emptyBatches: 'No batches.',
        retry: 'Retry',
        more: 'Load more',
        cleaningStatus: 'Recorded cleaning status:',
        unknownStatus: 'Unknown',
        dataStale: (time) => `Data is old · ${time}`,
        gravity: (sg) => `SG ${formatGravity(sg, 'en')}`,
        temperature: (celsius) => withUnit(formatNumber(celsius, undefined, 'en'), '°C'),
        day: (day) => `Day ${day}`,
        due: (time) => `Due ${time}`,
        emptyTank: 'Empty',
        batchStages: {
          fermenting: 'Fermenting',
          conditioning: 'Conditioning',
        },
        cleaningStatuses: {
          clean: 'Clean',
          needs_clean: 'Needs cleaning',
        },
      };

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(<ProductionBoard workspaceId="visual-workspace" allowed labels={labels} />);
