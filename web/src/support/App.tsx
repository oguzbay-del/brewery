import { useState } from 'react';
import { Button } from '../kit';
import { translate, type Locale } from './catalog';
import { RequestScreen } from './RequestScreen';
import { SearchScreen } from './SearchScreen';
import { SummaryScreen } from './SummaryScreen';

type View =
  | { kind: 'search' }
  | { kind: 'summary'; workspaceId: string }
  | { kind: 'request'; number: number };

export function SupportApp() {
  const [locale, setLocale] = useState<Locale>('tr');
  const [view, setView] = useState<View>({ kind: 'search' });

  return (
    <div className="support-shell">
      <header className="support-header">
        <div>
          <p className="support-title">{translate(locale, 'app.title')}</p>
          <p className="support-subtitle">{translate(locale, 'app.description')}</p>
        </div>
        <div className="support-locale">
          <Button
            size="sm"
            variant={locale === 'tr' ? 'primary' : 'secondary'}
            onPress={() => setLocale('tr')}
          >
            Türkçe
          </Button>
          <Button
            size="sm"
            variant={locale === 'en' ? 'primary' : 'secondary'}
            onPress={() => setLocale('en')}
          >
            English
          </Button>
        </div>
      </header>

      <main className="support-main">
        {view.kind === 'search' && (
          <SearchScreen
            locale={locale}
            onSelect={(workspaceId) => setView({ kind: 'summary', workspaceId })}
            onOpenRequest={(number) => setView({ kind: 'request', number })}
          />
        )}
        {view.kind === 'summary' && (
          <SummaryScreen
            locale={locale}
            workspaceId={view.workspaceId}
            onBack={() => setView({ kind: 'search' })}
          />
        )}
        {view.kind === 'request' && (
          <RequestScreen
            key={view.number}
            locale={locale}
            number={view.number}
            onBack={() => setView({ kind: 'search' })}
          />
        )}
      </main>
    </div>
  );
}
