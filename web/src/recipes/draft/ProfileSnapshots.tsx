import { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import type { Locale } from '../../i18n/catalog';
import { Button } from '../../kit/Button/Button';
import { Heading, Label, Option, SelectBox } from '../../kit/Elements/Elements';
import { listMashProfiles, type MashProfile } from '../mash/api';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import type { RecipeLineSections, VersionInput } from './api';
import { profileSnapshotText } from './profileText';

type FermentationProfile = components['schemas']['FermentationProfile'];

/** The server merges a snapshot into the old one: `null` removes a field of the old profile. */
function mashSnapshot(profile: MashProfile) {
  return {
    name: profile.name ?? null,
    biab: profile.biab ?? false,
    grain_temp_c: profile.grain_temp_c ?? null,
    sparge_temp_c: profile.sparge_temp_c ?? null,
    target_ph: profile.target_ph ?? null,
    steps: profile.steps ?? [],
  };
}

function fermentationSnapshot(profile: FermentationProfile) {
  return { name: profile.name ?? null, steps: profile.steps ?? [] };
}

/** The contract types a snapshot as an open object. */
function sectionOf(
  key: 'mash_snapshot' | 'fermentation_snapshot',
  snapshot: object,
): RecipeLineSections {
  return { [key]: snapshot } as unknown as RecipeLineSections;
}

function snapshotName(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const name = (value as { name?: unknown }).name;
  return typeof name === 'string' && name ? name : null;
}

interface Profiles {
  mash: MashProfile[];
  fermentation: FermentationProfile[];
}

export interface ProfileSnapshotsProps {
  workspaceId: string;
  draft: VersionInput;
  disabled: boolean;
  locale: Locale;
  onChange: (sections: RecipeLineSections) => void;
}

/** Copies a saved mash or fermentation profile into the recipe draft. The server calculates. */
export function ProfileSnapshots({
  workspaceId,
  draft,
  disabled,
  locale,
  onChange,
}: ProfileSnapshotsProps) {
  const text = profileSnapshotText(locale);
  const [profiles, setProfiles] = useState<Profiles | 'loading' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [mashId, setMashId] = useState('');
  const [fermentationId, setFermentationId] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listMashProfiles(workspaceId, { limit: 200 }, controller.signal),
      apiFetch<{ items: FermentationProfile[] }>(
        `/v1/workspaces/${encodeURIComponent(workspaceId)}/fermentation-profiles?limit=200`,
        { signal: controller.signal },
      ),
    ]).then(
      ([mash, fermentation]) => {
        if (controller.signal.aborted) return;
        setProfiles({ mash: mash.items ?? [], fermentation: fermentation.items ?? [] });
      },
      () => {
        if (!controller.signal.aborted) setProfiles('error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  function row(
    label: string,
    snapshot: unknown,
    items: readonly { id: string; name?: string | null }[],
    value: string,
    select: (id: string) => void,
    apply: () => void,
  ) {
    return (
      <div className="profile-snapshots__row">
        <Label className="recipe-draft-editor__field">
          <span>{label}</span>
          <SelectBox
            value={value}
            disabled={disabled}
            onChange={(event) => select(event.target.value)}
          >
            <Option value="">{text.choose}</Option>
            {items.map((item) => (
              <Option key={item.id} value={item.id}>
                {item.name ?? item.id}
              </Option>
            ))}
          </SelectBox>
        </Label>
        <Button
          variant="secondary"
          type="button"
          aria-label={`${text.apply}: ${label}`}
          isDisabled={disabled || value === ''}
          onClick={apply}
        >
          {text.apply}
        </Button>
        <p>
          {text.current}: {snapshotName(snapshot) ?? text.none}
        </p>
      </div>
    );
  }

  return (
    <section className="profile-snapshots" aria-label={text.heading}>
      <Heading level={2}>{text.heading}</Heading>
      <p>{text.hint}</p>
      {profiles === 'loading' && <p role="status">{text.loading}</p>}
      {profiles === 'error' && (
        <p role="alert">
          {text.error}{' '}
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setProfiles('loading');
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </Button>
        </p>
      )}
      {typeof profiles === 'object' && (
        <>
          {row(text.mash, draft.mash_snapshot, profiles.mash, mashId, setMashId, () => {
            const profile = profiles.mash.find((item) => item.id === mashId);
            if (profile) onChange(sectionOf('mash_snapshot', mashSnapshot(profile)));
          })}
          {row(
            text.fermentation,
            draft.fermentation_snapshot,
            profiles.fermentation,
            fermentationId,
            setFermentationId,
            () => {
              const profile = profiles.fermentation.find((item) => item.id === fermentationId);
              if (profile)
                onChange(sectionOf('fermentation_snapshot', fermentationSnapshot(profile)));
            },
          )}
        </>
      )}
    </section>
  );
}
