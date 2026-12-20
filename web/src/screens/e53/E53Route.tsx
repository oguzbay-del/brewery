import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { E53Screen, type E53Ion } from './E53Screen';
import { createWaterProfile, type WaterProfile, type WaterProfileCreate } from './api';
import { e53Text } from './text';

export interface E53RouteProps {
  workspaceId: string;
  onSaved?: (profile: WaterProfile) => void;
}

const ionFields = [
  ['calcium', 'calcium_mg_l'],
  ['magnesium', 'magnesium_mg_l'],
  ['sodium', 'sodium_mg_l'],
  ['chloride', 'chloride_mg_l'],
  ['sulfate', 'sulfate_mg_l'],
  ['bicarbonate', 'bicarbonate_mg_l'],
] as const;

type IonId = (typeof ionFields)[number][0];

export function E53Route({ workspaceId, onSaved }: E53RouteProps) {
  const text = e53Text();
  const [name, setName] = useState('');
  const [values, setValues] = useState<Partial<Record<IonId, number | null>>>({});
  const [nameError, setNameError] = useState<string>();
  const [ionErrors, setIonErrors] = useState<Partial<Record<IonId, string>>>({});
  const [formError, setFormError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const idempotencyKey = useRef(crypto.randomUUID());
  const rejectedPayload = useRef<string | null>(null);

  const onSubmit = useCallback(() => {
    setNameError(undefined);
    setIonErrors({});
    setFormError(undefined);
    setNotice(undefined);
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(text.nameRequired);
      return;
    }
    const body: WaterProfileCreate = { kind: 'source', name: trimmed };
    for (const [id, field] of ionFields) {
      const value = values[id];
      if (typeof value === 'number') body[field] = value;
    }
    const payload = JSON.stringify(body);
    // Only a verified field-validation rejection releases the key: a corrected
    // payload gets a fresh key, an unchanged retry keeps the rejected one.
    if (rejectedPayload.current !== null && rejectedPayload.current !== payload) {
      idempotencyKey.current = crypto.randomUUID();
    }
    // Clear the old evidence before the request. A new verified field rejection
    // records it again, so an ambiguous failure cannot keep stale evidence.
    rejectedPayload.current = null;
    setIsSubmitting(true);
    createWaterProfile(workspaceId, body, idempotencyKey.current)
      .then((profile) => {
        idempotencyKey.current = crypto.randomUUID();
        setNotice(text.saved);
        onSaved?.(profile);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 403) {
          setForbidden(true);
          return;
        }
        if (error instanceof ApiError && error.status === 422) {
          const nextIons: Partial<Record<IonId, string>> = {};
          let handled = false;
          for (const issue of error.errors) {
            if (issue.field === '/name') {
              setNameError(text.nameRequired);
              handled = true;
              continue;
            }
            const match = ionFields.find(([, field]) => issue.field === `/${field}`);
            if (match) {
              nextIons[match[0]] = text.invalidValue;
              handled = true;
            }
          }
          setIonErrors(nextIons);
          if (handled) {
            rejectedPayload.current = payload;
            return;
          }
        }
        setFormError(text.saveError);
      })
      .finally(() => setIsSubmitting(false));
  }, [name, values, workspaceId, onSaved, text]);

  const ions: E53Ion[] = ionFields.map(([id]) => ({
    id,
    label: text[id],
    unit: text.unit,
    value: values[id] ?? null,
    error: ionErrors[id],
  }));

  return (
    <E53Screen
      title={text.title}
      description={text.description}
      state={forbidden ? { kind: 'forbidden', title: text.forbiddenTitle } : undefined}
      nameLabel={text.name}
      name={name}
      onNameChange={(value) => {
        setName(value);
        setNameError(undefined);
      }}
      nameError={nameError}
      ionsLegend={text.ions}
      ions={ions}
      onIonChange={(id, value) => {
        setValues((current) => ({ ...current, [id as IonId]: value }));
        setIonErrors((current) => ({ ...current, [id]: undefined }));
      }}
      submitLabel={text.submit}
      onSubmit={onSubmit}
      isSubmitting={isSubmitting}
      formError={formError}
      notice={notice}
    />
  );
}
