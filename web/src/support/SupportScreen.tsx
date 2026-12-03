import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import {
  createSupportRequest,
  getSupportRequest,
  listSupportRequests,
  resolveSupportRequest,
  type SupportRequestDetail,
  type SupportRequestPage,
} from './api';
import { supportText } from './text';
import './support.css';

export interface SupportScreenProps {
  workspaceId: string;
}

type LoadState =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: SupportRequestPage };

type DetailState =
  | { kind: 'idle' }
  | { kind: 'loading'; requestId: string }
  | { kind: 'error'; requestId: string }
  | { kind: 'ready'; detail: SupportRequestDetail };

export default function SupportScreen({ workspaceId }: SupportScreenProps) {
  const strings = supportText();
  const [reload, setReload] = useState(0);
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [detail, setDetail] = useState<DetailState>({ kind: 'idle' });
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('other');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listSupportRequests(workspaceId, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', page });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [reload, workspaceId]);

  const openRequest = useCallback(
    (requestId: string) => {
      setDetail({ kind: 'loading', requestId });
      const controller = new AbortController();
      void getSupportRequest(workspaceId, requestId, controller.signal).then(
        (value) => {
          if (!controller.signal.aborted) setDetail({ kind: 'ready', detail: value });
        },
        () => {
          if (!controller.signal.aborted) setDetail({ kind: 'error', requestId });
        },
      );
    },
    [workspaceId],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !body.trim()) {
      setMessage(strings.required);
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const created = await createSupportRequest(workspaceId, {
        topic,
        title: title.trim(),
        body: body.trim(),
      });
      setTitle('');
      setBody('');
      setDetail({ kind: 'ready', detail: created });
      setReload((value) => value + 1);
    } catch {
      setMessage(strings.error);
    } finally {
      setSubmitting(false);
    }
  }

  async function resolve(requestId: string) {
    try {
      const resolved = await resolveSupportRequest(workspaceId, requestId);
      setDetail({ kind: 'ready', detail: resolved });
      setMessage(strings.resolved);
      setReload((value) => value + 1);
    } catch {
      setMessage(strings.error);
    }
  }

  const filtered =
    load.kind === 'ready'
      ? load.page.items.filter((request) =>
          `${request.public_number} ${request.title}`
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase()),
        )
      : [];

  return (
    <section className="support-screen" aria-labelledby="support-title">
      <header className="support-screen__header">
        <h1 id="support-title">{strings.title}</h1>
        <label className="support-screen__search">
          <span>{strings.search}</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
      </header>

      {message && (
        <Callout tone={message === strings.resolved ? 'success' : 'error'} title={message} />
      )}

      <div className="support-screen__layout">
        <div className="support-screen__list">
          <h2>{strings.myRequests}</h2>
          {load.kind === 'loading' && <StateView kind="loading" title={strings.loading} />}
          {load.kind === 'error' && (
            <StateView
              kind="error"
              title={strings.error}
              action={
                <button type="button" onClick={() => setReload((value) => value + 1)}>
                  {strings.retry}
                </button>
              }
            />
          )}
          {load.kind === 'ready' && filtered.length === 0 && (
            <StateView kind="empty" title={strings.empty} />
          )}
          {load.kind === 'ready' && filtered.length > 0 && (
            <ul className="support-screen__requests">
              {filtered.map((request) => (
                <li key={request.id}>
                  <button type="button" onClick={() => openRequest(request.id)}>
                    <strong>{request.title}</strong>
                    <span>
                      #{request.public_number} · {strings.status[request.status] ?? request.status}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="support-screen__detail">
          <form className="support-screen__form" onSubmit={(event) => void submit(event)}>
            <h2>{strings.newRequest}</h2>
            <label>
              <span>{strings.topics[topic]}</span>
              <select value={topic} onChange={(event) => setTopic(event.currentTarget.value)}>
                {Object.entries(strings.topics).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{strings.requestTitle}</span>
              <input
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.currentTarget.value)}
              />
            </label>
            <label>
              <span>{strings.description}</span>
              <textarea
                required
                maxLength={20000}
                rows={7}
                value={body}
                onChange={(event) => setBody(event.currentTarget.value)}
              />
            </label>
            <button type="submit" disabled={submitting}>
              {submitting ? strings.sending : strings.send}
            </button>
          </form>

          {detail.kind === 'loading' && <StateView kind="loading" title={strings.loading} />}
          {detail.kind === 'error' && <StateView kind="error" title={strings.error} />}
          {detail.kind === 'ready' && (
            <article className="support-screen__conversation" aria-label={strings.details}>
              <header>
                <h2>
                  #{detail.detail.request.public_number} · {detail.detail.request.title}
                </h2>
                <span>
                  {strings.status[detail.detail.request.status] ?? detail.detail.request.status}
                </span>
              </header>
              <h3>{strings.messages}</h3>
              <ol>
                {detail.detail.messages.map((item) => (
                  <li key={item.id}>
                    <strong>{item.author === 'customer' ? strings.customer : strings.staff}</strong>
                    <p>{item.body}</p>
                  </li>
                ))}
              </ol>
              {!['resolved', 'closed'].includes(detail.detail.request.status) && (
                <button type="button" onClick={() => void resolve(detail.detail.request.id)}>
                  {strings.resolve}
                </button>
              )}
            </article>
          )}
        </div>
      </div>

      <Callout tone="info" title={strings.accessNotice}>
        {strings.accessBlocked}
      </Callout>
    </section>
  );
}
