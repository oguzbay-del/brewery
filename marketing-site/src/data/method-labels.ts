import type { MethodLabels } from '../components/MethodReference.astro';

/**
 * Labels for the calculation method blocks.
 * EN and TR sets live in one file so the two languages cannot drift apart.
 */

export const enMethodLabels: MethodLabels = {
  onThisPage: 'On this page',
  formula: 'Formula',
  variables: 'Inputs and variables',
  sources: 'Sources',
  steps: 'How the calculation runs',
  related: 'Other calculation methods',
  back: 'Back to technical principles',
  caption: 'Inputs and variables used by this method',
  head: ['Symbol', 'Name', 'Unit', 'Note'],
};

export const trMethodLabels: MethodLabels = {
  onThisPage: 'Bu sayfada',
  formula: 'Formül',
  variables: 'Girdiler ve değişkenler',
  sources: 'Kaynaklar',
  steps: 'Hesaplama nasıl ilerliyor',
  related: 'Diğer hesaplama yöntemleri',
  back: 'Teknik ilkeler sayfasına dön',
  caption: 'Bu yöntemin kullandığı girdiler ve değişkenler',
  head: ['Sembol', 'Ad', 'Birim', 'Not'],
};
