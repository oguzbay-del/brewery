import { useId } from 'react';
import {
  StateView,
  type StateViewProps,
  Button,
  Callout,
  FieldGroup,
  SearchField,
  SegmentedControl,
  SelectField,
  StatusBadge,
  TextField,
  Toggle,
  type SearchFieldProps,
  type SegmentedControlProps,
  type SelectFieldProps,
  type StatusBadgeProps,
  type ToggleProps,
} from '../../kit';
import './E63Screen.css';
import { Heading, List, ListItem } from '../../kit/Elements/Elements';

interface Action {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

interface DraftMessage {
  label: string;
  value: string;
  onChange: (value: string) => void;
  submit: Action;
}

export type E63ScreenProps = {
  title: string;
  description?: string;
} & (
  | {
      kind: 'ready';
      /** The visible answer of the last failed action, for example a 409 or a 429. */
      alert?: { title: string; detail?: string; action?: Action };
      help: {
        title: string;
        search: SearchFieldProps;
        /** `body` holds the paragraphs. They show under the title while the article is open. */
        articles: Array<Action & { id: string; body: readonly string[]; isOpen: boolean }>;
        searchStatus?: StateViewProps;
        serviceStatus?: StatusBadgeProps;
      };
      requests: {
        title: string;
        items: Array<Action & { id: string; status: StatusBadgeProps; reference: string }>;
        open?: Action;
        /** Shown when `items` is empty. */
        empty?: Omit<StateViewProps, 'kind'>;
      };
      draft?: {
        title: string;
        kind?: SegmentedControlProps;
        topic: SelectFieldProps;
        relatedRecord?: SelectFieldProps;
        message: DraftMessage;
        attachments?: Action;
        diagnostics?: ToggleProps;
        access?: ToggleProps;
        notice?: { title: string; detail: string };
        cancel: Action;
      };
      thread?: {
        title: string;
        status: StatusBadgeProps;
        events: Array<{ id: string; author: string; time: string; text: string }>;
        /** The time limit of the support access for this request. */
        access?: { title: string; detail?: string };
        /** Shown for a closed request, which takes no reply. */
        closedNotice?: { title: string; detail: string };
        reply?: DraftMessage;
        resolve?: Action;
        giveAccess?: Action;
        revokeAccess?: Action;
      };
    }
  | { kind: 'loading' | 'empty' | 'error' | 'permission'; status: Omit<StateViewProps, 'kind'> }
);

export function E63Screen(props: E63ScreenProps) {
  const titleId = useId();
  const { title, description } = props;

  return (
    <section className="e63-screen" aria-labelledby={titleId}>
      <header>
        <Heading level={1} id={titleId}>
          {title}
        </Heading>
        {description && <p>{description}</p>}
      </header>
      {props.kind === 'ready' ? (
        <>
          {props.alert && (
            <Callout
              tone="warning"
              title={props.alert.title}
              action={
                props.alert.action && (
                  <Button
                    variant="secondary"
                    onPress={props.alert.action.onPress}
                    isDisabled={props.alert.action.disabled}
                  >
                    {props.alert.action.label}
                  </Button>
                )
              }
            >
              {props.alert.detail}
            </Callout>
          )}
          <section className="e63-panel">
            <Heading level={2}>{props.help.title}</Heading>
            <SearchField {...props.help.search} />
            {props.help.searchStatus && <StateView {...props.help.searchStatus} />}
            {props.help.articles.length > 0 && (
              <List className="e63-list">
                {props.help.articles.map((article) => (
                  <ListItem key={article.id}>
                    <Button
                      variant="plain"
                      onPress={article.onPress}
                      isDisabled={article.disabled}
                      aria-expanded={article.isOpen}
                    >
                      {article.label}
                    </Button>
                    {article.isOpen && article.body.map((text) => <p key={text}>{text}</p>)}
                  </ListItem>
                ))}
              </List>
            )}
            {props.help.serviceStatus && <StatusBadge {...props.help.serviceStatus} />}
          </section>
          <section className="e63-panel">
            <Heading level={2}>{props.requests.title}</Heading>
            {props.requests.open && (
              <Button
                // An open form or thread has the main action of the screen.
                variant={props.draft || props.thread?.reply ? 'secondary' : 'primary'}
                onPress={props.requests.open.onPress}
                isDisabled={props.requests.open.disabled}
              >
                {props.requests.open.label}
              </Button>
            )}
            {props.requests.items.length === 0 && props.requests.empty && (
              <StateView {...props.requests.empty} kind="empty" />
            )}
            {props.requests.items.length > 0 && (
              <List className="e63-list">
                {props.requests.items.map((request) => (
                  <ListItem key={request.id}>
                    <Button variant="plain" onPress={request.onPress} isDisabled={request.disabled}>
                      {request.label}
                    </Button>
                    <p>{request.reference}</p>
                    <StatusBadge {...request.status} />
                  </ListItem>
                ))}
              </List>
            )}
          </section>
          {props.draft && (
            <section className="e63-panel">
              <Heading level={2}>{props.draft.title}</Heading>
              <FieldGroup legend={props.draft.title}>
                {props.draft.kind && <SegmentedControl {...props.draft.kind} />}
                <SelectField {...props.draft.topic} />
                {props.draft.relatedRecord && <SelectField {...props.draft.relatedRecord} />}
                <TextField
                  label={props.draft.message.label}
                  value={props.draft.message.value}
                  onChange={props.draft.message.onChange}
                />
                {props.draft.attachments && (
                  <Button
                    variant="secondary"
                    onPress={props.draft.attachments.onPress}
                    isDisabled={props.draft.attachments.disabled}
                  >
                    {props.draft.attachments.label}
                  </Button>
                )}
                {props.draft.diagnostics && <Toggle {...props.draft.diagnostics} />}
                {props.draft.access && <Toggle {...props.draft.access} />}
              </FieldGroup>
              {props.draft.notice && (
                <Callout tone="info" title={props.draft.notice.title}>
                  {props.draft.notice.detail}
                </Callout>
              )}
              <div className="e63-actions">
                <Button
                  variant="secondary"
                  onPress={props.draft.cancel.onPress}
                  isDisabled={props.draft.cancel.disabled}
                >
                  {props.draft.cancel.label}
                </Button>
                <Button
                  onPress={props.draft.message.submit.onPress}
                  isDisabled={props.draft.message.submit.disabled}
                >
                  {props.draft.message.submit.label}
                </Button>
              </div>
            </section>
          )}
          {props.thread && (
            <section className="e63-panel">
              <Heading level={2}>{props.thread.title}</Heading>
              <StatusBadge {...props.thread.status} />
              {props.thread.access && (
                <Callout tone="info" title={props.thread.access.title}>
                  {props.thread.access.detail}
                </Callout>
              )}
              <List ordered className="e63-list">
                {props.thread.events.map((event) => (
                  <ListItem key={event.id}>
                    <strong>{event.author}</strong>
                    <p>{event.time}</p>
                    <p>{event.text}</p>
                  </ListItem>
                ))}
              </List>
              {props.thread.closedNotice && (
                <Callout tone="info" title={props.thread.closedNotice.title}>
                  {props.thread.closedNotice.detail}
                </Callout>
              )}
              {props.thread.reply && (
                <TextField
                  label={props.thread.reply.label}
                  value={props.thread.reply.value}
                  onChange={props.thread.reply.onChange}
                />
              )}
              <div className="e63-actions">
                {props.thread.reply && (
                  <Button
                    variant={props.draft ? 'secondary' : 'primary'}
                    onPress={props.thread.reply.submit.onPress}
                    isDisabled={props.thread.reply.submit.disabled}
                  >
                    {props.thread.reply.submit.label}
                  </Button>
                )}
                {props.thread.resolve && (
                  <Button
                    variant="secondary"
                    onPress={props.thread.resolve.onPress}
                    isDisabled={props.thread.resolve.disabled}
                  >
                    {props.thread.resolve.label}
                  </Button>
                )}
                {props.thread.giveAccess && (
                  <Button
                    variant="secondary"
                    onPress={props.thread.giveAccess.onPress}
                    isDisabled={props.thread.giveAccess.disabled}
                  >
                    {props.thread.giveAccess.label}
                  </Button>
                )}
                {props.thread.revokeAccess && (
                  <Button
                    variant="secondary"
                    onPress={props.thread.revokeAccess.onPress}
                    isDisabled={props.thread.revokeAccess.disabled}
                  >
                    {props.thread.revokeAccess.label}
                  </Button>
                )}
              </div>
            </section>
          )}
        </>
      ) : (
        <StateView {...props.status} kind={props.kind === 'permission' ? 'error' : props.kind} />
      )}
    </section>
  );
}
