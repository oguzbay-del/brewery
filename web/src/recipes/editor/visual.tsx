import { createRoot } from 'react-dom/client';
import { RecipeVersionReader, type RecipeVersionReaderLabels } from './RecipeVersionReader';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.dataset.theme = query.get('theme') ?? 'light';

const labels: RecipeVersionReaderLabels =
  locale === 'tr'
    ? {
        loading: 'Tarif yükleniyor.',
        loadingVersion: 'Sürüm yükleniyor.',
        loadError: 'Tarif yüklenemedi.',
        staleWorkspace: 'Çalışma alanı değişiyor.',
        cancelled: 'Yükleme iptal edildi.',
        empty: 'Tarif sürümü yok.',
        retry: 'Tekrar dene',
        cancel: 'İptal',
        versionSelect: 'Sürüm',
        versionOption: (version) => `Sürüm ${version.number}`,
        versionTitle: (number) => `Sürüm ${number}`,
        statusLabel: (status) => (status === 'approved' ? 'Yayında' : 'Taslak'),
        recipeKind: 'Tür',
        recipeKindLabel: (kind) => (kind === 'all_grain' ? 'Tane malt' : 'Bilinmeyen tür'),
        batchVolume: 'Parti hacmi (L)',
        boilTime: 'Kaynatma süresi (dk)',
        efficiency: 'Verim (%)',
        changeNote: 'Değişiklik notu',
        summary: 'Sunucu özeti',
        originalGravity: 'İlk yoğunluk',
        finalGravity: 'Son yoğunluk',
        bitterness: 'Acılık (IBU)',
        color: 'Renk (SRM)',
        alcohol: 'Alkol (%)',
        ingredients: 'Malzemeler',
        fermentables: 'Mayalanabilirler',
        hops: 'Şerbetçiotları',
        yeasts: 'Mayalar',
        miscs: 'Diğer malzemeler',
        waterAdditions: 'Su ilaveleri',
        amountKg: 'Miktar (kg)',
        amount: 'Miktar',
        usage: 'Kullanım',
        ingredientUsageLabel: (usage) =>
          usage === 'mash' ? 'Mayş' : usage === 'boil' ? 'Kaynatma' : 'Bilinmeyen kullanım',
        yieldPercent: 'Verim (%)',
        colorSrm: 'Renk (SRM)',
        alphaPercent: 'Alfa (%)',
        timeMinutes: 'Süre (dk)',
        packs: 'Paket',
        liquidAmount: 'Miktar (L)',
        waterAgent: 'Madde',
        stage: 'Aşama',
        waterStageLabel: (stage) => (stage === 'mash' ? 'Mayş' : 'Bilinmeyen aşama'),
        unnamedIngredient: 'İsimsiz malzeme',
        noIngredients: 'Malzeme yok.',
        formatNumber: (value) =>
          new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(value),
      }
    : {
        loading: 'Loading recipe.',
        loadingVersion: 'Loading version.',
        loadError: 'Recipe could not be loaded.',
        staleWorkspace: 'Changing workspace.',
        cancelled: 'Loading cancelled.',
        empty: 'No recipe versions.',
        retry: 'Retry',
        cancel: 'Cancel',
        versionSelect: 'Version',
        versionOption: (version) => `Version ${version.number}`,
        versionTitle: (number) => `Version ${number}`,
        statusLabel: (status) => (status === 'approved' ? 'Published' : 'Draft'),
        recipeKind: 'Kind',
        recipeKindLabel: (kind) => (kind === 'all_grain' ? 'All grain' : 'Unknown kind'),
        batchVolume: 'Batch volume (L)',
        boilTime: 'Boil time (min)',
        efficiency: 'Efficiency (%)',
        changeNote: 'Change note',
        summary: 'Server summary',
        originalGravity: 'Original gravity',
        finalGravity: 'Final gravity',
        bitterness: 'Bitterness (IBU)',
        color: 'Color (SRM)',
        alcohol: 'Alcohol (%)',
        ingredients: 'Ingredients',
        fermentables: 'Fermentables',
        hops: 'Hops',
        yeasts: 'Yeasts',
        miscs: 'Miscs',
        waterAdditions: 'Water additions',
        amountKg: 'Amount (kg)',
        amount: 'Amount',
        usage: 'Usage',
        ingredientUsageLabel: (usage) =>
          usage === 'mash' ? 'Mash' : usage === 'boil' ? 'Boil' : 'Unknown usage',
        yieldPercent: 'Yield (%)',
        colorSrm: 'Color (SRM)',
        alphaPercent: 'Alpha (%)',
        timeMinutes: 'Time (min)',
        packs: 'Packs',
        liquidAmount: 'Amount (L)',
        waterAgent: 'Agent',
        stage: 'Stage',
        waterStageLabel: (stage) => (stage === 'mash' ? 'Mash' : 'Unknown stage'),
        unnamedIngredient: 'Unnamed ingredient',
        noIngredients: 'No ingredients.',
        formatNumber: (value) =>
          new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value),
      };

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <RecipeVersionReader workspaceId="visual-workspace" recipeId="recipe-1" labels={labels} />,
);
