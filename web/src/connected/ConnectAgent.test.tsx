import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../i18n/catalog';
import { connectedAppsLabels } from '../i18n/productScreenLabels';
import { ConnectedAppsScreen } from './ConnectedAppsScreen';

const labels = connectedAppsLabels((key) => translate(key, 'en'));
const MCP_URL = 'https://api.example/mcp';

function stubList(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
}

function stubClipboard(writeText: (value: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
}

describe('connect your AI agent', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('shows the address and the steps when the list is empty', async () => {
    stubList({ items: [], mcp_url: MCP_URL });
    render(<ConnectedAppsScreen labels={labels} locale="en" />);

    expect(await screen.findByRole('heading', { name: 'Connect your AI agent' })).toBeTruthy();
    expect(screen.getByText(MCP_URL)).toBeTruthy();
    expect(screen.getByText('No connected apps')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(/GRISTORA does not run an AI model/)).toBeTruthy();
  });

  it('copies the address and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    stubList({ items: [], mcp_url: MCP_URL });
    render(<ConnectedAppsScreen labels={labels} locale="en" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copy address' }));

    expect(await screen.findByText('Address copied.')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(MCP_URL);
  });

  it('says when the address cannot be copied', async () => {
    stubClipboard(() => Promise.reject(new Error('denied')));
    stubList({ items: [], mcp_url: MCP_URL });
    render(<ConnectedAppsScreen labels={labels} locale="en" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Copy address' }));

    expect(await screen.findByText(/Could not copy/)).toBeTruthy();
  });
});
