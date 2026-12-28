import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { updateIngredient, type Ingredient, type IngredientEdit as Patch } from './api';
import { Form, Input, Label, TextArea } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

const TEXTS = {
  en: {
    edit: 'Edit',
    name: 'Name',
    manufacturer: 'Manufacturer',
    origin: 'Origin',
    notes: 'Notes',
    save: 'Save',
    cancel: 'Cancel',
    denied: 'You do not have permission to change ingredients.',
    stale: 'The ingredient changed. It is loaded again.',
    failed: 'The change failed.',
  },
  tr: {
    edit: 'Düzenle',
    name: 'Ad',
    manufacturer: 'Üretici',
    origin: 'Menşe',
    notes: 'Notlar',
    save: 'Kaydet',
    cancel: 'Vazgeç',
    denied: 'Malzeme değiştirme yetkiniz yok.',
    stale: 'Malzeme değişti, yeniden yüklendi.',
    failed: 'Değişiklik yapılamadı.',
  },
};

const OPTIONAL = ['manufacturer', 'origin', 'notes'] as const;

/** Only the changed fields; an emptied optional field is `null`. */
function changes(before: Ingredient, form: FormData): Patch {
  const patch: Patch = {};
  const name = String(form.get('name') ?? '').trim();
  if (name && name !== before.name) patch.name = name;
  for (const field of OPTIONAL) {
    const value = String(form.get(field) ?? '').trim() || null;
    if (value !== (before[field] || null)) patch[field] = value;
  }
  return patch;
}

/** E17: edit an ingredient of the workspace. A library ingredient has no form. */
export function IngredientEdit({
  workspaceId,
  ingredient,
  stale = false,
  onReload,
}: {
  workspaceId: string;
  ingredient: Ingredient;
  /** The last save met a newer version. The host loads again and shows this. */
  stale?: boolean;
  onReload: (saved: boolean) => void;
}) {
  const texts = resolveLocale().toLowerCase().startsWith('tr') ? TEXTS.tr : TEXTS.en;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<'denied' | 'stale' | 'failed' | null>(
    stale ? 'stale' : null,
  );

  if (ingredient.source !== 'user') return null;

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const patch = changes(ingredient, new FormData(event.currentTarget));
    if (Object.keys(patch).length === 0) {
      setOpen(false);
      return;
    }
    setBusy(true);
    setFailure(null);
    updateIngredient(workspaceId, ingredient.id, patch, ingredient.version)
      .then(
        () => {
          setOpen(false);
          onReload(true);
        },
        (error: unknown) => {
          const status = error instanceof ApiError ? error.status : null;
          if (status === 412) {
            setOpen(false);
            onReload(false);
          } else {
            setFailure(status === 403 ? 'denied' : 'failed');
          }
        },
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className="inventory-edit">
      {failure && <p role="alert">{texts[failure]}</p>}
      {!open ? (
        <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
          {texts.edit}
        </Button>
      ) : (
        <Form onSubmit={submit}>
          <Label>
            {texts.name}
            <Input name="name" defaultValue={ingredient.name} maxLength={200} required />
          </Label>
          <Label>
            {texts.manufacturer}
            <Input
              name="manufacturer"
              defaultValue={ingredient.manufacturer ?? ''}
              maxLength={200}
            />
          </Label>
          <Label>
            {texts.origin}
            <Input name="origin" defaultValue={ingredient.origin ?? ''} maxLength={100} />
          </Label>
          <Label>
            {texts.notes}
            <TextArea name="notes" defaultValue={ingredient.notes ?? ''} />
          </Label>
          <Button variant="primary" type="submit" isDisabled={busy}>
            {texts.save}
          </Button>
          <Button
            variant="secondary"
            type="button"
            isDisabled={busy}
            onClick={() => setOpen(false)}
          >
            {texts.cancel}
          </Button>
        </Form>
      )}
    </div>
  );
}
