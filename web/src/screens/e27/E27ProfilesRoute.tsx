import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Button, Callout, SelectField, StateView } from '../../kit';
import { Heading } from '../../kit/Elements/Elements';
import { listFermentationProfiles, type FermentationProfile } from './api';
import { E27Route } from './E27Route';
import { e27Text } from './text';

export interface E27ProfilesRouteProps {
  workspaceId: string;
  /** The saved profile of the route. Without it the route is a new profile. */
  profileId?: string;
  canWrite: boolean;
  /** Changes the route. No id opens a new profile. */
  onOpen: (profileId?: string) => void;
}

type Load =
  { kind: 'loading' | 'error' | 'denied' } | { kind: 'ready'; items: FermentationProfile[] };

const NEW = 'new';

/** E27 / pane-fp: opens a saved fermentation profile from the route, or starts a new one. */
export function E27ProfilesRoute({
  workspaceId,
  profileId,
  canWrite,
  onOpen,
}: E27ProfilesRouteProps) {
  const text = e27Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // A create keeps the route, so that the "saved" notice stays on the page.
  const [created, setCreated] = useState<{ draft: number; id: string } | null>(null);
  const [draft, setDraft] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listFermentationProfiles(workspaceId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', items });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const onSaved = useCallback(
    (saved: FermentationProfile) => {
      if (!profileId) setCreated({ draft, id: saved.id });
      // The name can be new; the list on the page stays until the server answers.
      setAttempt((value) => value + 1);
    },
    [profileId, draft],
  );

  const createdId = created?.draft === draft ? created.id : undefined;
  const openId = profileId ?? createdId;
  const items = load.kind === 'ready' ? load.items : [];

  function select(value: string): void {
    // A new draft also when the route does not change (after a create).
    setDraft((count) => count + 1);
    onOpen(value === NEW ? undefined : value);
  }

  return (
    <>
      {/* The editor brings the page heading; without it this route needs its own. */}
      {!canWrite && !openId && <Heading level={1}>{text.listTitle}</Heading>}
      {load.kind === 'loading' && <p role="status">{text.listLoading}</p>}
      {load.kind === 'denied' && <Callout tone="warning" title={text.listForbidden} />}
      {load.kind === 'error' && (
        <Callout
          tone="error"
          title={text.listError}
          action={
            <Button
              variant="secondary"
              onPress={() => {
                setLoad({ kind: 'loading' });
                setAttempt((value) => value + 1);
              }}
            >
              {text.retry}
            </Button>
          }
        />
      )}
      {items.length > 0 && (
        <SelectField
          label={text.picker}
          value={openId ?? (canWrite ? NEW : null)}
          options={[
            ...(canWrite ? [{ value: NEW, label: text.newProfile }] : []),
            ...items.map((profile) => ({ value: profile.id, label: profile.name ?? profile.id })),
          ]}
          onChange={select}
        />
      )}
      {!canWrite && <Callout tone="info" title={text.readOnly} />}
      {canWrite || openId ? (
        <E27Route
          key={profileId ?? `${NEW}-${draft}`}
          workspaceId={workspaceId}
          profileId={profileId}
          canWrite={canWrite}
          onSaved={onSaved}
        />
      ) : (
        load.kind === 'ready' && (
          <StateView kind="empty" title={items.length > 0 ? text.pickTitle : text.noProfiles} />
        )
      )}
    </>
  );
}
