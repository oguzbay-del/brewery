import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SupportApp } from './App';
import { SearchScreen } from './SearchScreen';

describe('support screens', () => {
  it('renders the panel shell in Turkish by default', () => {
    render(<SupportApp />);
    expect(screen.getByText('Destek paneli')).toBeTruthy();
    expect(screen.getByText('Çalışma alanı bul')).toBeTruthy();
  });

  it('renders the search screen with its empty state', () => {
    render(<SearchScreen locale="en" onSelect={() => undefined} />);
    expect(screen.getByText('Find a workspace')).toBeTruthy();
  });
});
