import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n/locale';
import { runStepUp } from '../e48/api';
import { E58Route } from './E58Route';

vi.mock('../e48/api', () => ({ runStepUp: vi.fn() }));
const reload = vi.fn();
vi.mock('../../workspace/useWorkspace', () => ({ useWorkspaceActions: () => ({ reload }) }));

const PATH = '/v1/workspaces/ws1/mode';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(status: number, code: string, issue?: string): Response {
  return json(
    {
      type: `/errors/${code}`,
      title: code,
      status,
      code,
      request_id: 'r1',
      errors: issue ? [{ field: '/', code: issue }] : [],
    },
    status,
  );
}

const business = { mode: 'business', other_members: 3, shared_devices: 1, version: 7 };
const home = { ...business, mode: 'home', version: 8 };

/** Answers of the mode reads and of the mode writes, in order. The last one repeats. */
function serve(reads: (() => Response)[], writes: (() => Response)[] = []) {
  const puts: RequestInit[] = [];
  let read = 0;
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.endsWith(PATH)) return json({ session: { csrf_token: 't' }, workspaces: [] });
    if (init?.method === 'PUT') {
      puts.push(init);
      return writes[Math.min(puts.length, writes.length) - 1]!();
    }
    read += 1;
    return reads[Math.min(read, reads.length) - 1]!();
  });
  vi.stubGlobal('fetch', fetchMock);
  return { puts, reads: () => read };
}

async function choose(mode: string, confirm: string) {
  fireEvent.click(await screen.findByRole('radio', { name: mode }));
  const dialog = await screen.findByRole('dialog');
  const text = dialog.textContent ?? '';
  fireEvent.click(within(dialog).getByRole('button', { name: confirm }));
  return text;
}

beforeEach(() => {
  setLocale('en');
  reload.mockClear();
  vi.mocked(runStepUp).mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe('E58Route', () => {
  it('asks first, sends the version, and reloads the workspace', async () => {
    const server = serve([() => json(business)], [() => json(home)]);
    render(<E58Route workspaceId="ws1" mode="business" canManage />);
    const text = await choose('Home', 'Switch to Home');
    expect(text).toContain('Records are not deleted');
    expect(text).toContain('Other members (3)');
    expect(text).toContain('shared devices (1)');

    expect(await screen.findByText('The workspace is now in Home mode')).toBeInTheDocument();
    expect(server.puts).toHaveLength(1);
    expect(server.puts[0]!.body).toBe(JSON.stringify({ mode: 'home' }));
    expect(new Headers(server.puts[0]!.headers).get('If-Match')).toBe('"7"');
    expect(screen.getByRole('radio', { name: 'Home' })).toBeChecked();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('sends nothing when the user cancels', async () => {
    const server = serve([() => json(business)]);
    render(<E58Route workspaceId="ws1" mode="business" canManage />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Home' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(server.puts).toHaveLength(0);
    expect(screen.getByRole('radio', { name: 'Business' })).toBeChecked();
  });

  it('runs the passkey check and tries the change again', async () => {
    const server = serve(
      [() => json(business)],
      [() => problem(403, 'step_up_required', 'passkey_required'), () => json(home)],
    );
    vi.mocked(runStepUp).mockResolvedValue();
    render(<E58Route workspaceId="ws1" mode="business" canManage />);
    await choose('Home', 'Switch to Home');
    fireEvent.click(await screen.findByRole('button', { name: 'Verify and change' }));
    expect(await screen.findByText('The workspace is now in Home mode')).toBeInTheDocument();
    expect(runStepUp).toHaveBeenCalledOnce();
    expect(server.puts).toHaveLength(2);
  });

  it('points to Security when the account has no passkey', async () => {
    serve(
      [() => json(business)],
      [() => problem(403, 'step_up_required', 'passkey_enrollment_required')],
    );
    render(<E58Route workspaceId="ws1" mode="business" canManage />);
    await choose('Home', 'Switch to Home');
    expect(await screen.findByRole('link', { name: 'Open Security' })).toHaveAttribute(
      'href',
      '#/settings/security',
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it('loads the mode again when another change came first', async () => {
    const server = serve(
      [() => json(business), () => json({ ...business, version: 9 })],
      [() => problem(412, 'version_mismatch'), () => json({ ...home, version: 10 })],
    );
    render(<E58Route workspaceId="ws1" mode="business" canManage />);
    await choose('Home', 'Switch to Home');
    expect(await screen.findByText('The workspace changed in the meantime')).toBeInTheDocument();
    await waitFor(() => expect(server.reads()).toBe(2));
    await choose('Home', 'Switch to Home');
    await screen.findByText('The workspace is now in Home mode');
    expect(new Headers(server.puts[1]!.headers).get('If-Match')).toBe('"9"');
  });

  it('shows only the mode to a member without the permission', () => {
    const server = serve([() => json(business)]);
    render(<E58Route workspaceId="ws1" mode="business" canManage={false} />);
    expect(screen.getByText('Business')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(server.reads()).toBe(0);
  });

  it('shows an error with a retry when the mode cannot be loaded', async () => {
    serve([() => problem(500, 'internal'), () => json(business)]);
    render(<E58Route workspaceId="ws1" mode="business" canManage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('radio', { name: 'Business' })).toBeChecked();
  });
});
