import type { ChartRange } from './chartModel';

export interface FermentationChartText {
  title: string;
  chartLabel: string;
  rangeLabel: string;
  ranges: Record<ChartRange, string>;
  gravity: string;
  temperature: string;
  target: string;
  targetMissing: string;
  targetError: string;
  noChartData: string;
  summary: (values: {
    gravity: string | null;
    temperature: string | null;
    count: number;
    from: string;
    to: string;
  }) => string;
}

const en: FermentationChartText = {
  title: 'Gravity and temperature',
  chartLabel: 'Chart of gravity and temperature over time',
  rangeLabel: 'Time range',
  ranges: { day: 'Day', week: 'Week', month: 'Month', all: 'All' },
  gravity: 'Gravity (SG)',
  temperature: 'Temperature (°C)',
  target: 'Profile target',
  targetMissing: 'The recipe version has no fermentation profile. The chart shows no target.',
  targetError: 'The fermentation profile could not be loaded. The chart shows no target.',
  noChartData: 'No gravity or temperature measurement yet.',
  summary: ({ gravity, temperature, count, from, to }) =>
    [
      gravity === null ? 'No gravity reading.' : `Latest gravity ${gravity}.`,
      temperature === null
        ? 'No temperature reading.'
        : `Latest temperature ${temperature}\u00a0°C.`,
      `${count} readings from ${from} to ${to}.`,
    ].join(' '),
};

const tr: FermentationChartText = {
  title: 'Yoğunluk ve sıcaklık',
  chartLabel: 'Zamana göre yoğunluk ve sıcaklık grafiği',
  rangeLabel: 'Zaman aralığı',
  ranges: { day: 'Gün', week: 'Hafta', month: 'Ay', all: 'Tümü' },
  gravity: 'Yoğunluk (SG)',
  temperature: 'Sıcaklık (°C)',
  target: 'Profil hedefi',
  targetMissing: 'Tarif sürümünde fermantasyon profili yok. Grafik hedef göstermiyor.',
  targetError: 'Fermantasyon profili yüklenemedi. Grafik hedef göstermiyor.',
  noChartData: 'Henüz yoğunluk veya sıcaklık ölçümü yok.',
  summary: ({ gravity, temperature, count, from, to }) =>
    [
      gravity === null ? 'Yoğunluk ölçümü yok.' : `Son yoğunluk ${gravity}.`,
      temperature === null ? 'Sıcaklık ölçümü yok.' : `Son sıcaklık ${temperature}\u00a0°C.`,
      `${from} ile ${to} arasında ${count} ölçüm.`,
    ].join(' '),
};

export function fermentationChartText(locale: string): FermentationChartText {
  return locale.toLowerCase().startsWith('tr') ? tr : en;
}
