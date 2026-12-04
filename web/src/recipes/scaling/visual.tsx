import { createRoot } from 'react-dom/client';
import RecipeScalingSheet, { type RecipeScalingLabels } from './RecipeScalingSheet';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.dataset.theme = query.get('theme') ?? 'light';

const labels: RecipeScalingLabels =
  locale === 'tr'
    ? {
        title: 'Tarifi ölçekle',
        sourceVolume: 'Kaynak hacim',
        targetVolume: 'Hedef hacim',
        volumeUnit: 'L',
        preview: 'Önizleme',
        cancel: 'İptal',
        apply: 'Taslağa uygula',
        loading: 'Önizleme hazırlanıyor.',
        error: 'Önizleme başarısız.',
        retry: 'Tekrar dene',
        invalidTarget: 'Pozitif bir hedef hacim girin.',
        readOnly: 'Bu sürüm salt okunur.',
        forbidden: 'Erişim izni yok.',
        empty: 'Malzeme yok.',
        ingredients: 'Ölçeklenen malzemeler',
        sections: {
          fermentables: 'Mayalanabilirler',
          hops: 'Şerbetçiotları',
          yeasts: 'Mayalar',
          miscs: 'Diğer malzemeler',
          water_additions: 'Su ilaveleri',
        },
        summary: 'Sunucu özeti',
        noSummary: 'Özet yok.',
        kilogramUnit: 'kg',
        literUnit: 'L',
        packUnit: 'paket',
        applying: 'Uygulanıyor',
        applyError: 'Taslağa aktarılamadı.',
      }
    : {
        title: 'Scale recipe',
        sourceVolume: 'Source volume',
        targetVolume: 'Target volume',
        volumeUnit: 'L',
        preview: 'Preview',
        cancel: 'Cancel',
        apply: 'Apply to draft',
        loading: 'Preparing preview.',
        error: 'Preview failed.',
        retry: 'Retry',
        invalidTarget: 'Enter a positive target volume.',
        readOnly: 'This version is read-only.',
        forbidden: 'Access denied.',
        empty: 'No ingredients.',
        ingredients: 'Scaled ingredients',
        sections: {
          fermentables: 'Fermentables',
          hops: 'Hops',
          yeasts: 'Yeasts',
          miscs: 'Other ingredients',
          water_additions: 'Water additions',
        },
        summary: 'Server summary',
        noSummary: 'No summary.',
        kilogramUnit: 'kg',
        literUnit: 'L',
        packUnit: 'packs',
        applying: 'Applying',
        applyError: 'Could not hand off the draft.',
      };

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <RecipeScalingSheet
    workspaceId="visual-workspace"
    versionId="visual-version"
    labels={labels}
    onCancel={() => undefined}
    onApply={() => undefined}
    renderSummary={(summary) => (
      <dl>
        {Object.entries(summary as Record<string, number>).map(([key, value]) => (
          <div key={key}>
            <dt>{key.toUpperCase()}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    )}
  />,
);

const openPreview = (): void => {
  const input = document.querySelector<HTMLInputElement>('input[type="number"]');
  const preview = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === labels.preview,
  );
  if (!input || !preview) {
    setTimeout(openPreview, 50);
    return;
  }
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setValue?.call(input, '30');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  requestAnimationFrame(() => {
    if (preview.disabled) setTimeout(openPreview, 50);
    else preview.click();
  });
};
setTimeout(openPreview, 50);
