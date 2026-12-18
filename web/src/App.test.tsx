import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { setLocale } from './i18n/locale';
import App from './App';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('App', () => {
  it('renders Turkish shell labels from the web-only text catalog', () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    render(<App />);

    expect(screen.getByRole('link', { name: 'GRISTORA' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Ana sayfa' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Tema' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ana içeriğe geç' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gezinmeyi aç' }));
    expect(screen.getByRole('navigation', { name: 'Ana gezinme' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tarifler' })).toBeInTheDocument();
  });

  it('renders English shell labels from the web-only text catalog', () => {
    window.localStorage.setItem('demleme.locale', 'en');
    render(<App />);

    expect(screen.getByRole('link', { name: 'GRISTORA' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Recipes' })).toBeInTheDocument();
  });

  it('switches the language from the shell selector and keeps <html lang> in sync', () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    render(<App />);

    fireEvent.change(screen.getByRole('combobox', { name: 'Dil' }), {
      target: { value: 'en' },
    });

    expect(window.localStorage.getItem('demleme.locale')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    const selector = screen.getByRole('combobox', { name: 'Language' });
    expect(selector).toHaveValue('en');
    expect(screen.getByRole('option', { name: 'Türkçe' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'English' })).toBeInTheDocument();

    act(() => setLocale('tr'));
    expect(screen.getByRole('combobox', { name: 'Dil' })).toHaveValue('tr');
    expect(screen.getByRole('heading', { level: 1, name: 'Ana sayfa' })).toBeInTheDocument();
  });
});
