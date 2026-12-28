import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { createIngredient, listIngredients, type Ingredient, type NewIngredient } from './api';
import { ApiState, FormError } from './ApiState';
import { web06Text } from './text';
import './web06.css';
import {
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  TextArea,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: Ingredient[]; cursor: string | null };

export interface CustomIngredientScreenProps {
  workspaceId: string;
  canWrite?: boolean;
}

const kinds = ['fermentable', 'hop', 'yeast', 'misc'] as const;

export function CustomIngredientScreen({
  workspaceId,
  canWrite = true,
}: CustomIngredientScreenProps) {
  const strings = web06Text();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [kind, setKind] = useState<NewIngredient['kind']>('fermentable');
  const [manufacturer, setManufacturer] = useState('');
  const [origin, setOrigin] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const intent = useRef<{ bodyKey: string; id: string } | null>(null);

  const load = useCallback(() => {
    const controller = new AbortController();
    listIngredients(workspaceId, null, controller.signal).then(
      (page) =>
        !controller.signal.aborted &&
        setState({ kind: 'ready', items: page.items, cursor: page.next_cursor ?? null }),
      () => !controller.signal.aborted && setState({ kind: 'error' }),
    );
    return () => controller.abort();
  }, [workspaceId]);

  useEffect(load, [load, reload]);

  const loadMore = async (): Promise<void> => {
    if (state.kind !== 'ready' || !state.cursor) return;
    setBusy(true);
    try {
      const page = await listIngredients(workspaceId, state.cursor);
      const unique = new Map([...state.items, ...page.items].map((item) => [item.id, item]));
      setState({
        kind: 'ready',
        items: [...unique.values()],
        cursor: page.next_cursor === state.cursor ? null : (page.next_cursor ?? null),
      });
    } catch {
      setError(strings.loadError);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy || denied || !canWrite) return;
    if (!name.trim()) {
      setError(strings.formError);
      return;
    }
    const body: NewIngredient = {
      kind,
      name: name.trim(),
      detail: {},
      ...(manufacturer.trim() ? { manufacturer: manufacturer.trim() } : {}),
      ...(origin.trim() ? { origin: origin.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const bodyKey = JSON.stringify(body);
    if (!intent.current || intent.current.bodyKey !== bodyKey) {
      intent.current = { bodyKey, id: crypto.randomUUID() };
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createIngredient(workspaceId, body, intent.current.id);
      intent.current = null;
      setName('');
      setManufacturer('');
      setOrigin('');
      setNotes('');
      setState((current) => {
        if (current.kind !== 'ready') return current;
        const unique = new Map([created, ...current.items].map((item) => [item.id, item]));
        return { ...current, items: [...unique.values()] };
      });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) setDenied(true);
      setError(
        denied || (cause instanceof ApiError && cause.status === 403)
          ? strings.denied
          : strings.loadError,
      );
    } finally {
      setBusy(false);
    }
  };

  const kindLabels: Record<(typeof kinds)[number], string> = {
    fermentable: strings.malt,
    hop: strings.hop,
    yeast: strings.yeast,
    misc: strings.misc,
  };

  return (
    <section className="web06-screen" aria-labelledby="custom-ingredient-heading">
      <header className="web06-screen__header">
        <Heading level={1} id="custom-ingredient-heading">
          {strings.customIngredient}
        </Heading>
        <p>{strings.customIngredientBody}</p>
      </header>
      <div className="web06-grid">
        <Form className="web06-form" onSubmit={submit}>
          <div className="web06-field">
            <Label htmlFor="web06-ingredient-name">{strings.customIngredientName}</Label>
            <Input
              id="web06-ingredient-name"
              value={name}
              maxLength={200}
              disabled={busy || denied || !canWrite}
              onChange={(event) => {
                intent.current = null;
                setName(event.target.value);
              }}
            />
          </div>
          <div className="web06-field">
            <Label htmlFor="web06-ingredient-kind">{strings.customIngredientKind}</Label>
            <SelectBox
              id="web06-ingredient-kind"
              value={kind}
              disabled={busy || denied || !canWrite}
              onChange={(event) => {
                intent.current = null;
                setKind(event.target.value as NewIngredient['kind']);
              }}
            >
              {kinds.map((value) => (
                <Option key={value} value={value}>
                  {kindLabels[value]}
                </Option>
              ))}
            </SelectBox>
          </div>
          <div className="web06-field">
            <Label htmlFor="web06-ingredient-manufacturer">
              {strings.customIngredientManufacturer}
            </Label>
            <Input
              id="web06-ingredient-manufacturer"
              value={manufacturer}
              maxLength={200}
              disabled={busy || denied || !canWrite}
              onChange={(event) => {
                intent.current = null;
                setManufacturer(event.target.value);
              }}
            />
          </div>
          <div className="web06-field">
            <Label htmlFor="web06-ingredient-origin">{strings.customIngredientOrigin}</Label>
            <Input
              id="web06-ingredient-origin"
              value={origin}
              maxLength={100}
              disabled={busy || denied || !canWrite}
              onChange={(event) => {
                intent.current = null;
                setOrigin(event.target.value);
              }}
            />
          </div>
          <div className="web06-field">
            <Label htmlFor="web06-ingredient-notes">{strings.customIngredientNotes}</Label>
            <TextArea
              id="web06-ingredient-notes"
              value={notes}
              disabled={busy || denied || !canWrite}
              onChange={(event) => {
                intent.current = null;
                setNotes(event.target.value);
              }}
            />
          </div>
          {error && <FormError>{error}</FormError>}
          <Button
            variant="primary"
            type="submit"
            className="web06-button-primary"
            isDisabled={busy || denied || !canWrite}
          >
            {strings.create}
          </Button>
          {(denied || !canWrite) && <FormError>{strings.denied}</FormError>}
        </Form>
        <section className="web06-panel" aria-labelledby="custom-ingredient-list-heading">
          <Heading level={2} id="custom-ingredient-list-heading">
            {strings.customIngredients}
          </Heading>
          {state.kind !== 'ready' ? (
            <ApiState kind={state.kind} onRetry={() => setReload((value) => value + 1)} />
          ) : (
            <>
              <List className="web06-list">
                {state.items
                  .filter((item) => item.source === 'user')
                  .map((item) => (
                    <ListItem key={item.id}>
                      <strong>{item.name}</strong>
                      <span>{kindLabels[item.kind as (typeof kinds)[number]] ?? item.kind}</span>
                      <span>{item.manufacturer ?? item.origin ?? strings.sourceUser}</span>
                    </ListItem>
                  ))}
              </List>
              {state.items.filter((item) => item.source === 'user').length === 0 && (
                <ApiState kind="empty" />
              )}
              {state.cursor && (
                <Button
                  variant="secondary"
                  type="button"
                  isDisabled={busy}
                  onClick={() => void loadMore()}
                >
                  {strings.loadMore}
                </Button>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
