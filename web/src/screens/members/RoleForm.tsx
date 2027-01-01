import { useState } from 'react';
import { useTranslate } from '../../i18n/useText';
import { Checkbox, FieldGroup, TextField } from '../../kit';
import type { Submit } from '../../trade/hooks';
import { FormFrame } from '../../trade/parts';
import { memberErrorKey, type NewRole } from './api';
import { PERMISSION_GROUPS } from './permissions';

/** The name and the permissions of a role. */
export function RoleForm({
  title,
  start,
  isNew,
  submit,
  onSave,
  onCancel,
}: {
  title: string;
  start: NewRole;
  isNew: boolean;
  submit: Submit;
  onSave: (role: NewRole) => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const [name, setName] = useState(start.name);
  const [codes, setCodes] = useState<ReadonlySet<string>>(new Set(start.permissions));

  const toggle = (code: string, on: boolean) =>
    setCodes((now) => {
      const next = new Set(now);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });

  return (
    <FormFrame
      title={title}
      once={isNew}
      submit={submit}
      refusedText={submit.error ? t(memberErrorKey(submit.error)) : undefined}
      onSubmit={() =>
        onSave({
          name: name.trim(),
          landing_screen: start.landing_screen ?? null,
          // A code that this version does not know stays in the role.
          permissions: [...codes].sort(),
        })
      }
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.members.role_name')}
        value={name}
        onChange={setName}
        maxLength={100}
        isRequired
      />
      {PERMISSION_GROUPS.map(([group, list]) => (
        <FieldGroup key={group} legend={t(`ui.permission_group.${group}`)}>
          {list.map((code) => (
            <Checkbox
              key={code}
              label={t(`ui.permission.${code}`)}
              isSelected={codes.has(code)}
              onChange={(on) => toggle(code, on)}
            />
          ))}
        </FieldGroup>
      ))}
    </FormFrame>
  );
}
