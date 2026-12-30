import { useState } from 'react';
import { Button } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import { SearchScreen } from './SearchScreen';
import { SummaryScreen } from './SummaryScreen';
import { translate, type Locale } from './catalog';

export function SupportApp() {
  const [locale, setLocale] = useState<Locale>('tr');
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);

  return (
    <div className="support-shell">
      <header className="support-header">
        <div>
          <Heading level={1}>{translate(locale, 'app.title')}</Heading>
          <p>{translate(locale, 'app.subtitle')}</p>
        </div>
        <div className="support-locale" aria-label={translate(locale, 'locale.label')}>
          <Button
            size="sm"
            variant={locale === 'tr' ? 'primary' : 'secondary'}
            onPress={() => setLocale('tr')}
          >
            {translate(locale, 'locale.tr')}
          </Button>
          <Button
            size="sm"
            variant={locale === 'en' ? 'primary' : 'secondary'}
            onPress={() => setLocale('en')}
          >
            {translate(locale, 'locale.en')}
          </Button>
        </div>
      </header>

      <main className="support-main">
        {workspaceId === null ? (
          <SearchScreen locale={locale} onSelect={setWorkspaceId} />
        ) : (
          <SummaryScreen
            locale={locale}
            workspaceId={workspaceId}
            onBack={() => setWorkspaceId(null)}
          />
        )}
      </main>

      <footer className="support-footer">{translate(locale, 'app.footer')}</footer>
    </div>
  );
}
