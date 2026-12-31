import { useCallback, useState, type ReactNode } from 'react';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  DataTable,
  SearchField,
  SelectField,
  StateView,
  StatusBadge,
  type DataTableColumn,
} from '../kit';
import type { CardQuery, Page } from './api';
import { usePages } from './hooks';
import { LoadState, MoreButton, TradePage } from './parts';

export interface Card {
  id: string;
  code: string;
  name: string;
  active: boolean;
}

export interface CardFormProps<T> {
  /** `null` for a new card. */
  card: T | null;
  onSaved: () => void;
  onCancel: () => void;
  /** The card has a newer version: the list loads again. */
  onStale: () => void;
}

export interface CardScreenProps<T extends Card> {
  title: string;
  description: string;
  newLabel: string;
  /** Must keep its identity (`useCallback`). */
  load: (query: CardQuery, signal?: AbortSignal) => Promise<Page<T>>;
  columns: DataTableColumn<T>[];
  canEdit: boolean;
  form: (props: CardFormProps<T>) => ReactNode;
  /** More buttons in the row of a card. */
  rowActions?: (card: T) => ReactNode;
  children?: ReactNode;
}

/** The list and the form of one kind of card in Settings (items, warehouses, products). */
export function CardScreen<T extends Card>({
  title,
  description,
  newLabel,
  load,
  columns,
  canEdit,
  form,
  rowActions,
  children,
}: CardScreenProps<T>) {
  const t = useTranslate();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [active, setActive] = useState('all');
  const [editing, setEditing] = useState<{ card: T | null } | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const pages = usePages<T>(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        load({ q, active: active === 'all' ? undefined : active === 'active', cursor }, signal),
      [load, q, active],
    ),
  );

  const open = (card: T | null) => {
    setNotice(null);
    setEditing({ card });
  };
  const close = (next: 'saved' | 'stale' | null) => {
    setEditing(null);
    setNotice(next);
    if (next) pages.reload();
  };

  const allColumns: DataTableColumn<T>[] = [
    { id: 'code', header: t('ui.purchasing.code'), render: (card) => card.code },
    {
      id: 'name',
      header: t('ui.purchasing.name'),
      isRowHeader: true,
      render: (card) => card.name,
    },
    ...columns,
    {
      id: 'active',
      header: t('ui.purchasing.status'),
      render: (card) => (
        <StatusBadge
          tone={card.active ? 'success' : 'neutral'}
          label={t(card.active ? 'ui.purchasing.active' : 'ui.purchasing.inactive')}
        />
      ),
    },
  ];
  if (canEdit || rowActions) {
    allColumns.push({
      id: 'actions',
      header: t('ui.purchasing.actions'),
      render: (card) => (
        <div className="trade-actions">
          {canEdit && (
            <Button
              variant="secondary"
              size="sm"
              aria-label={t('ui.purchasing.edit_named', { name: card.name })}
              onPress={() => open(card)}
            >
              {t('ui.purchasing.edit')}
            </Button>
          )}
          {rowActions?.(card)}
        </div>
      ),
    });
  }

  return (
    <TradePage
      title={title}
      description={description}
      actions={canEdit && !editing && <Button onPress={() => open(null)}>{newLabel}</Button>}
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && (
        <Callout tone="warning" role="alert" title={t('ui.purchasing.stale')} />
      )}
      {editing && (
        // The key gives the form of each card its own state.
        <div key={editing.card?.id ?? 'new'}>
          {form({
            card: editing.card,
            onSaved: () => close('saved'),
            onCancel: () => close(null),
            onStale: () => close('stale'),
          })}
        </div>
      )}
      <div className="trade-filters">
        <SearchField
          label={t('ui.purchasing.search_cards')}
          clearLabel={t('ui.purchasing.clear')}
          value={text}
          onChange={setText}
          onSubmit={(value) => setQ(value.trim())}
          onClear={() => setQ('')}
        />
        <SelectField
          label={t('ui.purchasing.status')}
          value={active}
          onChange={setActive}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            { value: 'active', label: t('ui.purchasing.active') },
            { value: 'inactive', label: t('ui.purchasing.inactive') },
          ]}
        />
      </div>
      {pages.status !== 'ready' ? (
        <LoadState load={pages} />
      ) : (
        <DataTable
          aria-label={title}
          columns={allColumns}
          rows={pages.data}
          emptyState={<StateView kind="empty" title={t('ui.purchasing.empty_cards')} />}
        />
      )}
      <MoreButton pages={pages} />
      {children}
    </TradePage>
  );
}
