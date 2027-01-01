import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, FieldGroup, SelectField, TextField } from '../kit';
import { useLoad, useSubmit } from './hooks';
import {
  getExportMapping,
  updateExportMapping,
  type ExportMapping,
  type NewExportMapping,
  type Tagged,
} from './operationsApi';
import { FormFrame, LoadState, StaleDraft } from './parts';
import { invalid } from './support';

/** Select value for a column with the same text in every row. */
const CONSTANT = 'constant';
const DATES = ['iso', 'dmy', 'mdy'] as const;
const DECIMALS = ['dot', 'comma'] as const;

interface ColumnDraft {
  key: number;
  header: string;
  field: string;
  constant: string;
}

function MappingFields({
  workspaceId,
  mapping,
  onSaved,
  onCancel,
  onReload,
}: {
  workspaceId: string;
  mapping: Tagged<ExportMapping>;
  onSaved: () => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [stale, setStale] = useState(false);
  const [dates, setDates] = useState(mapping.value.date_format);
  const [decimals, setDecimals] = useState(mapping.value.decimal_separator);
  const [columns, setColumns] = useState<ColumnDraft[]>(() =>
    mapping.value.columns.map((column, key) => ({
      key,
      header: column.header,
      field: column.field ?? CONSTANT,
      constant: column.constant ?? '',
    })),
  );
  const change = (key: number, next: Partial<ColumnDraft>) =>
    setColumns((now) => now.map((item) => (item.key === key ? { ...item, ...next } : item)));
  const move = (index: number, by: number) =>
    setColumns((now) => {
      const next = [...now];
      const [column] = next.splice(index, 1);
      if (column) next.splice(index + by, 0, column);
      return next;
    });
  const send = () => {
    const body: NewExportMapping = {
      date_format: dates,
      decimal_separator: decimals,
      columns: columns.map((column) =>
        column.field === CONSTANT
          ? { header: column.header.trim(), field: null, constant: column.constant }
          : { header: column.header.trim(), field: column.field, constant: null },
      ),
    };
    void submit.save(
      () => updateExportMapping(workspaceId, mapping, body),
      onSaved,
      () => setStale(true),
    );
  };
  return (
    <>
      {stale && <StaleDraft onLoad={onReload} />}
      <FormFrame
        title={t('ui.accounting.mapping')}
        submit={submit}
        onSubmit={send}
        onCancel={onCancel}
      >
        <p className="trade-muted">{t('ui.accounting.mapping_hint')}</p>
        <SelectField
          label={t('ui.accounting.date_format')}
          value={dates}
          onChange={setDates}
          options={DATES.map((value) => ({ value, label: t(`ui.accounting.date_${value}`) }))}
        />
        <SelectField
          label={t('ui.accounting.decimal_separator')}
          value={decimals}
          onChange={setDecimals}
          options={DECIMALS.map((value) => ({ value, label: t(`ui.accounting.decimal_${value}`) }))}
        />
        {columns.map((column, index) => {
          const named = t('ui.accounting.column_named', { n: index + 1 });
          const field = (name: string) => invalid(error, `/columns/${index}/${name}`, t);
          return (
            <FieldGroup key={column.key} legend={named}>
              <TextField
                label={t('ui.accounting.column_header')}
                value={column.header}
                onChange={(header) => change(column.key, { header })}
                maxLength={64}
                isRequired
                {...field('header')}
              />
              <SelectField
                label={t('ui.accounting.column_field')}
                value={column.field}
                onChange={(value) => change(column.key, { field: value })}
                options={[
                  { value: CONSTANT, label: t('ui.accounting.constant') },
                  ...mapping.value.fields.map((value) => ({
                    value,
                    label: t(`ui.accounting.field_${value}`),
                  })),
                ]}
                {...field('field')}
              />
              {column.field === CONSTANT && (
                <TextField
                  label={t('ui.accounting.constant')}
                  value={column.constant}
                  onChange={(constant) => change(column.key, { constant })}
                  maxLength={200}
                  {...field('constant')}
                />
              )}
              <div className="trade-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={index === 0}
                  aria-label={t('ui.shipment.move_up_named', { name: named })}
                  onPress={() => move(index, -1)}
                >
                  {t('ui.shipment.move_up')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={index === columns.length - 1}
                  aria-label={t('ui.shipment.move_down_named', { name: named })}
                  onPress={() => move(index, 1)}
                >
                  {t('ui.shipment.move_down')}
                </Button>
                {columns.length > 1 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t('ui.shipment.remove_stop_named', { name: named })}
                    onPress={() =>
                      setColumns((now) => now.filter((item) => item.key !== column.key))
                    }
                  >
                    {t('ui.shipment.remove_stop')}
                  </Button>
                )}
              </div>
            </FieldGroup>
          );
        })}
        <div className="trade-actions">
          <Button
            variant="secondary"
            isDisabled={columns.length >= 60}
            onPress={() =>
              setColumns((now) => [
                ...now,
                {
                  key: Math.max(...now.map((item) => item.key)) + 1,
                  header: '',
                  field: CONSTANT,
                  constant: '',
                },
              ])
            }
          >
            {t('ui.accounting.add_column')}
          </Button>
        </div>
      </FormFrame>
    </>
  );
}

/** The columns of the accounting files, for each kind of export. */
export function MappingForm({
  workspaceId,
  kinds,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  kinds: string[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const [kind, setKind] = useState(kinds[0] ?? '');
  const mapping = useLoad(
    useCallback(
      (signal: AbortSignal) => getExportMapping(workspaceId, kind, signal),
      [workspaceId, kind],
    ),
  );
  return (
    <>
      <div className="trade-filters">
        <SelectField
          label={t('ui.accounting.mapping_kind')}
          value={kind}
          onChange={setKind}
          options={kinds.map((value) => ({ value, label: t(`ui.accounting.kind_${value}`) }))}
        />
      </div>
      {mapping.status !== 'ready' ? (
        <LoadState load={mapping} />
      ) : (
        <MappingFields
          key={`${kind}:${mapping.data.etag ?? ''}`}
          workspaceId={workspaceId}
          mapping={mapping.data}
          onSaved={onSaved}
          onCancel={onCancel}
          onReload={mapping.reload}
        />
      )}
    </>
  );
}
