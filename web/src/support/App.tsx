import { useState } from 'react';
import { Button } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import { RequestScreen } from './RequestScreen';
import { SearchScreen } from './SearchScreen';
import { SummaryScreen } from './SummaryScreen';
import { translate, type Locale } from './catalog';

export function SupportApp() {
  const [locale, setLocale] = useState<Locale>('tr');
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [requestNumber, setRequestNumber] = useState<number | null>(null);

  return (
    <div className="support-shell">
      <header className="support-header">
        <div>
          <Heading level={1}>{translate(locale, 'app.title')}</Heading>
          <p>{translate(locale, 'app.description')}</p>
        </div>
        <div
          className="support-locale"
          role="group"
          aria-label={translate(locale, 'app.localeGroup')}
        >
          <Button
            size="sm"
            variant={locale === 'tr' ? 'primary' : 'secondary'}
            onPress={() => setLocale('tr')}
          >
            {translate(locale, 'app.locale.tr')}
          </Button>
          <Button
            size="sm"
            variant={locale === 'en' ? 'primary' : 'secondary'}
            onPress={() => setLocale('en')}
          >
            {translate(locale, 'app.locale.en')}
          </Button>
        </div>
      </header>

      <main className="support-main">
        {requestNumber !== null ? (
          <RequestScreen
            key={requestNumber}
            locale={locale}
            number={requestNumber}
            onBack={() => setRequestNumber(null)}
          />
        ) : workspaceId === null ? (
          <SearchScreen
            locale={locale}
            onSelect={setWorkspaceId}
            onOpenRequest={setRequestNumber}
          />
        ) : (
          <SummaryScreen
            locale={locale}
            workspaceId={workspaceId}
            onBack={() => setWorkspaceId(null)}
          />
        )}
      </main>

      <footer className="support-footer">
        <p>{translate(locale, 'app.footer')}</p>
      </footer>
    </div>
  );
}
