import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrewDayScreenProps } from './brew-day/BrewDayScreen';

const moduleAccess = vi.hoisted(() => ({ value: 'on' as string }));

vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));
vi.mock('../modules/ModulesProvider', () => ({
  useModuleAccess: vi.fn(() => moduleAccess.value),
}));
vi.mock('./brew-day/BrewDayScreen', () => ({
  BrewDayScreen: ({ workspaceId, batchId, canRecord, inputSource, labels }: BrewDayScreenProps) => (
    <div
      data-testid="brew-day-screen"
      data-workspace-id={workspaceId}
      data-batch-id={batchId}
      data-can-record={String(canRecord)}
      data-input-source={inputSource}
    >
      <h1>{labels.title}</h1>
    </div>
  ),
}));

import BrewDayHost from './BrewDayHost';

beforeEach(() => {
  moduleAccess.value = 'on';
});

afterEach(() => cleanup());

describe('BrewDayHost', () => {
  it('passes the selected batch and writable module access to the brew-day screen', () => {
    render(
      <BrewDayHost
        workspaceId="ws-1"
        batchId="batch-1"
        batchName="House IPA"
        workspaceCanRecord
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByTestId('brew-day-screen')).toHaveAttribute('data-workspace-id', 'ws-1');
    expect(screen.getByTestId('brew-day-screen')).toHaveAttribute('data-batch-id', 'batch-1');
    expect(screen.getByTestId('brew-day-screen')).toHaveAttribute('data-can-record', 'true');
    expect(screen.getByTestId('brew-day-screen')).toHaveAttribute('data-input-source', 'manual');
    expect(screen.getByText('Batch: House IPA')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Brew day' })).toHaveFocus();
  });

  it.each(['read_only', 'off', 'loading', 'unknown'])(
    'does not enable recording when module access is %s',
    (access) => {
      moduleAccess.value = access;
      render(
        <BrewDayHost
          workspaceId="ws-1"
          batchId="batch-1"
          batchName="House IPA"
          workspaceCanRecord
          onBack={vi.fn()}
        />,
      );

      expect(screen.getByTestId('brew-day-screen')).toHaveAttribute('data-can-record', 'false');
    },
  );

  it('does not enable recording without the workspace record permission', () => {
    render(
      <BrewDayHost
        workspaceId="ws-1"
        batchId="batch-1"
        batchName="House IPA"
        workspaceCanRecord={false}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByTestId('brew-day-screen')).toHaveAttribute('data-can-record', 'false');
  });

  it('returns to the selected batch summary', () => {
    const onBack = vi.fn();
    render(
      <BrewDayHost
        workspaceId="ws-1"
        batchId="batch-1"
        batchName="House IPA"
        workspaceCanRecord
        onBack={onBack}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to summary' }));

    expect(onBack).toHaveBeenCalledOnce();
  });
});
