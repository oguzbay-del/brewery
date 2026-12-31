// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { createShare } from './api';
import { ShareAction } from './ShareAction';

const mocks = vi.hoisted(() => ({ workspace: null as unknown }));

vi.mock('../workspace/WorkspaceProvider', () => ({ useOptionalWorkspace: () => mocks.workspace }));
vi.mock('../i18n/locale', () => ({ useLocale: () => 'en' }));
vi.mock('./api', () => ({ createShare: vi.fn() }));

const home = {
  status: 'ready',
  workspaceId: 'ws-1',
  mode: 'home',
  permissions: ['users.manage'],
};

beforeEach(() => {
  mocks.workspace = home;
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function openAndSend(email: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Share recipe' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'E-mail address of your friend' }), {
    target: { value: email },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
}

it('sends a view share of one recipe', async () => {
  vi.mocked(createShare).mockResolvedValue({ email_sent: true } as never);
  render(<ShareAction kind="recipe" id="r-1" />);
  openAndSend(' friend@example.com ');
  expect(await screen.findByRole('status')).toHaveTextContent('Invitation sent.');
  expect(createShare).toHaveBeenCalledWith(
    'ws-1',
    { kind: 'recipe', id: 'r-1', access: 'viewer', email: 'friend@example.com' },
    expect.any(String),
  );
});

it('does not send an invalid address', async () => {
  render(<ShareAction kind="recipe" id="r-1" />);
  openAndSend('friend');
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid e-mail address.');
  expect(createShare).not.toHaveBeenCalled();
});

it.each([
  ['step_up_required', 'Confirm it is you'],
  ['module_disabled', 'Sharing is not available'],
  ['forbidden', 'You do not have permission'],
])('explains the refusal %s', async (code, message) => {
  vi.mocked(createShare).mockRejectedValue(
    new ApiError(403, { type: 'x', title: 'x', status: 403, code, request_id: 'r' } as never),
  );
  render(<ShareAction kind="recipe" id="r-1" />);
  openAndSend('friend@example.com');
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
});

it.each([{ ...home, mode: 'business' }, { ...home, permissions: ['recipe.edit'] }, null])(
  'shows no control outside a Home workspace with the permission (%#)',
  (workspace) => {
    mocks.workspace = workspace;
    const { container } = render(<ShareAction kind="batch" id="b-1" />);
    expect(container).toBeEmptyDOMElement();
  },
);
