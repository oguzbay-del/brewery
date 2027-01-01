import { useCallback, useState } from 'react';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  Checkbox,
  FieldGroup,
  NumberField,
  SelectField,
  StatusBadge,
  TextField,
} from '../kit';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import {
  createOrderTemplate,
  listOrderTemplates,
  listProducts,
  orderFromTemplate,
  readAll,
  updateOrderTemplate,
  type FinishedProduct,
  type NewOrderTemplate,
  type OrderTemplate,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { OrderCopyForm } from './OrderCopyForm';
import { FormFrame, LoadState, StaleDraft } from './parts';
import { changedFields, invalid, optionalNumber, withCurrent } from './support';

interface LineDraft {
  key: number;
  product: string;
  quantity: number;
  tax: number;
}

function TemplateForm({
  workspaceId,
  customerId,
  template,
  products,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  customerId: string;
  /** `null` for a new template. */
  template: OrderTemplate | null;
  products: FinishedProduct[];
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [name, setName] = useState(template?.name ?? '');
  const [active, setActive] = useState(template?.active ?? true);
  const [lines, setLines] = useState<LineDraft[]>(
    () =>
      template?.lines.map((line, key) => ({
        key,
        product: line.product_id,
        quantity: line.quantity,
        tax: line.tax_rate ?? 0,
      })) ?? [{ key: 0, product: '', quantity: Number.NaN, tax: 0 }],
  );
  const change = (key: number, next: Partial<LineDraft>) =>
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...next } : line)));

  const send = () => {
    const body: NewOrderTemplate = {
      name: name.trim(),
      active,
      lines: lines.map((line) => ({
        product_id: line.product,
        quantity: line.quantity,
        tax_rate: optionalNumber(line.tax) ?? 0,
      })),
    };
    void submit.save(
      () => {
        if (!template) {
          return createOrderTemplate(workspaceId, customerId, body, submit.keyFor(body));
        }
        const before: NewOrderTemplate = {
          name: template.name,
          active: template.active,
          lines: template.lines.map((line) => ({
            product_id: line.product_id,
            quantity: line.quantity,
            tax_rate: line.tax_rate ?? 0,
          })),
        };
        return updateOrderTemplate(workspaceId, template, changedFields(before, body));
      },
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(template ? 'ui.sales_order.edit_template' : 'ui.sales_order.new_template')}
      once={!template}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      {lines.map((line, index) => (
        <FieldGroup key={line.key} legend={t('ui.purchasing.line_named', { n: index + 1 })}>
          <SelectField
            label={t('ui.finished_stock.product')}
            isRequired
            value={line.product || null}
            onChange={(product) => change(line.key, { product })}
            options={withCurrent(
              products
                .filter((item) => item.active)
                .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
              line.product,
              products.find((item) => item.id === line.product)?.name ??
                t('ui.purchasing.selected_record'),
            )}
            {...invalid(error, `/lines/${index}/product_id`, t)}
          />
          <NumberField
            label={t('ui.finished_stock.quantity')}
            minValue={1}
            maxValue={1_000_000}
            isRequired
            value={line.quantity}
            onChange={(quantity) => change(line.key, { quantity })}
            formatOptions={{ maximumFractionDigits: 0 }}
            {...invalid(error, `/lines/${index}/quantity`, t)}
          />
          <NumberField
            label={t('ui.purchasing.tax_rate')}
            minValue={0}
            maxValue={100}
            value={line.tax}
            onChange={(tax) => change(line.key, { tax })}
            formatOptions={{ maximumFractionDigits: 2 }}
            {...invalid(error, `/lines/${index}/tax_rate`, t)}
          />
          {lines.length > 1 && (
            <Button
              variant="secondary"
              onPress={() => setLines((now) => now.filter((item) => item.key !== line.key))}
            >
              {t('ui.purchasing.remove_line')}
            </Button>
          )}
        </FieldGroup>
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setLines((now) => [
              ...now,
              {
                key: Math.max(...now.map((item) => item.key)) + 1,
                product: '',
                quantity: Number.NaN,
                tax: 0,
              },
            ])
          }
        >
          {t('ui.purchasing.add_line')}
        </Button>
      </div>
      <Checkbox label={t('ui.purchasing.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

type Open = { kind: 'edit'; template: OrderTemplate | null } | { kind: 'order'; id: string };

/** E67: the frequent orders of a customer. Each one makes a draft with the list prices of today. */
export function OrderTemplates({
  workspaceId,
  customerId,
  canWrite,
  onOrder,
}: {
  workspaceId: string;
  customerId: string;
  canWrite: boolean;
  onOrder: (orderId: string) => void;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [templates, products] = await Promise.all([
          listOrderTemplates(workspaceId, customerId, signal),
          readAll((cursor) => listProducts(workspaceId, { limit: 200, cursor }, signal)),
        ]);
        return { templates, products };
      },
      [workspaceId, customerId],
    ),
  );
  const show = (next: Open) => {
    setNotice(null);
    setOpen(next);
  };
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const heading = <Heading level={2}>{t('ui.sales_order.templates')}</Heading>;
  if (load.status !== 'ready') {
    return (
      <section className="trade-section">
        {heading}
        <LoadState load={load} />
      </section>
    );
  }
  const { templates, products } = load.data;
  const nameOf = (id: string) =>
    products.find((item) => item.id === id)?.name ?? t('ui.purchasing.item_unknown');
  const source = open?.kind === 'order' ? templates.find((item) => item.id === open.id) : null;
  return (
    <section className="trade-section">
      {heading}
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open?.kind === 'edit' && (
        <TemplateForm
          key={open.template?.id ?? 'new'}
          workspaceId={workspaceId}
          customerId={customerId}
          template={open.template}
          products={products}
          onSaved={() => close('saved')}
          onCancel={() => close(null, true)}
          onStale={() => setNotice('stale')}
        />
      )}
      {source && (
        <OrderCopyForm
          key={source.id}
          workspaceId={workspaceId}
          customerId={customerId}
          title={t('ui.sales_order.order_named', { name: source.name })}
          hint={t('ui.sales_order.template_order_hint')}
          write={(body, key) => orderFromTemplate(workspaceId, source.id, body, key)}
          onSaved={(order) => onOrder(order.id)}
          onCancel={() => close(null)}
        />
      )}
      {templates.length === 0 ? (
        <p className="trade-muted">{t('ui.sales_order.empty_templates')}</p>
      ) : (
        <List className="trade-lines">
          {templates.map((template) => (
            <ListItem key={template.id} className="trade-line">
              <strong>{template.name}</strong>
              {!template.active && (
                <StatusBadge tone="neutral" label={t('ui.purchasing.inactive')} />
              )}
              <span>
                {template.lines
                  .map((line) => `${formatNumber(line.quantity)} × ${nameOf(line.product_id)}`)
                  .join(', ')}
              </span>
              {canWrite && !open && (
                <>
                  {template.active && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t('ui.sales_order.order_named', { name: template.name })}
                      onPress={() => show({ kind: 'order', id: template.id })}
                    >
                      {t('ui.sales_order.create_draft')}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={t('ui.purchasing.edit_named', { name: template.name })}
                    onPress={() => show({ kind: 'edit', template })}
                  >
                    {t('ui.purchasing.edit')}
                  </Button>
                </>
              )}
            </ListItem>
          ))}
        </List>
      )}
      {canWrite && !open && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => show({ kind: 'edit', template: null })}>
            {t('ui.sales_order.new_template')}
          </Button>
        </div>
      )}
    </section>
  );
}
