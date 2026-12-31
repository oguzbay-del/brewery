import { lazy, Suspense, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { newUuid } from '../api/client';
import { ApiError } from '../api/errors';
import { equipmentText } from '../equipment/text';
import EquipmentWizard from '../equipment/EquipmentWizard';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Callout } from '../kit';
import { RECIPES_HASH } from '../shell/screenLinks';
import { createWorkspace, type WorkspaceCreateRequest, type WorkspaceResponse } from './api';
import { workspaceSetupText } from './text';
import { useWorkspaceActions } from './useWorkspace';
import './workspaceSetup.css';
import {
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Legend,
  Option,
  SelectBox,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

// The unit form is in the settings chunk; the browser loads it for this step only.
const UnitForm = lazy(() =>
  import('../settings/UnitSettings').then((m) => ({ default: m.UnitForm })),
);

type Mode = 'home' | 'business';
type DataRegion = 'us' | 'uk';

/** Countries of the first markets and the region; ISO 3166-1 alpha-2. */
export const SETUP_COUNTRIES: readonly string[] = [
  'US',
  'GB',
  'IE',
  'CA',
  'AU',
  'NZ',
  'TR',
  'DE',
  'FR',
  'NL',
  'BE',
  'LU',
  'ES',
  'PT',
  'IT',
  'AT',
  'CH',
  'SE',
  'NO',
  'DK',
  'FI',
  'IS',
  'PL',
  'CZ',
  'SK',
  'HU',
  'RO',
  'BG',
  'GR',
  'HR',
  'SI',
  'EE',
  'LV',
  'LT',
  'MT',
  'CY',
  'AZ',
  'GE',
  'KZ',
  'UZ',
  'ZA',
  'MX',
  'BR',
  'AR',
  'JP',
  'KR',
  'SG',
  'IN',
];

const NAME_MAX = 200;
// The server accepts letters, digits and `_ / + -` (auth/setup.rs `validate`).
const TIME_ZONE_PATTERN = /^[A-Za-z0-9_/+-]{1,64}$/;

/** The country from the browser language (for example `en-GB`), else from the locale. */
export function defaultCountry(language: string | undefined, locale: 'tr' | 'en'): string {
  const subtag = language?.split(/[-_]/)[1]?.toUpperCase();
  if (subtag && SETUP_COUNTRIES.includes(subtag)) return subtag;
  return locale === 'tr' ? 'TR' : 'US';
}

/** The data region a country starts with. The user can change it. */
export function defaultRegion(country: string): DataRegion {
  return country === 'GB' ? 'uk' : 'us';
}

function browserTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && TIME_ZONE_PATTERN.test(zone) ? zone : 'UTC';
  } catch {
    return 'UTC';
  }
}

function timeZoneOptions(selected: string): string[] {
  let zones: string[];
  try {
    const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
    zones = intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zones = [];
  }
  const valid = zones.filter((zone) => TIME_ZONE_PATTERN.test(zone));
  if (!valid.includes('UTC')) valid.unshift('UTC');
  if (!valid.includes(selected)) valid.unshift(selected);
  return valid;
}

function countryName(names: Intl.DisplayNames | null, code: string): string {
  try {
    return names?.of(code) ?? code;
  } catch {
    return code;
  }
}

function browserLanguage(): string | undefined {
  try {
    return globalThis.navigator?.language;
  } catch {
    return undefined;
  }
}

function failureMessage(error: unknown, text: ReturnType<typeof workspaceSetupText>): string {
  if (error instanceof ApiError) {
    if (error.status === 409 && error.errors.some((issue) => issue.code === 'workspace_limit')) {
      return text.limit;
    }
    if (error.status === 422 || error.status === 400) return text.invalid;
  }
  return text.failed;
}

export interface WorkspaceSetupProps {
  /** Called after the setup ends; the default selects the workspace and opens the recipes. */
  onDone?: (workspace: WorkspaceResponse) => void;
}

/**
 * E10 first open (web): creates the first workspace (`workspaces_create`) with the mode, the
 * data region, the country and the time zone, then offers the equipment wizard.
 */
export function WorkspaceSetup({ onDone }: WorkspaceSetupProps) {
  const locale = useLocale();
  const text = workspaceSetupText(locale);
  const translate = useTranslate();
  const { reload } = useWorkspaceActions();
  const ids = useId();
  const initialCountry = useMemo(() => defaultCountry(browserLanguage(), locale), [locale]);
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('home');
  const [country, setCountry] = useState(initialCountry);
  const [region, setRegion] = useState<DataRegion>(defaultRegion(initialCountry));
  const [regionTouched, setRegionTouched] = useState(false);
  const [timeZone, setTimeZone] = useState(browserTimeZone);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<WorkspaceResponse | null>(null);
  const intentRef = useRef<{ body: string; key: string } | null>(null);

  const countryNames = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: 'region' });
    } catch {
      return null;
    }
  }, [locale]);
  const countries = useMemo(
    () =>
      SETUP_COUNTRIES.map((code) => ({ code, label: countryName(countryNames, code) })).sort(
        (a, b) => a.label.localeCompare(b.label, locale),
      ),
    [countryNames, locale],
  );
  const zones = useMemo(() => timeZoneOptions(timeZone), [timeZone]);

  function finish(workspace: WorkspaceResponse): void {
    if (onDone) {
      onDone(workspace);
      return;
    }
    reload(workspace.id);
    window.location.hash = RECIPES_HASH;
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError(text.nameRequired);
      return;
    }
    if (Array.from(trimmed).length > NAME_MAX) {
      setError(text.nameTooLong);
      return;
    }
    const body: WorkspaceCreateRequest = {
      name: trimmed,
      mode,
      region,
      country,
      time_zone: timeZone,
    };
    const serialized = JSON.stringify(body);
    // The same values send the same key, so a retry after a lost answer opens one workspace.
    if (intentRef.current?.body !== serialized) {
      intentRef.current = { body: serialized, key: newUuid() };
    }
    setPending(true);
    setError(null);
    try {
      const workspace = await createWorkspace(body, intentRef.current.key);
      intentRef.current = null;
      setCreated(workspace);
    } catch (caught) {
      setError(failureMessage(caught, text));
    } finally {
      setPending(false);
    }
  }

  if (created) {
    return (
      <section className="workspace-setup" aria-labelledby={`${ids}-equipment`}>
        <header className="workspace-setup__header">
          <p role="status">{text.created}</p>
          <Heading level={1} id={`${ids}-equipment`}>
            {text.equipmentTitle}
          </Heading>
          <p>{text.equipmentHint}</p>
        </header>
        <section aria-labelledby={`${ids}-units`}>
          <Heading level={2} id={`${ids}-units`}>
            {translate('ui.unit_settings.title')}
          </Heading>
          <Suspense fallback={<p role="status">{translate('ui.unit_settings.loading')}</p>}>
            <UnitForm workspaceId={created.id} />
          </Suspense>
        </section>
        <EquipmentWizard
          workspaceId={created.id}
          strings={equipmentText()}
          onCreated={() => finish(created)}
          onCancel={() => finish(created)}
        />
        <div className="workspace-setup__actions">
          <Button variant="secondary" type="button" onClick={() => finish(created)}>
            {text.skip}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="workspace-setup" aria-labelledby={`${ids}-title`}>
      <header className="workspace-setup__header">
        <Heading level={1} id={`${ids}-title`}>
          {text.title}
        </Heading>
        <p>{text.intro}</p>
      </header>
      {error && (
        <Callout tone="error" title={error}>
          {null}
        </Callout>
      )}
      <Form className="workspace-setup__form" noValidate onSubmit={(event) => void submit(event)}>
        <FieldSet className="workspace-setup__fieldset" disabled={pending}>
          <Label className="workspace-setup__field">
            <span>{text.name}</span>
            <Input
              name="name"
              autoComplete="organization"
              value={name}
              placeholder={text.nameHint}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
            />
          </Label>

          <FieldSet className="workspace-setup__choice" aria-describedby={`${ids}-mode-hint`}>
            <Legend>{text.modeLegend}</Legend>
            <p id={`${ids}-mode-hint`} className="workspace-setup__hint">
              {text.modeHint}
            </p>
            {(
              [
                ['home', text.modeHome, text.modeHomeHint],
                ['business', text.modeBusiness, text.modeBusinessHint],
              ] as const
            ).map(([value, label, hint]) => (
              <Label key={value} className="workspace-setup__option">
                <Input
                  type="radio"
                  name="mode"
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                <span>
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
              </Label>
            ))}
          </FieldSet>

          <Label className="workspace-setup__field">
            <span>{text.country}</span>
            <SelectBox
              name="country"
              value={country}
              onChange={(event) => {
                const next = event.target.value;
                setCountry(next);
                if (!regionTouched) setRegion(defaultRegion(next));
              }}
            >
              {countries.map((item) => (
                <Option key={item.code} value={item.code}>
                  {item.label}
                </Option>
              ))}
            </SelectBox>
          </Label>

          <FieldSet className="workspace-setup__choice" aria-describedby={`${ids}-region-hint`}>
            <Legend>{text.regionLegend}</Legend>
            {(
              [
                ['us', text.regionUs],
                ['uk', text.regionUk],
              ] as const
            ).map(([value, label]) => (
              <Label key={value} className="workspace-setup__option">
                <Input
                  type="radio"
                  name="region"
                  value={value}
                  checked={region === value}
                  onChange={() => {
                    setRegion(value);
                    setRegionTouched(true);
                  }}
                />
                <span>
                  <strong>{label}</strong>
                </span>
              </Label>
            ))}
            <p id={`${ids}-region-hint`} className="workspace-setup__hint">
              {text.regionHint}
            </p>
          </FieldSet>

          <Label className="workspace-setup__field">
            <span>{text.timeZone}</span>
            <SelectBox
              name="time_zone"
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
            >
              {zones.map((zone) => (
                <Option key={zone} value={zone}>
                  {zone}
                </Option>
              ))}
            </SelectBox>
          </Label>
        </FieldSet>
        <div className="workspace-setup__actions">
          <Button variant="primary" type="submit" isDisabled={pending}>
            {pending ? text.creating : text.create}
          </Button>
        </div>
      </Form>
    </section>
  );
}
