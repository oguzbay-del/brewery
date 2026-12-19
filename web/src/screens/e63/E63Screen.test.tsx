import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { supportFailureForStatus } from './api';
import { E63Screen, type E63ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  help: {
    title: 'Ready example',
    search: { label: 'Search help', clearLabel: 'Clear search', onChange: vi.fn() },
    articles: [],
  },
  requests: { title: 'My requests', items: [], open: { label: 'New request', onPress: vi.fn() } },
  thread: {
    title: 'Request 4182',
    status: { label: 'Answered', tone: 'info' },
    events: [],
    reply: {
      label: 'Reply',
      value: 'Thank you',
      onChange: vi.fn(),
      submit: { label: 'Send', onPress: vi.fn() },
    },
    revokeAccess: { label: 'Revoke access', onPress: vi.fn() },
  },
} satisfies E63ScreenProps;

describe('E63Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E63Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByRole('heading', { name: 'Ready example' })).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search help' }), {
      target: { value: 'IBU' },
    });
    expect(props.help.search.onChange).toHaveBeenCalledWith('IBU');
    fireEvent.click(screen.getByRole('button', { name: 'New request' }));
    expect(props.requests.open.onPress).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke access' }));
    expect(props.thread.revokeAccess.onPress).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E63Screen
          title={props.title}
          kind={kind}
          status={{ title: 'Route status', description: 'Route detail' }}
        />,
      );
      expect(screen.getByRole('status')).toHaveTextContent('Route status');
      expect(screen.getByText('Route detail')).toBeVisible();
      expect(screen.queryByText('Ready example')).not.toBeInTheDocument();
    },
  );

  it.each([
    { status: 403, kind: 'permission' },
    { status: 409, kind: 'error' },
    { status: 429, kind: 'error' },
  ] as const)(
    'shows a visible $kind state for a $status answer from a support call',
    ({ status, kind }) => {
      const state = supportFailureForStatus(status);
      expect(state.kind).toBe(kind);

      render(<E63Screen title="Support" {...state} />);

      const view = screen.getByRole('status');
      expect(view).toHaveTextContent(state.status.title);
      expect(screen.queryByText('Ready example')).not.toBeInTheDocument();
    },
  );

  it('shows the alert, the empty request list and the access time limit', () => {
    render(
      <E63Screen
        {...props}
        alert={{ title: 'Action failed', detail: 'Try again' }}
        requests={{ ...props.requests, empty: { title: 'No requests' } }}
        thread={{ ...props.thread, access: { title: 'Access open', detail: 'Until 10:00' } }}
      />,
    );
    expect(screen.getByText('Action failed')).toBeVisible();
    expect(screen.getByText('No requests')).toBeVisible();
    expect(screen.getByText('Access open')).toBeVisible();
    expect(screen.getByText('Until 10:00')).toBeVisible();
  });
});
