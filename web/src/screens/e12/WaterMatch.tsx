import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Button, Callout, Checkbox, SelectField, SummaryCard, TextField } from '../../kit';
import {
  matchWaterProfile,
  type ProfileMatchRequest,
  type ProfileMatchResponse,
  type WaterProfile,
} from './api';
import { e12Locale, e12Text, type E12Text } from './text';
import { Heading } from '../../kit/Elements/Elements';

const IONS = ['calcium', 'magnesium', 'sodium', 'sulfate', 'chloride', 'bicarbonate'] as const;

type Salts = Record<string, number | null>;

export interface WaterMatchProps {
  workspaceId: string;
  profiles: readonly WaterProfile[];
  sourceId: string | null;
  /** The mash salts of the screen, by salt id. */
  salts: Salts;
  /** Puts the mash salts of a match in the salt fields. */
  onApply: (salts: Salts) => void;
}

type State =
  | { kind: 'idle' | 'busy' }
  | { kind: 'problem'; title: string }
  | { kind: 'done'; signature: string; applied: Salts; answer: ProfileMatchResponse };

function ionsOf(profile: WaterProfile): Record<string, number> {
  const ions: Record<string, number> = {};
  for (const ion of IONS) {
    const value = profile[`${ion}_mg_l`];
    if (typeof value === 'number') ions[`${ion}_ppm`] = value;
  }
  return ions;
}

/** A typed number of zero or more. A decimal comma is accepted. */
function typed(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 ? value : null;
}

function format(value: number): string {
  return new Intl.NumberFormat(e12Locale(), { maximumFractionDigits: 2 }).format(value);
}

/** The salt fields round to three decimals when they lose focus; that is not a changed amount. */
const SALT_TOLERANCE = 0.0005 + 1e-9;

function sameSalts(a: Salts, b: Salts): boolean {
  return [...Object.keys(a), ...Object.keys(b)].every(
    (id) => Math.abs((a[id] ?? 0) - (b[id] ?? 0)) <= SALT_TOLERANCE,
  );
}

/** The label of a refused field path of the server, for example `/waters/0/ph`. */
function fieldLabel(path: string, text: E12Text): string {
  const parts = path.split('/').filter((part) => part !== '');
  const name = parts[parts.length - 1] ?? path;
  const ion = text.ionName[name as keyof E12Text['ionName']];
  if (ion) return parts[0] === 'target' ? `${text.matchTarget}: ${ion}` : ion;
  if (name === 'ph') return text.matchSourcePh;
  if (name === 'mash_water_l' || name === 'amount_l') return text.matchMashWater;
  if (name === 'sparge_l') return text.matchSparge;
  return path;
}

function problemOf(error: unknown, text: E12Text): string {
  if (error instanceof ApiError && error.status === 403) return text.matchDenied;
  if (error instanceof ApiError && error.status === 422 && error.errors.length > 0) {
    const fields = error.errors.map((issue) => fieldLabel(issue.field, text));
    return `${text.matchRefused} ${fields.join(', ')}`;
  }
  return text.matchFailed;
}

/** A salt that the screen does not know refuses the answer: the shown amounts would be wrong. */
function saltRows(list: ProfileMatchResponse['mash'], text: E12Text) {
  return (list ?? []).map(({ salt, amount_g }) => {
    const label = text.salt[salt as keyof E12Text['salt']];
    if (!label) throw new Error(`Unknown salt: ${salt}`);
    return { id: salt, label, amount: amount_g };
  });
}

/**
 * E12 `tool_profile_match`: the fields of the iPad water tool (target water, source pH, mash and
 * sparge water, without chalk). The server finds the salts and the resulting water.
 */
export function WaterMatch({ workspaceId, profiles, sourceId, salts, onApply }: WaterMatchProps) {
  const text = e12Text();
  const source = profiles.find((item) => item.id === sourceId);
  const [targetChoice, setTargetChoice] = useState<string | null>(null);
  const [typedPh, setTypedPh] = useState<{ source: string; value: string } | null>(null);
  const [mash, setMash] = useState('');
  const [sparge, setSparge] = useState('');
  const [excludeChalk, setExcludeChalk] = useState(true);
  const [state, setState] = useState<State>({ kind: 'idle' });

  const targetId = targetChoice ?? profiles.find((item) => item.kind === 'target')?.id ?? null;
  const target = profiles.find((item) => item.id === targetId);
  const ph =
    typedPh && typedPh.source === sourceId ? typedPh.value : (source?.ph?.toString() ?? '');
  const signature = JSON.stringify([sourceId, targetId, mash, sparge, ph, excludeChalk]);
  const current = useRef(signature);
  useEffect(() => {
    current.current = signature;
  });
  useEffect(
    () => () => {
      current.current = '';
    },
    [],
  );

  function request(): ProfileMatchRequest | string {
    if (!target) return text.matchNoTarget;
    const ions = source ? ionsOf(source) : {};
    if (Object.keys(ions).length < IONS.length) return text.matchNoIons;
    const phValue = typed(ph);
    const mashL = typed(mash);
    const spargeL = sparge.trim() === '' ? 0 : typed(sparge);
    if (phValue === null || mashL === null || mashL <= 0 || spargeL === null) {
      return text.matchInvalid;
    }
    return {
      kind: 'all_grain',
      // One source water: the server uses its amount only to mix more than one water.
      waters: [{ amount_l: mashL, ph: phValue, ions }],
      target: ionsOf(target),
      volumes: { mash_water_l: mashL, sparge_l: spargeL },
      excluded: excludeChalk ? ['chalk'] : [],
      combine_salts: false,
    };
  }

  function find() {
    const body = request();
    if (typeof body === 'string') {
      setState({ kind: 'problem', title: body });
      return;
    }
    setState({ kind: 'busy' });
    const sent = signature;
    matchWaterProfile(workspaceId, body).then(
      (answer) => {
        // The inputs changed while the server worked: the answer is not for them.
        if (current.current !== sent) {
          setState({ kind: 'idle' });
          return;
        }
        try {
          const applied: Salts = {};
          for (const row of saltRows(answer.mash, text)) applied[row.id] = row.amount;
          saltRows(answer.sparge, text);
          onApply(applied);
          setState({ kind: 'done', signature: sent, applied, answer });
        } catch {
          setState({ kind: 'problem', title: text.matchFailed });
        }
      },
      (error: unknown) => setState({ kind: 'problem', title: problemOf(error, text) }),
    );
  }

  const done =
    state.kind === 'done' && state.signature === signature && sameSalts(state.applied, salts)
      ? state.answer
      : null;
  const sparging = done ? saltRows(done.sparge, text) : [];

  return (
    <section className="screen-e12__tool" aria-labelledby="e12-match-title">
      <Heading level={2} id="e12-match-title">
        {text.matchTitle}
      </Heading>
      <div className="screen-e12__inputs">
        <SelectField
          label={text.matchTarget}
          options={profiles.map((item) => ({ label: item.name ?? item.id, value: item.id }))}
          value={targetId}
          onChange={setTargetChoice}
        />
        <TextField
          label={text.matchSourcePh}
          inputMode="decimal"
          value={ph}
          onChange={(value) => setTypedPh({ source: sourceId ?? '', value })}
        />
        <TextField
          label={text.matchMashWater}
          inputMode="decimal"
          value={mash}
          onChange={setMash}
        />
        <TextField
          label={text.matchSparge}
          inputMode="decimal"
          value={sparge}
          onChange={setSparge}
        />
      </div>
      <Checkbox
        label={text.matchExcludeChalk}
        isSelected={excludeChalk}
        onChange={setExcludeChalk}
      />
      <Button variant="secondary" onPress={find} isDisabled={state.kind === 'busy'}>
        {text.matchAction}
      </Button>
      {state.kind === 'problem' && (
        <div role="alert">
          <Callout tone="error" title={state.title} />
        </div>
      )}
      {done && (
        <div className="screen-e12__fit">
          <div role="status">
            <Callout tone="success" title={text.matchApplied} />
          </div>
          {done.best_fit && (
            <>
              <Heading level={3}>{text.bestFit}</Heading>
              <div className="screen-e12__results">
                {IONS.map((ion) => {
                  const key = `${ion}_ppm` as const;
                  const value = done.best_fit?.[key];
                  return typeof value === 'number' ? (
                    <SummaryCard
                      key={key}
                      label={text.ionName[key]}
                      value={format(value)}
                      unit={text.ppm}
                    />
                  ) : null;
                })}
              </div>
            </>
          )}
          {sparging.length > 0 && (
            <>
              <Heading level={3}>{text.spargeSalts}</Heading>
              <div className="screen-e12__results">
                {sparging.map((row) => (
                  <SummaryCard
                    key={row.id}
                    label={row.label}
                    value={format(row.amount)}
                    unit={text.gramsUnit}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
