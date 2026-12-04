import { useEffect, useState, useRef } from 'react';
import { ApiError } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { Button } from '../../kit';
import { E52Screen } from './E52Screen';
import { apiFetch } from '../../api/client';
import {
  createIngredient,
  type Ingredient,
  type IngredientPage,
  type NewIngredient,
} from '../web-06/api';
import { newIdempotencyKey } from '../../recipes/draft/api';

type Props = { workspaceId: string; onCancel: () => void; onCreated?: (item: Ingredient) => void };
type Data = Ingredient[];
type Form = Omit<NewIngredient, 'detail'> & { detail: Record<string, unknown> };
type Load = { kind: 'loading' | 'empty' | 'error' | 'forbidden' } | { kind: 'ready'; data: Data };
function failure(error: unknown): 'error' | 'forbidden' {
  return error instanceof ApiError && error.status === 403 ? 'forbidden' : 'error';
}

const detailFields: Record<string, string[]> = {
  fermentable: ['yield_pct', 'color_srm'],
  hop: ['alpha_pct', 'beta_pct'],
  yeast: ['min_attenuation_pct', 'max_attenuation_pct'],
  misc: [],
};
export function E52Route(props: Props) {
  return <Route key={JSON.stringify([props.workspaceId, null])} {...props} />;
}

function Route(props: Props) {
  const { workspaceId } = props;
  const translate = useTranslate();
  const t = (key: string, params?: Record<string, string | number>) =>
    translate(`ui.e52.${key}`, params);
  const title = t('title');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  async function submit(task: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    try {
      await task();
    } catch (error) {
      setLoad({ kind: failure(error) });
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    async function read(): Promise<Data | null | undefined> {
      const page = await apiFetch<IngredientPage>(
        `/v1/workspaces/${encodeURIComponent(workspaceId)}/ingredients`,
        { signal: controller.signal },
      );
      return page?.items;
    }
    void read().then(
      (data) => {
        if (!controller.signal.aborted)
          setLoad(data == null ? { kind: 'empty' } : { kind: 'ready', data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: failure(error) });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);
  function retry() {
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }
  const [form, setForm] = useState<Form>({ kind: 'fermentable', name: '', detail: {} });
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);
  const [saveKey, setSaveKey] = useState(newIdempotencyKey);
  if (load.kind !== 'ready') {
    const kind = load.kind === 'forbidden' ? 'permission' : load.kind;
    return (
      <E52Screen
        title={title}
        kind={kind}
        status={{
          title: t(load.kind === 'error' ? 'failure' : load.kind),
          action: load.kind === 'error' ? <Button onPress={retry}>{t('retry')}</Button> : undefined,
        }}
      />
    );
  }
  function edit(update: Partial<Form>) {
    setFieldErrors([]);
    setSaveKey(newIdempotencyKey());
    setForm((value) => ({ ...value, ...update }));
  }
  function invalid(field: string) {
    return fieldErrors.includes(field) ? { isInvalid: true, errorMessage: t('invalid') } : {};
  }
  return (
    <E52Screen
      title={title}
      kind="ready"
      ingredientKind={{
        label: t('kind'),
        value: form.kind,
        options: Object.keys(detailFields).map((value) => ({ value, label: t(value) })),
        onChange: (kind) => {
          setTemplateId(null);
          edit({ kind, detail: {} });
        },
        ...invalid('kind'),
      }}
      name={{
        label: t('name'),
        value: form.name,
        onChange: (name) => edit({ name }),
        isRequired: true,
        ...invalid('name'),
      }}
      manufacturer={{
        label: t('manufacturer'),
        value: form.manufacturer ?? '',
        onChange: (manufacturer) => edit({ manufacturer }),
        ...invalid('manufacturer'),
      }}
      origin={{
        label: t('origin'),
        value: form.origin ?? '',
        onChange: (origin) => edit({ origin }),
        ...invalid('origin'),
      }}
      template={
        load.data.length
          ? {
              label: t('template'),
              placeholder: t('choose'),
              value: templateId,
              options: load.data
                .filter((item) => item.kind === form.kind)
                .map(({ id, name }) => ({ value: id, label: name })),
              onChange: (id) => {
                const item = load.data.find((candidate) => candidate.id === id);
                if (item) {
                  setTemplateId(id);
                  edit({
                    name: item.name,
                    manufacturer: item.manufacturer,
                    origin: item.origin,
                    detail: item.detail,
                  });
                }
              },
            }
          : undefined
      }
      analysis={{
        title: t('analysis'),
        fields: (detailFields[form.kind] ?? []).map((id) => ({
          id,
          input: {
            label: t(id),
            value: typeof form.detail?.[id] === 'number' ? form.detail[id] : NaN,
            onChange: (value) => {
              const next = { ...form.detail };
              if (Number.isFinite(value)) next[id] = value;
              else delete next[id];
              edit({ detail: next });
            },
            ...invalid(`detail.${id}`),
          },
        })),
      }}
      cancel={{ label: t('cancel'), onPress: props.onCancel }}
      save={{
        label: t('save'),
        disabled: saving || !form.name.trim(),
        onSubmit: () =>
          void submit(async () => {
            try {
              const item = await createIngredient(
                workspaceId,
                { ...form, detail: form.detail as NewIngredient['detail'], name: form.name.trim() },
                saveKey,
              );
              if (item) props.onCreated?.(item);
              else setLoad({ kind: 'empty' });
            } catch (error) {
              if (
                error instanceof ApiError &&
                (error.status === 400 || error.status === 422) &&
                error.errors.length
              ) {
                setFieldErrors(
                  error.errors.map(({ field }) => field.replace(/^\//, '').replaceAll('/', '.')),
                );
              } else throw error;
            }
          }),
      }}
    />
  );
}
