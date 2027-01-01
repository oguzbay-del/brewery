import { useState } from 'react';
import { ApiError } from '../../api/errors';
import type { Locale } from '../../i18n/catalog';
import { Button } from '../../kit/Button/Button';
import { Heading, List, ListItem } from '../../kit/Elements/Elements';
import type { MashProfile } from './api';
import { listMashHistory, restoreMashProfile, type MashHistoryEntry } from './historyApi';
import { mashHistoryText } from './historyText';

type State =
  | { kind: 'closed' | 'loading' | 'error' }
  | { kind: 'ready'; items: MashHistoryEntry[]; cursor: string | null };

export interface MashHistoryProps {
  workspaceId: string;
  profileId: string;
  canWrite: boolean;
  locale: Locale;
  onRestored: (profile: MashProfile) => void;
}

/** The change history of one mash profile. Restore is a server operation. */
export function MashHistory({
  workspaceId,
  profileId,
  canWrite,
  locale,
  onRestored,
}: MashHistoryProps) {
  const text = mashHistoryText(locale);
  const [state, setState] = useState<State>({ kind: 'closed' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  async function load(cursor?: string) {
    const before = cursor && state.kind === 'ready' ? state.items : [];
    if (!cursor) setState({ kind: 'loading' });
    try {
      const page = await listMashHistory(workspaceId, profileId, cursor);
      setState({ kind: 'ready', items: [...before, ...page.items], cursor: page.next_cursor });
    } catch {
      setState({ kind: 'error' });
    }
  }

  async function restore(entry: MashHistoryEntry) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const profile = await restoreMashProfile(workspaceId, profileId, entry.id);
      onRestored(profile);
      setMessage({ error: false, text: text.restored });
      await load();
    } catch (error) {
      const denied = error instanceof ApiError && error.status === 403;
      setMessage({ error: true, text: denied ? text.forbidden : text.restoreError });
    } finally {
      setBusy(false);
    }
  }

  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="mash-history">
      <Button variant="secondary" type="button" onClick={() => void load()}>
        {text.show}
      </Button>
      {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      {state.kind !== 'closed' && <Heading level={3}>{text.heading}</Heading>}
      {state.kind === 'loading' && <p role="status">{text.loading}</p>}
      {state.kind === 'error' && <p role="alert">{text.error}</p>}
      {state.kind === 'ready' && state.items.length === 0 && <p>{text.empty}</p>}
      {state.kind === 'ready' && state.items.length > 0 && (
        <List aria-label={text.heading}>
          {state.items.map((entry) => {
            const when = date.format(new Date(entry.created_at));
            const label = `${text.version(entry.record_version)} · ${when}`;
            return (
              <ListItem key={entry.id}>
                <span>{label}</span>{' '}
                <Button
                  variant="secondary"
                  type="button"
                  aria-label={`${text.restore}: ${label}`}
                  isDisabled={!canWrite || busy}
                  onClick={() => void restore(entry)}
                >
                  {text.restore}
                </Button>
              </ListItem>
            );
          })}
        </List>
      )}
      {state.kind === 'ready' && state.cursor && (
        <Button variant="secondary" type="button" onClick={() => void load(state.cursor!)}>
          {text.more}
        </Button>
      )}
    </div>
  );
}
