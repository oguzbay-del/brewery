import { useState, type FormEvent } from 'react';
import { Button, NumberField, TextField } from '../../kit';
import { Form, Heading } from '../../kit/Elements/Elements';
import type { Style, StyleInput } from './api';
import type { OwnGuideText } from './ownText';
import type { E38Text } from './text';

type RangeKey = Exclude<keyof StyleInput, 'name' | 'code' | 'category' | 'notes'>;

const RANGES: {
  metric: 'og' | 'fg' | 'ibu' | 'srm' | 'abv' | 'co2';
  min: RangeKey;
  max: RangeKey;
}[] = [
  { metric: 'og', min: 'og_min_sg', max: 'og_max_sg' },
  { metric: 'fg', min: 'fg_min_sg', max: 'fg_max_sg' },
  { metric: 'ibu', min: 'ibu_min', max: 'ibu_max' },
  { metric: 'srm', min: 'srm_min', max: 'srm_max' },
  { metric: 'abv', min: 'abv_min_pct', max: 'abv_max_pct' },
  { metric: 'co2', min: 'co2_min_vols', max: 'co2_max_vols' },
];

const emptyToNull = (value: string): string | null => value.trim() || null;

export interface StyleFormProps {
  /** The style to change. Without it the form adds a style. */
  style: Style | null;
  text: OwnGuideText;
  metrics: E38Text;
  isBusy: boolean;
  onSubmit: (body: StyleInput) => void;
  onCancel: () => void;
}

/** The form of one style of an own guide. The server checks the ranges. */
export function StyleForm({ style, text, metrics, isBusy, onSubmit, onCancel }: StyleFormProps) {
  const [name, setName] = useState(style?.name ?? '');
  const [code, setCode] = useState(style?.code ?? '');
  const [category, setCategory] = useState(style?.category ?? '');
  const [values, setValues] = useState<Partial<Record<RangeKey, number | null>>>(() =>
    Object.fromEntries(
      RANGES.flatMap(({ min, max }) => [min, max]).map((key) => [key, style?.[key] ?? null]),
    ),
  );

  function submit(event: FormEvent): void {
    event.preventDefault();
    onSubmit({
      name: name.trim(),
      code: emptyToNull(code),
      category: emptyToNull(category),
      ...values,
    });
  }

  const field = (key: RangeKey, label: string, isGravity: boolean) => (
    <NumberField
      key={key}
      label={label}
      minValue={0}
      formatOptions={{ maximumFractionDigits: isGravity ? 4 : 2 }}
      value={values[key] ?? NaN}
      isDisabled={isBusy}
      onChange={(value) =>
        setValues((current) => ({ ...current, [key]: Number.isNaN(value) ? null : value }))
      }
    />
  );

  return (
    <Form className="e38-own__form" onSubmit={submit}>
      <Heading level={3}>{style ? text.editStyle : text.addStyle}</Heading>
      <div className="e38-own__fields">
        <TextField
          label={text.styleName}
          value={name}
          maxLength={200}
          isDisabled={isBusy}
          onChange={setName}
        />
        <TextField
          label={text.code}
          value={code}
          maxLength={20}
          isDisabled={isBusy}
          onChange={setCode}
        />
        <TextField
          label={text.category}
          value={category}
          maxLength={200}
          isDisabled={isBusy}
          onChange={setCategory}
        />
      </div>
      <div className="e38-own__fields">
        {RANGES.flatMap(({ metric, min, max }) => {
          const isGravity = metric === 'og' || metric === 'fg';
          const label = isGravity ? text.sg(metrics[metric]) : metrics[metric];
          return [
            field(min, text.lowest(label), isGravity),
            field(max, text.highest(label), isGravity),
          ];
        })}
      </div>
      <div className="e38-own__actions">
        <Button variant="primary" type="submit" isDisabled={isBusy}>
          {text.saveStyle}
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onCancel}>
          {text.cancel}
        </Button>
      </div>
    </Form>
  );
}
