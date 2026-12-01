import { resolveLocale, translate } from '../i18n/catalog';

export interface SupportText {
  title: string;
  search: string;
  topics: Record<string, string>;
  newRequest: string;
  requestTitle: string;
  description: string;
  send: string;
  sending: string;
  loading: string;
  error: string;
  retry: string;
  empty: string;
  myRequests: string;
  status: Record<string, string>;
  details: string;
  messages: string;
  staff: string;
  customer: string;
  resolve: string;
  resolved: string;
  accessNotice: string;
  accessBlocked: string;
  required: string;
}

export function supportText(): SupportText {
  const locale = resolveLocale();
  const text = (key: string): string => translate(`ui.support.${key}`, locale);
  return {
    title: text('title'),
    search: text('search'),
    topics: {
      account: text('topic_account'),
      subscription: text('topic_subscription'),
      recipes: text('topic_recipes'),
      device: text('topic_device'),
      other: text('topic_other'),
    },
    newRequest: text('new_request'),
    requestTitle: text('request_title'),
    description: text('description'),
    send: text('send'),
    sending: text('sending'),
    loading: text('loading'),
    error: text('error'),
    retry: text('retry'),
    empty: text('empty'),
    myRequests: text('my_requests'),
    status: {
      open: text('status_open'),
      answered: text('status_answered'),
      resolved: text('status_resolved'),
      closed: text('status_closed'),
    },
    details: text('details'),
    messages: text('messages'),
    staff: text('staff'),
    customer: text('customer'),
    resolve: text('resolve'),
    resolved: text('resolved'),
    accessNotice: text('access_notice'),
    accessBlocked: text('access_blocked'),
    required: text('required'),
  };
}
