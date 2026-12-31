import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SelectField, StateView, StatusBadge, TextField } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import { createSupplierDocument, listSupplierDocuments, type NewSupplierDocument } from './api';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState } from './parts';
import { DOCUMENT_KINDS, invalid, optional, today } from './support';

function DocumentForm({
  workspaceId,
  supplierId,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  supplierId: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [kind, setKind] = useState<string>('contract');
  const [title, setTitle] = useState('');
  const [number, setNumber] = useState('');
  const [issued, setIssued] = useState('');
  const [expires, setExpires] = useState('');

  const send = async () => {
    const body: NewSupplierDocument = {
      kind,
      title: title.trim(),
      document_no: optional(number),
      issued_on: optional(issued),
      expires_on: optional(expires),
    };
    const done = await submit.run(() =>
      createSupplierDocument(workspaceId, supplierId, body, submit.keyFor(body)),
    );
    if (done) onSaved();
  };

  return (
    <FormFrame
      title={t('ui.purchasing.add_document')}
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.purchasing.document_kind')}
        value={kind}
        onChange={setKind}
        options={DOCUMENT_KINDS.map((value) => ({ value, label: t(`ui.purchasing.doc_${value}`) }))}
      />
      <TextField
        label={t('ui.purchasing.document_title')}
        value={title}
        onChange={setTitle}
        maxLength={200}
        isRequired
        {...invalid(error, '/title', t)}
      />
      <TextField
        label={t('ui.purchasing.document_no')}
        value={number}
        onChange={setNumber}
        maxLength={100}
        {...invalid(error, '/document_no', t)}
      />
      <DayField label={t('ui.purchasing.issued_on')} value={issued} onChange={setIssued} />
      <DayField
        label={t('ui.purchasing.expires_on')}
        value={expires}
        onChange={setExpires}
        {...invalid(error, '/expires_on', t)}
      />
    </FormFrame>
  );
}

/** The document records of a supplier. The server keeps no file. */
export function SupplierDocuments({
  workspaceId,
  supplierId,
  canManage,
}: {
  workspaceId: string;
  supplierId: string;
  canManage: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [adding, setAdding] = useState(false);
  const documents = useLoad(
    useCallback(
      (signal: AbortSignal) => listSupplierDocuments(workspaceId, supplierId, signal),
      [workspaceId, supplierId],
    ),
  );
  const day = today();
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.purchasing.documents')}</Heading>
      {canManage && !adding && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => setAdding(true)}>
            {t('ui.purchasing.add_document')}
          </Button>
        </div>
      )}
      {adding && (
        <DocumentForm
          workspaceId={workspaceId}
          supplierId={supplierId}
          onSaved={() => {
            setAdding(false);
            documents.reload();
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {documents.status !== 'ready' ? (
        <LoadState load={documents} />
      ) : (
        <DataTable
          aria-label={t('ui.purchasing.documents')}
          rows={documents.data}
          emptyState={<StateView kind="empty" title={t('ui.purchasing.empty_documents')} />}
          columns={[
            {
              id: 'title',
              header: t('ui.purchasing.document_title'),
              isRowHeader: true,
              render: (row) => row.title,
            },
            {
              id: 'kind',
              header: t('ui.purchasing.document_kind'),
              render: (row) => t(`ui.purchasing.doc_${row.kind}`),
            },
            {
              id: 'number',
              header: t('ui.purchasing.document_no'),
              render: (row) => row.document_no ?? '—',
            },
            {
              id: 'issued',
              header: t('ui.purchasing.issued_on'),
              render: (row) => (row.issued_on ? formatDay(row.issued_on, locale) : '—'),
            },
            {
              id: 'expires',
              header: t('ui.purchasing.expires_on'),
              render: (row) =>
                row.expires_on ? (
                  <span className="trade-line">
                    {formatDay(row.expires_on, locale)}
                    {row.expires_on < day && (
                      <StatusBadge tone="error" label={t('ui.purchasing.expired')} />
                    )}
                  </span>
                ) : (
                  '—'
                ),
            },
          ]}
        />
      )}
    </section>
  );
}
