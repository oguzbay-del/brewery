// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadWizardProgress, saveWizardProgress, type WizardProgress } from './progress';
import { ResumeCard } from './ResumeCard';

vi.mock('../../i18n/useText', () => ({
  useTranslate: () => (key: string, params?: { number?: number; total?: number }) =>
    params ? `${key} ${params.number}/${params.total}` : key,
}));

const progress: WizardProgress = {
  step: 'style',
  kind: 'all_grain',
  equipmentId: 'e',
  styleGuideId: '',
  styleId: '',
  name: '',
  targets: {
    batchVolume: '20',
    efficiency: '',
    originalGravity: '',
    bitterness: '',
    color: '',
  },
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('recipe wizard draft', () => {
  it('keeps one draft for each user and workspace', () => {
    saveWizardProgress('w', 'u1', progress);
    expect(loadWizardProgress('w', 'u1')).toEqual(progress);
    expect(loadWizardProgress('w', 'u2')).toBeNull();
    expect(loadWizardProgress('other', 'u1')).toBeNull();
  });

  it('keeps nothing before a kind is selected and refuses broken data', () => {
    saveWizardProgress('w', 'u1', { ...progress, kind: '' });
    expect(loadWizardProgress('w', 'u1')).toBeNull();
    localStorage.setItem('gristora.recipe_wizard.u1.w', '{"step":"nowhere"}');
    expect(loadWizardProgress('w', 'u1')).toBeNull();
  });

  it('offers to continue the draft, and deletes it', () => {
    saveWizardProgress('w', 'u1', progress);
    render(<ResumeCard workspaceId="w" userId="u1" />);
    expect(screen.getByText('ui.resume.recipe_wizard 3/5')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('#/recipes/new');
    fireEvent.click(screen.getByRole('button', { name: 'ui.resume.discard' }));
    expect(screen.queryByRole('link')).toBeNull();
    expect(loadWizardProgress('w', 'u1')).toBeNull();
  });
});
