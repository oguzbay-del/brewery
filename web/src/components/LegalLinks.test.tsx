import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LegalLinks } from './LegalLinks';

describe('LegalLinks', () => {
  afterEach(() => localStorage.clear());

  it('links to the English pages', () => {
    localStorage.setItem('demleme.locale', 'en');
    render(<LegalLinks />);
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      'https://gristora.com/privacy/',
    );
    expect(screen.getByRole('link', { name: 'Terms of Use' })).toHaveAttribute(
      'href',
      'https://gristora.com/terms/',
    );
  });
});
