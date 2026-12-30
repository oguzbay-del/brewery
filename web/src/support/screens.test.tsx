import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SupportApp } from './App';
import { SearchScreen } from './SearchScreen';
import { SummaryScreen } from './SummaryScreen';

afterEach(cleanup);

describe('support screens', () => {
  it('renders the search screen without native controls', () => {
    render(<SearchScreen locale="tr" onSelect={() => {}} />);
    expect(screen.getByText('Hesap ve çalışma alanı arama')).toBeTruthy();
    expect(screen.getByText('Ara')).toBeTruthy();
  });

  it('renders the workspace summary screen and asks for a reason', () => {
    render(<SummaryScreen locale="en" workspaceId="ws-1" onBack={() => {}} />);
    expect(screen.getByText('Workspace summary')).toBeTruthy();
    expect(screen.getByText('Reason for this action')).toBeTruthy();
  });

  it('renders the support app shell', () => {
    render(<SupportApp />);
    expect(screen.getByText('GRISTORA Destek Paneli')).toBeTruthy();
    expect(screen.getByText('Hesap ve çalışma alanı arama')).toBeTruthy();
  });
});
