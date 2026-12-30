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

const openProfile = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const closeProfile = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

describe('App', () => {
  it('renders Turkish shell labels from the web-only text catalog', () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    render(<App />);

    expect(screen.getByRole('link', { name: 'GRISTORA' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Ana sayfa' })).toBeInTheDocument();
    openProfile('Profil ve tercihler');
    expect(screen.getByRole('button', { name: /Tema$/ })).toBeInTheDocument();
    closeProfile();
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
    openProfile('Profile and preferences');
    expect(screen.getByRole('button', { name: /Theme$/ })).toBeInTheDocument();
    closeProfile();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Recipes' })).toBeInTheDocument();
  });

  it('switches the language from the shell selector and keeps <html lang> in sync', () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    render(<App />);

    openProfile('Profil ve tercihler');
    fireEvent.click(screen.getByRole('button', { name: 'Türkçe Dil' }));
    expect(screen.getByRole('option', { name: 'Türkçe' })).toBeInTheDocument();
    const englishOption = screen.getByRole('option', { name: 'English' });
    expect(englishOption.querySelector('[lang="en"]')).toHaveTextContent('English');
    fireEvent.click(englishOption);

    expect(window.localStorage.getItem('demleme.locale')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('button', { name: 'English Language' })).toBeInTheDocument();
    closeProfile();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();

    act(() => setLocale('tr'));
    openProfile('Profil ve tercihler');
    expect(screen.getByRole('button', { name: 'Türkçe Dil' })).toBeInTheDocument();
    closeProfile();
    expect(screen.getByRole('heading', { level: 1, name: 'Ana sayfa' })).toBeInTheDocument();
  });
});
