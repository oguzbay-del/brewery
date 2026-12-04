import { createRoot } from 'react-dom/client';
import RecipeComparison, { type RecipeComparisonLabels } from './RecipeComparison';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.lang = locale;
document.documentElement.dataset.theme = query.get('theme') ?? 'light';

const labels: RecipeComparisonLabels =
  locale === 'tr'
    ? {
        title: 'Tarif sürümlerini karşılaştır',
        firstVersion: 'İlk sürüm',
        secondVersion: 'İkinci sürüm',
        chooseVersion: 'Sürüm seç',
        loading: 'Yükleniyor',
        emptyVersions: 'Sürüm yok',
        emptyDifferences: 'Fark yok',
        error: 'Karşılaştırma yüklenemedi',
        access: 'Erişim izni yok',
        retry: 'Tekrar dene',
        onlyDifferences: 'Yalnız farklar',
        onlyDifferencesUnavailable: 'Sunucu yalnız değişen alanları verir.',
        field: 'Alan',
        first: 'İlk sürüm',
        second: 'İkinci sürüm',
        change: 'Değişiklik',
        changed: 'Değişti',
        added: 'Eklendi',
        removed: 'Kaldırıldı',
        header: 'Başlık',
        summary: 'Özet',
        missing: 'Yok',
        version: (version) => `Sürüm ${version.number}`,
        section: (section) => section,
        fieldName: (_section, field) => field,
        value: (_section, _field, value) => String(value),
      }
    : {
        title: 'Compare recipe versions',
        firstVersion: 'First version',
        secondVersion: 'Second version',
        chooseVersion: 'Choose version',
        loading: 'Loading',
        emptyVersions: 'No versions',
        emptyDifferences: 'No differences',
        error: 'Comparison could not be loaded',
        access: 'Access denied',
        retry: 'Retry',
        onlyDifferences: 'Only differences',
        onlyDifferencesUnavailable: 'The server returns changed fields only.',
        field: 'Field',
        first: 'First version',
        second: 'Second version',
        change: 'Change',
        changed: 'Changed',
        added: 'Added',
        removed: 'Removed',
        header: 'Header',
        summary: 'Summary',
        missing: 'None',
        version: (version) => `Version ${version.number}`,
        section: (section) => section,
        fieldName: (_section, field) => field,
        value: (_section, _field, value) => String(value),
      };

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <RecipeComparison
    workspaceId="visual-workspace"
    firstRecipeId="recipe-1"
    secondRecipeId="recipe-1"
    labels={labels}
  />,
);

const selectVersions = (): void => {
  const selects = [...document.querySelectorAll('select')];
  if (selects.length < 2) {
    setTimeout(selectVersions, 50);
    return;
  }
  (selects[0] as HTMLSelectElement).value = 'version-1';
  selects[0]?.dispatchEvent(new Event('change', { bubbles: true }));
  setTimeout(() => {
    (selects[1] as HTMLSelectElement).value = 'version-2';
    selects[1]?.dispatchEvent(new Event('change', { bubbles: true }));
  }, 50);
};
setTimeout(selectVersions, 50);
